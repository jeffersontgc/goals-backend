import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { codedError } from '@/common/errors/coded-error';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { currentDateKey, isDateKey } from '@/common/utils/month-window.util';
import { patchNullable, patchRequired } from '@/common/utils/patch.util';
import { User } from '@/core/users/entities/user.entity';
import {
  FinanceReminderReader,
  LinkedItem,
  LinkedItemKind,
  MonthStatusQuery,
  monthStatusKey,
} from '@/finance/reminders-reader/finance-reminder.reader';

import { CreateReminderInput } from './dto/create-reminder.input';
import { ReminderSettingInput } from './dto/reminder-setting.input';
import { UpdateReminderInput } from './dto/update-reminder.input';
import { Reminder } from './entities/reminder.entity';
import { localDateTimeToInstant } from './local-date-time';
import { REMINDER_CLOCK, ReminderClock } from './reminder-clock';
import { DEFAULT_NOTIFY_TIME } from './reminder-input.constants';
import { ReminderDeliveriesRepository } from './reminder-deliveries.repository';
import {
  DateKey,
  addDays,
  alertDate,
  linkedOccurrences,
  nextStandaloneOccurrence,
} from './reminder-schedule';
import {
  LinkedReminderSource,
  ReminderDeliveryKind,
  ReminderKind,
  ReminderRepeat,
} from './reminder.enums';
import { REMINDER_ERROR_CODES } from './reminders.errors';
import { RemindersRepository } from './reminders.repository';

const MAX_UPCOMING_DAYS = 366;
const DECIMALS = 2;
const MONTH_KEY_LENGTH = 7;

/** Campos que un recordatorio ligado acepta cambiar; el resto viene del origen. */
const LINKED_EDITABLE_FIELDS = ['leadDays', 'notifyTime', 'isEnabled'];

const SOURCE_BY_KIND: Partial<Record<ReminderKind, LinkedItemKind>> = {
  [ReminderKind.EXPENSE]: 'expense',
  [ReminderKind.INCOME]: 'income',
};

const KIND_BY_SOURCE: Record<LinkedReminderSource, ReminderKind> = {
  [LinkedReminderSource.EXPENSE]: ReminderKind.EXPENSE,
  [LinkedReminderSource.INCOME]: ReminderKind.INCOME,
};

const isLinked = (reminder: Reminder): boolean =>
  reminder.kind !== ReminderKind.STANDALONE;

/** Postgres devuelve `HH:mm:ss`; el API trabaja con `HH:mm`. */
const toHourMinute = (time: string): string => time.slice(0, 5);

const deliveredKey = (
  occurrence: DateKey,
  kind: ReminderDeliveryKind,
): string => `${occurrence}|${kind}`;

const toAmountColumn = (amount: number | null | undefined): string | null =>
  amount === null || amount === undefined ? null : amount.toFixed(DECIMALS);

@Injectable()
export class RemindersService {
  /**
   * Origen de cada recordatorio ligado, ya leido. Se llena en lote al listar
   * (un `findByIds` por tipo) y los campos calculados lo consultan sin ir al
   * reader por cada fila. La clave es la instancia: dura lo que dura la
   * peticion que la cargo, asi que no hay datos viejos entre peticiones.
   */
  private readonly sources = new WeakMap<Reminder, LinkedItem | null>();

  /**
   * Meses ya saldados (pagado, recibido u omitido) entre los que un recordatorio
   * ligado podria avisar. Se llena en lote igual que `sources`.
   */
  private readonly settledMonths = new WeakMap<Reminder, Set<string>>();

  /**
   * Avisos ya entregados por recordatorio, como `ocurrencia|tipo`. Se llena en
   * lote al listar, igual que `sources`.
   */
  private readonly deliveredKeys = new WeakMap<Reminder, Set<string>>();

  constructor(
    private readonly reminders: RemindersRepository,
    private readonly deliveries: ReminderDeliveriesRepository,
    private readonly financeReader: FinanceReminderReader,
    @Inject(REMINDER_CLOCK) private readonly clock: ReminderClock,
  ) {}

  async list(user: User): Promise<Reminder[]> {
    const reminders = await this.reminders.findAllByUser(user.id);
    await this.loadLinkedData(reminders, user.timezone);
    await this.loadDeliveries(reminders);
    return reminders;
  }

  /** Avisos con proxima ocurrencia dentro de `days` dias; pausados fuera. */
  async upcoming(user: User, days: number): Promise<Reminder[]> {
    const windowDays = Math.min(
      Math.max(Math.trunc(days), 0),
      MAX_UPCOMING_DAYS,
    );
    const today = currentDateKey(user.timezone, this.clock());
    const limit = addDays(today, windowDays);
    const reminders = (await this.reminders.findAllByUser(user.id)).filter(
      (reminder) => reminder.isEnabled,
    );
    await this.loadLinkedData(reminders, user.timezone);
    await this.loadDeliveries(reminders);

    const dated = await Promise.all(
      reminders.map(async (reminder) => ({
        reminder,
        occurrence: await this.nextOccurrence(reminder, user.timezone),
      })),
    );
    return dated
      .filter(
        (entry): entry is { reminder: Reminder; occurrence: string } =>
          entry.occurrence !== null && entry.occurrence <= limit,
      )
      .sort(
        (a, b) =>
          a.occurrence.localeCompare(b.occurrence) ||
          a.reminder.id - b.reminder.id,
      )
      .map((entry) => entry.reminder);
  }

  async findOne(user: User, uuid: string): Promise<Reminder> {
    const reminder = await this.reminders.findByUuid(user.id, uuid);
    if (!reminder) {
      throw new NotFoundException(
        codedError(
          REMINDER_ERROR_CODES.NOT_FOUND,
          'Recordatorio no encontrado',
        ),
      );
    }
    return reminder;
  }

  async findLinked(
    user: User,
    source: LinkedReminderSource,
    sourceUuid: string,
  ): Promise<Reminder | null> {
    const item = await this.financeReader.findByUuid(
      user.id,
      source,
      sourceUuid,
    );
    if (!item) return null;
    return this.reminders.findLinked(user.id, source, item.id);
  }

  async create(user: User, input: CreateReminderInput): Promise<Reminder> {
    this.assertDateKey(input.anchorDate, 'anchorDate');
    this.assertNotInPast(user, input.repeat, input.anchorDate);

    const reminder = Object.assign(new Reminder(), {
      uuid: uuidv4(),
      userId: user.id,
      kind: ReminderKind.STANDALONE,
      sourceId: null,
      title: input.title.trim(),
      note: input.note ?? null,
      amount: toAmountColumn(input.amount),
      repeat: input.repeat,
      anchorDate: input.anchorDate,
      leadDays: input.leadDays,
      notifyTime: input.notifyTime ?? DEFAULT_NOTIFY_TIME,
      isEnabled: true,
      doneThrough: null,
    });
    return this.reminders.save(reminder);
  }

  async update(
    user: User,
    uuid: string,
    input: UpdateReminderInput,
  ): Promise<Reminder> {
    const reminder = await this.findOne(user, uuid);

    if (isLinked(reminder)) {
      this.assertOnlyLinkedFields(input);
    } else {
      this.applyStandaloneChanges(user, reminder, input);
    }
    reminder.leadDays = patchRequired(input.leadDays, reminder.leadDays);
    reminder.notifyTime = patchRequired(input.notifyTime, reminder.notifyTime);
    reminder.isEnabled = patchRequired(input.isEnabled, reminder.isEnabled);
    return this.reminders.save(reminder);
  }

  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const reminder = await this.findOne(user, uuid);
    if (isLinked(reminder)) {
      throw new BadRequestException(
        codedError(
          REMINDER_ERROR_CODES.LINKED_FIELD,
          'Un recordatorio ligado se quita desde su gasto o ingreso',
        ),
      );
    }
    await this.reminders.softDelete(reminder.id);
    return ok(reminder.uuid);
  }

  /** Marca hecha la ocurrencia: todo lo anterior o igual queda atras. */
  async markDone(
    user: User,
    uuid: string,
    occurrenceDate: string,
  ): Promise<Reminder> {
    this.assertDateKey(occurrenceDate, 'occurrenceDate');
    const reminder = await this.findOne(user, uuid);
    if (isLinked(reminder)) {
      throw new BadRequestException(
        codedError(
          REMINDER_ERROR_CODES.LINKED_FIELD,
          'Un recordatorio ligado se resuelve pagando o cobrando su item',
        ),
      );
    }
    const current = reminder.doneThrough;
    reminder.doneThrough =
      current !== null && current > occurrenceDate ? current : occurrenceDate;
    return this.reminders.save(reminder);
  }

  /** Crea, actualiza o (con `null`) quita el recordatorio de un gasto/ingreso. */
  async setLinked(
    user: User,
    source: LinkedReminderSource,
    sourceUuid: string,
    setting: ReminderSettingInput | null,
  ): Promise<Reminder | null> {
    const item = await this.financeReader.findByUuid(
      user.id,
      source,
      sourceUuid,
    );
    if (!item) {
      throw new NotFoundException(
        codedError(
          REMINDER_ERROR_CODES.NOT_FOUND,
          'Gasto o ingreso no encontrado',
        ),
      );
    }
    const existing = await this.reminders.findLinked(user.id, source, item.id);

    if (setting === null) {
      if (existing) await this.reminders.softDelete(existing.id);
      return null;
    }
    if (item.day === null) {
      throw new BadRequestException(
        codedError(
          REMINDER_ERROR_CODES.NEEDS_DUE_DAY,
          'El gasto o ingreso necesita un dia de vencimiento para recordarlo',
        ),
      );
    }

    const reminder =
      existing ??
      Object.assign(new Reminder(), {
        uuid: uuidv4(),
        userId: user.id,
        kind: KIND_BY_SOURCE[source],
        sourceId: item.id,
        isEnabled: true,
        doneThrough: null,
      });
    reminder.leadDays = setting.leadDays;
    reminder.notifyTime = setting.notifyTime ?? DEFAULT_NOTIFY_TIME;
    const saved = await this.reminders.save(reminder);
    this.sources.set(saved, item);
    return saved;
  }

  /** Proxima ocurrencia (YYYY-MM-DD) desde "hoy" del usuario; null si no queda. */
  async nextOccurrence(
    reminder: Reminder,
    timeZone: string,
  ): Promise<string | null> {
    const [next] = await this.pendingOccurrences(reminder, timeZone);
    return next ?? null;
  }

  /**
   * Ocurrencias pendientes desde "hoy" del usuario, en orden. Un independiente
   * tiene a lo sumo la proxima; un ligado, las de este mes y el siguiente que
   * siguen vigentes, sin hacer y sin saldar (pagado, recibido u omitido). La
   * usan `nextOccurrence` y el job, asi las dos cuentas no se separan.
   */
  async pendingOccurrences(
    reminder: Reminder,
    timeZone: string,
    now: Date = this.clock(),
  ): Promise<DateKey[]> {
    const today = currentDateKey(timeZone, now);
    if (!isLinked(reminder)) {
      if (!reminder.repeat || !reminder.anchorDate) return [];
      const next = nextStandaloneOccurrence({
        repeat: reminder.repeat,
        anchorDate: reminder.anchorDate,
        from: today,
        doneThrough: reminder.doneThrough,
      });
      return next ? [next] : [];
    }

    await this.loadLinkedData([reminder], timeZone, now);
    const item = await this.sourceOf(reminder);
    if (!item) return [];
    const settled = this.settledMonths.get(reminder);
    return this.candidateOccurrences(reminder, item, today).filter(
      (occurrence) => !settled?.has(occurrence.slice(0, MONTH_KEY_LENGTH)),
    );
  }

  /**
   * Instante del proximo aviso. De la proxima ocurrencia pendiente salen dos
   * candidatos: el anticipado (vencimiento menos `leadDays`) y, en ligados con
   * anticipacion, el del dia de vencimiento. Gana el primero que aun no paso y
   * no se entrego; si no queda ninguno, el anticipado de la ocurrencia siguiente.
   */
  async nextAlertAt(
    reminder: Reminder,
    timeZone: string,
  ): Promise<Date | null> {
    if (!reminder.isEnabled) return null;
    const [occurrence, linkedFollowing] = await this.pendingOccurrences(
      reminder,
      timeZone,
    );
    if (!occurrence) return null;

    await this.loadDeliveries([reminder]);
    const delivered = this.deliveredKeys.get(reminder);
    const now = this.clock();
    const time = toHourMinute(reminder.notifyTime);
    const toInstant = (dateKey: DateKey): Date =>
      localDateTimeToInstant(dateKey, time, timeZone);

    const candidates: { kind: ReminderDeliveryKind; dateKey: DateKey }[] = [
      {
        kind: ReminderDeliveryKind.ADVANCE,
        dateKey: alertDate(occurrence, reminder.leadDays),
      },
    ];
    if (isLinked(reminder) && reminder.leadDays > 0) {
      candidates.push({
        kind: ReminderDeliveryKind.DUE_DAY,
        dateKey: occurrence,
      });
    }
    const upcoming = candidates.find(
      ({ kind, dateKey }) =>
        toInstant(dateKey) >= now &&
        !delivered?.has(deliveredKey(occurrence, kind)),
    );
    if (upcoming) return toInstant(upcoming.dateKey);

    const following = isLinked(reminder)
      ? linkedFollowing
      : this.followingStandaloneOccurrence(reminder, occurrence);
    return following
      ? toInstant(alertDate(following, reminder.leadDays))
      : null;
  }

  /** Independiente: su titulo. Ligado: el nombre vivo del gasto/ingreso. */
  async titleOf(reminder: Reminder): Promise<string> {
    if (!isLinked(reminder)) return reminder.title ?? '';
    return (await this.sourceOf(reminder))?.name ?? '';
  }

  async sourceUuidOf(reminder: Reminder): Promise<string | null> {
    if (!isLinked(reminder)) return null;
    return (await this.sourceOf(reminder))?.uuid ?? null;
  }

  /** Independiente: su monto informativo. Ligado: el monto vivo del origen. */
  async amountOf(reminder: Reminder): Promise<string | null> {
    if (!isLinked(reminder)) return reminder.amount;
    return (await this.sourceOf(reminder))?.amount ?? null;
  }

  /** Borrado de cuenta: avisos y recordatorios, en la transaccion del llamador. */
  async deleteAllForUser(
    userId: number,
    manager: EntityManager,
  ): Promise<void> {
    await this.deliveries.deleteAllByUser(userId, manager);
    await this.reminders.deleteAllByUser(userId, manager);
  }

  /** Ocurrencia de un independiente que sigue a `occurrence`, si la hay. */
  private followingStandaloneOccurrence(
    reminder: Reminder,
    occurrence: DateKey,
  ): DateKey | null {
    if (!reminder.repeat || !reminder.anchorDate) return null;
    return nextStandaloneOccurrence({
      repeat: reminder.repeat,
      anchorDate: reminder.anchorDate,
      from: addDays(occurrence, 1),
      doneThrough: reminder.doneThrough,
    });
  }

  /** Un `findDelivered` para todos los recordatorios que aun no tienen los suyos. */
  private async loadDeliveries(reminders: Reminder[]): Promise<void> {
    const pending = reminders.filter(
      (reminder) => !this.deliveredKeys.has(reminder),
    );
    if (pending.length === 0) return;
    const delivered = await this.deliveries.findDelivered(
      pending.map((reminder) => reminder.id),
    );
    pending.forEach((reminder) => {
      this.deliveredKeys.set(
        reminder,
        new Set(
          delivered
            .filter((alert) => alert.reminderId === reminder.id)
            .map((alert) => deliveredKey(alert.occurrenceDate, alert.kind)),
        ),
      );
    });
  }

  private async sourceOf(reminder: Reminder): Promise<LinkedItem | null> {
    if (this.sources.has(reminder)) return this.sources.get(reminder) ?? null;
    await this.loadSources([reminder]);
    return this.sources.get(reminder) ?? null;
  }

  /**
   * Origenes y estados del mes de todos los ligados, en lote. Quien recorre
   * varios recordatorios lo llama antes para no consultar uno por uno.
   */
  async loadLinkedData(
    reminders: Reminder[],
    timeZone: string,
    now: Date = this.clock(),
  ): Promise<void> {
    await this.loadSources(reminders);
    await this.loadSettledMonths(reminders, currentDateKey(timeZone, now));
  }

  /** Ocurrencias candidatas de un ligado: este mes y el siguiente, ya vigentes. */
  private candidateOccurrences(
    reminder: Reminder,
    item: LinkedItem,
    today: string,
  ): string[] {
    if (item.isDeleted || item.day === null) return [];
    return linkedOccurrences({
      day: item.day,
      activeFrom: item.activeFrom,
      activeTo: item.activeTo,
      from: today,
      doneThrough: reminder.doneThrough,
    });
  }

  /** Un `monthStatuses` por tipo para los ligados que aun no tienen sus meses. */
  private async loadSettledMonths(
    reminders: Reminder[],
    today: DateKey,
  ): Promise<void> {
    const pending = reminders.filter(
      (reminder) =>
        SOURCE_BY_KIND[reminder.kind] && !this.settledMonths.has(reminder),
    );
    const queriesByKind = new Map<LinkedItemKind, MonthStatusQuery[]>();
    const monthsByReminder = new Map<Reminder, string[]>();
    pending.forEach((reminder) => {
      const kind = SOURCE_BY_KIND[reminder.kind] as LinkedItemKind;
      const item = this.sources.get(reminder);
      const monthKeys = item
        ? this.candidateOccurrences(reminder, item, today).map((occurrence) =>
            occurrence.slice(0, MONTH_KEY_LENGTH),
          )
        : [];
      monthsByReminder.set(reminder, monthKeys);
      if (!item) return;
      queriesByKind.set(kind, [
        ...(queriesByKind.get(kind) ?? []),
        ...monthKeys.map((monthKey) => ({ itemId: item.id, monthKey })),
      ]);
    });

    const statusesByKind = new Map<
      LinkedItemKind,
      Map<string, 'pending' | 'settled'>
    >();
    await Promise.all(
      [...queriesByKind.entries()].map(async ([kind, queries]) => {
        statusesByKind.set(
          kind,
          await this.financeReader.monthStatuses(kind, queries),
        );
      }),
    );

    pending.forEach((reminder) => {
      const kind = SOURCE_BY_KIND[reminder.kind] as LinkedItemKind;
      const item = this.sources.get(reminder);
      const statuses = statusesByKind.get(kind);
      const settled = new Set(
        (monthsByReminder.get(reminder) ?? []).filter(
          (monthKey) =>
            item &&
            statuses?.get(monthStatusKey(item.id, monthKey)) === 'settled',
        ),
      );
      this.settledMonths.set(reminder, settled);
    });
  }

  /** Un `findByIds` por tipo para todos los ligados que aun no se leyeron. */
  private async loadSources(reminders: Reminder[]): Promise<void> {
    const idsByKind = new Map<LinkedItemKind, number[]>();
    reminders.forEach((reminder) => {
      const kind = SOURCE_BY_KIND[reminder.kind];
      if (!kind || reminder.sourceId === null || this.sources.has(reminder)) {
        return;
      }
      idsByKind.set(kind, [...(idsByKind.get(kind) ?? []), reminder.sourceId]);
    });

    await Promise.all(
      [...idsByKind.entries()].map(async ([kind, ids]) => {
        const items = await this.financeReader.findByIds(kind, ids);
        const itemsById = new Map(items.map((item) => [item.id, item]));
        reminders
          .filter(
            (reminder) =>
              SOURCE_BY_KIND[reminder.kind] === kind &&
              reminder.sourceId !== null &&
              !this.sources.has(reminder),
          )
          .forEach((reminder) =>
            this.sources.set(
              reminder,
              itemsById.get(reminder.sourceId as number) ?? null,
            ),
          );
      }),
    );
  }

  private applyStandaloneChanges(
    user: User,
    reminder: Reminder,
    input: UpdateReminderInput,
  ): void {
    const repeat = patchRequired(
      input.repeat,
      reminder.repeat as ReminderRepeat,
    );
    const anchorDate = patchRequired(
      input.anchorDate,
      reminder.anchorDate ?? '',
    );
    const isReprogrammed =
      repeat !== reminder.repeat || anchorDate !== reminder.anchorDate;
    if (isReprogrammed) {
      this.assertDateKey(anchorDate, 'anchorDate');
      this.assertNotInPast(user, repeat, anchorDate);
      // Una fecha nueva es un recordatorio nuevo: lo "hecho" antes ya no aplica.
      reminder.doneThrough = null;
    }
    reminder.repeat = repeat;
    reminder.anchorDate = anchorDate;
    reminder.title = patchRequired(input.title?.trim(), reminder.title ?? '');
    reminder.note = patchNullable(input.note, reminder.note) ?? null;
    reminder.amount =
      input.amount === undefined
        ? reminder.amount
        : toAmountColumn(input.amount);
  }

  private assertOnlyLinkedFields(input: UpdateReminderInput): void {
    const hasForbiddenField = Object.entries(input).some(
      ([field, value]) =>
        value !== undefined && !LINKED_EDITABLE_FIELDS.includes(field),
    );
    if (!hasForbiddenField) return;
    throw new BadRequestException(
      codedError(
        REMINDER_ERROR_CODES.LINKED_FIELD,
        'Este recordatorio sigue a su gasto o ingreso: solo se cambian la anticipacion, la hora y la pausa',
      ),
    );
  }

  private assertDateKey(value: string, field: string): void {
    if (!isDateKey(value)) {
      throw new BadRequestException(
        `${field} debe ser YYYY-MM-DD y un dia real`,
      );
    }
  }

  private assertNotInPast(
    user: User,
    repeat: ReminderRepeat,
    anchorDate: string,
  ): void {
    if (
      repeat === ReminderRepeat.ONCE &&
      anchorDate < currentDateKey(user.timezone, this.clock())
    ) {
      throw new BadRequestException(
        codedError(
          REMINDER_ERROR_CODES.DATE_IN_PAST,
          'La fecha del recordatorio ya paso',
        ),
      );
    }
  }
}
