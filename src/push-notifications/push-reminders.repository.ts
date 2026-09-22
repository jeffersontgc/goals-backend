import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { monthEnd, monthStart } from '@/common/utils/month-window.util';

export interface ReminderUserRow {
  id: number;
  timezone: string;
  reminderHour: number;
}

export interface UpcomingExpenseRow {
  name: string;
  dueDay: number;
}

@Injectable()
export class PushRemindersRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Usuarios con recordatorio activo. Devuelve la hora configurada como entero
   * para poder compararla con la hora local del usuario sin hacer aritmetica
   * de zonas en SQL.
   */
  findUsersWithReminders(): Promise<ReminderUserRow[]> {
    return this.dataSource.query(
      `
      SELECT u.id                                        AS "id",
             u.timezone                                  AS "timezone",
             EXTRACT(HOUR FROM uc."reminderTime")::int   AS "reminderHour"
      FROM users u
      JOIN users_config uc ON uc."userId" = u.id
      WHERE uc."remindersEnabled" = true
        AND u."deletedAt" IS NULL
      `,
    );
  }

  /**
   * Gastos con aviso activo cuyo dia de pago cae en alguno de los dias dados y
   * que estan vigentes en el mes indicado.
   */
  findUpcomingExpenses(
    userId: number,
    monthKey: string,
    days: number[],
  ): Promise<UpcomingExpenseRow[]> {
    return this.dataSource.query(
      `
      SELECT e.name AS "name", e."dueDay" AS "dueDay"
      FROM fixed_expenses e
      WHERE e."userId" = $1
        AND e."notifyEnabled" = true
        AND e."deletedAt" IS NULL
        AND e."dueDay" = ANY($2::int[])
        AND e."activeFrom" <= $4::date
        AND (e."activeTo" IS NULL OR e."activeTo" >= $3::date)
      ORDER BY e."dueDay" ASC
      `,
      [userId, days, monthStart(monthKey), monthEnd(monthKey)],
    );
  }
}
