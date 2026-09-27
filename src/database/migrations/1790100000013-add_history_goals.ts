import { MigrationInterface, QueryRunner } from 'typeorm';

export class addHistoryGoals1790100000013 implements MigrationInterface {
  name = 'addHistoryGoals1790100000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "history_goals" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "occurredAt" TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT now(), "action" text NOT NULL, "goalId" integer, "goalName" text, "goalUuid" uuid, "amount" numeric(14,2), "transactionId" integer, "transactionUuid" uuid, "metadata" jsonb, CONSTRAINT "UQ_366f7363d61728c3bec74cd5c9d" UNIQUE ("uuid"), CONSTRAINT "PK_81553b1a390b377054e471a77c7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_hg_user_goal_occurredAt" ON "history_goals"  ("userId", "goalId", "occurredAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_hg_user_action_occurredAt" ON "history_goals"  ("userId", "action", "occurredAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_hg_user_occurredAt" ON "history_goals"  ("userId", "occurredAt") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_hg_user_occurredAt"`);
    await queryRunner.query(
      `DROP INDEX "public"."idx_hg_user_action_occurredAt"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."idx_hg_user_goal_occurredAt"`,
    );
    await queryRunner.query(`DROP TABLE "history_goals"`);
  }
}
