import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { AppLanguage, Currency } from '@/common/enums';
import { getErrorClassName } from '@/common/utils/log-safety.util';
import { currentDateKey } from '@/common/utils/month-window.util';
import { UsersConfigService } from '@/core/users-config/users-config.service';
import { UsersService } from '@/core/users/users.service';
import { PushNotificationsService } from '@/push-notifications/push-notifications.service';

import { Reminder } from './entities/reminder.entity';
import { localDateTimeToInstant } from './local-date-time';
import { REMINDER_CLOCK, ReminderClock } from './reminder-clock';
import { DueAlert, buildNotification } from './reminder-copy';
import { ReminderDeliveriesRepository } from './reminder-deliveries.repository';
import { DateKey, daysBetween, dueAlertKinds } from './reminder-schedule';
import { ReminderKind } from './reminder.enums';
import { RemindersRepository } from './reminders.repository';
import { RemindersService } from './reminders.service';

/** Cada 15 minutos, en el segundo 0. */
const EVERY_15_MINUTES = '0 */15 * * * *';

/** Postgres devuelve `HH:mm:ss`; la conversion a instante trabaja con `HH:mm`. */
const HOUR_MINUTE_LENGTH = 5;

/** Lo que el job necesita del usuario para decidir y redactar el aviso. */
interface ReminderRecipient {
  userId: number;
  timeZone: string;
  language: AppLanguage;
  currency: Currency;
}

@Injectable()
export class RemindersScheduler {
  private readonly logger = new Logger(RemindersScheduler.name);

  constructor(
    private readonly reminders: RemindersRepository,
    private readonly deliveries: ReminderDeliveriesRepository,
    private readonly remindersService: RemindersService,
    private readonly push: PushNotificationsService,
    private readonly users: UsersService,
    private readonly usersConfig: UsersConfigService,
    @Inject(REMINDER_CLOCK) private readonly clock: ReminderClock,
  ) {}

  /** Handler del cron: nunca relanza (un error tumbaria el proceso). */
  @Cron(EVERY_15_MINUTES)
  async tick(): Promise<void> {
    try {
      await this.runTick(this.clock());
    } catch (err) {
      this.logger.error('reminders tick failed', getErrorClassName(err));
    }
  }

  /**
   * Una corrida completa. Publica para los tests y el e2e. Cada usuario va en
   * su propio try/catch: uno que falla no frena a los demas.
   */
  async runTick(now: Date): Promise<void> {
    const userIds = await this.reminders.findUserIdsWithEnabledReminders();
    const recipients = await this.loadRecipients(userIds);
    for (const recipient of recipients) {
      try {
        await this.deliverTo(recipient, now);
      } catch (err) {
        this.logger.error(
          `reminders tick failed for user ${recipient.userId}`,
          getErrorClassName(err),
        );
      }
    }
  }

  /**
   * Avisos que tocan ahora para el usuario, en su zona. La zona se pasa cuando
   * el llamador ya la tiene (el tick la lee en lote para todos).
   */
  async collectDueAlerts(
    userId: number,
    now: Date,
    timeZone?: string,
  ): Promise<DueAlert[]> {
    const zone = timeZone ?? (await this.loadRecipients([userId]))[0]?.timeZone;
    if (!zone) return [];

    const reminders = (await this.reminders.findEnabledByUser(userId)).filter(
      (reminder) => reminder.isEnabled,
    );
    await this.remindersService.loadLinkedData(reminders, zone, now);
    const today = currentDateKey(zone, now);
    const perReminder = await Promise.all(
      reminders.map((reminder) =>
        this.alertsFor(reminder, { today, now, timeZone: zone }),
      ),
    );
    return perReminder.flat();
  }

  /**
   * Reclama cada aviso antes de enviarlo: solo se manda lo que esta corrida
   * reclamo. Si el push no salio (fallo o el usuario no tiene dispositivos) o
   * algo lanza despues de reclamar, se liberan los reclamos para que el
   * proximo tick reintente; nunca queda "enviado" sin enviarse.
   */
  private async deliverTo(
    recipient: ReminderRecipient,
    now: Date,
  ): Promise<void> {
    const alerts = await this.collectDueAlerts(
      recipient.userId,
      now,
      recipient.timeZone,
    );
    if (alerts.length === 0) return;

    const claimedIds: number[] = [];
    try {
      const claimed: DueAlert[] = [];
      // Uno por uno: `claim` devuelve solo ids, y asi se sabe cual se reclamo.
      for (const alert of alerts) {
        const [id] = await this.deliveries.claim([
          {
            userId: alert.userId,
            reminderId: alert.reminderId,
            occurrenceDate: alert.occurrenceDate,
            kind: alert.kind,
          },
        ]);
        if (id === undefined) continue;
        claimedIds.push(id);
        claimed.push(alert);
      }
      if (claimed.length === 0) return;

      const outcome = await this.push.sendWithOutcome(
        recipient.userId,
        buildNotification(claimed, recipient.language, recipient.currency),
      );
      // Sin dispositivos tampoco cuenta como enviado: se avisa cuando registre uno.
      if (outcome !== 'sent') {
        this.logger.warn(
          `reminders push ${outcome} for user ${recipient.userId}`,
        );
        await this.releaseClaims(recipient.userId, claimedIds);
      }
    } catch (err) {
      await this.releaseClaims(recipient.userId, claimedIds);
      throw err;
    }
  }

  private async releaseClaims(userId: number, ids: number[]): Promise<void> {
    try {
      await this.deliveries.release(ids);
    } catch (err) {
      this.logger.error(
        `reminders release failed for user ${userId}`,
        getErrorClassName(err),
      );
    }
  }

  private async alertsFor(
    reminder: Reminder,
    context: { today: DateKey; now: Date; timeZone: string },
  ): Promise<DueAlert[]> {
    const occurrences = await this.remindersService.pendingOccurrences(
      reminder,
      context.timeZone,
      context.now,
    );
    const notifyAt = localDateTimeToInstant(
      context.today,
      reminder.notifyTime.slice(0, HOUR_MINUTE_LENGTH),
      context.timeZone,
    );
    const due = occurrences.flatMap((occurrence) =>
      dueAlertKinds({
        occurrence,
        today: context.today,
        leadDays: reminder.leadDays,
        hasReachedNotifyTime: context.now >= notifyAt,
        isLinked: reminder.kind !== ReminderKind.STANDALONE,
      }).map((kind) => ({ occurrence, kind })),
    );
    if (due.length === 0) return [];

    const [title, amount, sourceUuid] = await Promise.all([
      this.remindersService.titleOf(reminder),
      this.remindersService.amountOf(reminder),
      this.remindersService.sourceUuidOf(reminder),
    ]);
    return due.map(({ occurrence, kind }) => ({
      reminderId: reminder.id,
      reminderUuid: reminder.uuid,
      userId: reminder.userId,
      occurrenceDate: occurrence,
      kind,
      sourceKind: reminder.kind,
      sourceUuid,
      title,
      amount,
      note: reminder.note,
      daysUntil: daysBetween(context.today, occurrence),
    }));
  }

  /** Zona, moneda e idioma de todos en dos consultas; un borrado no sale. */
  private async loadRecipients(
    userIds: number[],
  ): Promise<ReminderRecipient[]> {
    if (userIds.length === 0) return [];
    const [locales, languages] = await Promise.all([
      this.users.findLocalesByIds(userIds),
      this.usersConfig.findLanguagesByUserIds(userIds),
    ]);
    return locales.map((locale) => ({
      userId: locale.id,
      timeZone: locale.timezone,
      language: languages.get(locale.id) ?? AppLanguage.ES,
      currency: locale.currency,
    }));
  }
}
