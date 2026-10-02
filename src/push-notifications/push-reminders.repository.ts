import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface ReminderUserRow {
  id: number;
  timezone: string;
  reminderHour: number;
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
}
