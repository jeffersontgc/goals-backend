import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { DataSource } from "typeorm";

import { PushNotificationsService } from "./push-notifications.service";

@Injectable()
export class PushNotificationsCron {
  private readonly logger = new Logger(PushNotificationsCron.name);

  constructor(
    private readonly push: PushNotificationsService,
    private readonly dataSource: DataSource,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async dailyReminderTick(): Promise<void> {
    const now = new Date();
    const hour = String(now.getUTCHours()).padStart(2, "0");
    const nextHour = String((now.getUTCHours() + 1) % 24).padStart(2, "0");

    const rows = await this.dataSource.query<{ id: number }[]>(
      `
      SELECT u.id
      FROM users u
      JOIN users_config uc ON uc."userId" = u.id
      WHERE uc."remindersEnabled" = true
        AND uc."reminderTime" >= ($1 || ':00')::time
        AND uc."reminderTime" <  ($2 || ':00')::time
        AND u."deletedAt" IS NULL
      `,
      [hour, nextHour],
    );

    if (rows.length === 0) return;
    this.logger.log(`Daily reminder for ${rows.length} users at ${hour}:00 UTC`);

    await this.push.sendToUsers(
      rows.map((r) => r.id),
      {
        title: "Recordatorio",
        body: "¿Avanzaste hoy en tus metas?",
        data: { type: "daily_reminder" },
      },
    );
  }

  @Cron("0 9 * * *", { timeZone: "UTC" })
  async upcomingExpensesTick(): Promise<void> {
    const now = new Date();
    const today = now.getUTCDate();
    const tomorrow = (today % 28) + 1;

    const rows = await this.dataSource.query<
      { userId: number; name: string; amount: string }[]
    >(
      `
      SELECT fe."userId", fe.name, fe.amount::text
      FROM fixed_expenses fe
      WHERE fe."notifyEnabled" = true
        AND fe."dueDay" IN ($1, $2)
        AND fe."deletedAt" IS NULL
      `,
      [today, tomorrow],
    );

    if (rows.length === 0) return;

    const byUser = new Map<number, typeof rows>();
    for (const r of rows) {
      const list = byUser.get(r.userId) ?? [];
      list.push(r);
      byUser.set(r.userId, list);
    }

    for (const [userId, items] of byUser) {
      const body =
        items.length === 1
          ? `${items[0].name} vence pronto`
          : `Tienes ${items.length} gastos que vencen pronto`;
      await this.push.sendToUser(userId, {
        title: "Gastos próximos",
        body,
        data: { type: "upcoming_expenses" },
      });
    }
  }
}
