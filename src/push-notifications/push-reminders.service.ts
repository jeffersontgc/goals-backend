import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { currentHourInZone } from '@/common/utils/month-window.util';

import { PushNotificationsService } from './push-notifications.service';
import { PushRemindersRepository } from './push-reminders.repository';

@Injectable()
export class PushRemindersService {
  private readonly logger = new Logger(PushRemindersService.name);

  constructor(
    private readonly push: PushNotificationsService,
    private readonly repo: PushRemindersRepository,
  ) {}

  /**
   * Corre cada hora y avisa solo a los usuarios cuya hora local coincide con su
   * reminderTime. Filtrar por zona en TS y no en SQL evita depender de la tabla
   * de zonas de Postgres y hace el calculo testeable con relojes falsos.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async dailyReminderTick(): Promise<void> {
    try {
      const users = await this.repo.findUsersWithReminders();
      const now = new Date();

      for (const user of users) {
        if (currentHourInZone(user.timezone, now) !== user.reminderHour)
          continue;

        await this.push.send(user.id, {
          title: 'Recordatorio',
          body: '¿Avanzaste hoy en tus metas?',
          data: { type: 'daily_reminder' },
        });
      }
    } catch (err) {
      this.logger.error('fallo el tick de recordatorio diario', err as Error);
    }
  }
}
