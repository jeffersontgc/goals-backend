import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import {
  currentDayInZone,
  currentHourInZone,
  currentMonthKey,
} from '@/common/utils/month-window.util';

import { PushNotificationsService } from './push-notifications.service';
import { PushRemindersRepository } from './push-reminders.repository';

/** Hora local a la que se avisa de los gastos que vencen. */
const UPCOMING_EXPENSES_HOUR = 9;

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

  /**
   * Corre cada hora, pero solo actua a las 9 de la manana locales de cada
   * usuario, y avisa de los gastos que vencen hoy o manana.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async upcomingExpensesTick(): Promise<void> {
    try {
      const users = await this.repo.findUsersWithReminders();
      const now = new Date();

      for (const user of users) {
        if (currentHourInZone(user.timezone, now) !== UPCOMING_EXPENSES_HOUR)
          continue;

        const today = currentDayInZone(user.timezone, now);
        const monthKey = currentMonthKey(user.timezone, now);
        // Limitacion conocida y aceptada: en el ultimo dia del mes, today + 1
        // da 32 y no coincide con ningun dueDay, asi que no avisa del dia 1 del
        // mes siguiente. Arreglarlo exige decidir que significa "manana" al
        // cruzar de mes, y no vale la pena aqui.
        const expenses = await this.repo.findUpcomingExpenses(
          user.id,
          monthKey,
          [today, today + 1],
        );

        if (expenses.length === 0) continue;

        await this.push.send(user.id, {
          title: 'Gastos proximos',
          body:
            expenses.length === 1
              ? `${expenses[0].name} vence pronto`
              : `Tienes ${expenses.length} gastos que vencen pronto`,
          data: { type: 'upcoming_expenses' },
        });
      }
    } catch (err) {
      this.logger.error('fallo el tick de gastos proximos', err as Error);
    }
  }
}
