import { MigrationInterface, QueryRunner } from 'typeorm';

export class addReminderDeliveries1790100000022 implements MigrationInterface {
  name = 'addReminderDeliveries1790100000022';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "reminder_deliveries" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer NOT NULL,
        "reminderId" integer NOT NULL,
        "occurrenceDate" date NOT NULL,
        "kind" text NOT NULL,
        "sentAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "chk_reminder_deliveries_kind" CHECK ("kind" IN ('advance', 'due_day')),
        CONSTRAINT "uq_reminder_delivery" UNIQUE ("reminderId", "occurrenceDate", "kind"),
        CONSTRAINT "FK_55e2b4352a080291f687b59d60e" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_e73bcc3d551019f7b60aae7bcbc" FOREIGN KEY ("reminderId") REFERENCES "reminders"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "idx_reminder_deliveries_user_sent" ON "reminder_deliveries" ("userId", "sentAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "reminder_deliveries"`);
  }
}
