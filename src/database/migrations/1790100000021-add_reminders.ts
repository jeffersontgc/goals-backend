import { MigrationInterface, QueryRunner } from 'typeorm';

export class addReminders1790100000021 implements MigrationInterface {
  name = 'addReminders1790100000021';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "reminders" (
        "id" SERIAL PRIMARY KEY,
        "uuid" uuid NOT NULL UNIQUE,
        "userId" integer NOT NULL,
        "kind" text NOT NULL,
        "sourceId" integer NULL,
        "title" text NULL,
        "note" text NULL,
        "amount" numeric(14,2) NULL,
        "repeat" text NULL,
        "anchorDate" date NULL,
        "leadDays" smallint NOT NULL,
        "notifyTime" time NOT NULL DEFAULT '09:00',
        "isEnabled" boolean NOT NULL DEFAULT true,
        "doneThrough" date NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz NULL,
        CONSTRAINT "chk_reminders_kind" CHECK ("kind" IN ('standalone', 'expense', 'income')),
        CONSTRAINT "chk_reminders_amount_positive" CHECK ("amount" IS NULL OR "amount" > 0),
        CONSTRAINT "chk_reminders_repeat" CHECK ("repeat" IS NULL OR "repeat" IN ('once', 'weekly', 'monthly', 'yearly')),
        CONSTRAINT "chk_reminders_lead_days" CHECK ("leadDays" BETWEEN 0 AND 30),
        CONSTRAINT "chk_reminders_shape" CHECK (
          ("kind" = 'standalone' AND "sourceId" IS NULL AND "title" IS NOT NULL AND "repeat" IS NOT NULL AND "anchorDate" IS NOT NULL)
          OR ("kind" <> 'standalone' AND "sourceId" IS NOT NULL AND "repeat" IS NULL AND "anchorDate" IS NULL)
        ),
        CONSTRAINT "FK_f8e4bc520d9e692652afaf3308b" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      )`);
    await queryRunner.query(
      `CREATE INDEX "idx_reminders_user_enabled" ON "reminders" ("userId", "isEnabled")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_reminders_linked_source" ON "reminders" ("kind", "sourceId") WHERE "sourceId" IS NOT NULL AND "deletedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "reminders"`);
  }
}
