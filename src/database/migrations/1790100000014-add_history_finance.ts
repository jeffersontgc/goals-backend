import { MigrationInterface, QueryRunner } from 'typeorm';

export class addHistoryFinance1790100000014 implements MigrationInterface {
  name = 'addHistoryFinance1790100000014';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "history_finance" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "occurredAt" TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT now(), "action" text NOT NULL, "entityId" integer, "entityName" text, "entityUuid" uuid, "amount" numeric(14,2), "monthKey" character(7), "metadata" jsonb, CONSTRAINT "UQ_7b90e8596b73c16afe42b48a408" UNIQUE ("uuid"), CONSTRAINT "PK_c4362bfc194abdbad50e3996add" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_hf_user_entity_occurredAt" ON "history_finance"  ("userId", "entityId", "occurredAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_hf_user_monthKey_occurredAt" ON "history_finance"  ("userId", "monthKey", "occurredAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_hf_user_action_occurredAt" ON "history_finance"  ("userId", "action", "occurredAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_hf_user_occurredAt" ON "history_finance"  ("userId", "occurredAt") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_hf_user_occurredAt"`);
    await queryRunner.query(
      `DROP INDEX "public"."idx_hf_user_action_occurredAt"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."idx_hf_user_monthKey_occurredAt"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."idx_hf_user_entity_occurredAt"`,
    );
    await queryRunner.query(`DROP TABLE "history_finance"`);
  }
}
