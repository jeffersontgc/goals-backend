import { MigrationInterface, QueryRunner } from 'typeorm';

export class addAnalyticsGoals1790100000015 implements MigrationInterface {
  name = 'addAnalyticsGoals1790100000015';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "analytics_goals" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "yearMonth" character(7) NOT NULL, "totalDeposits" numeric(14,2) NOT NULL DEFAULT '0', "totalWithdrawals" numeric(14,2) NOT NULL DEFAULT '0', "netSavings" numeric(14,2) NOT NULL DEFAULT '0', "goalsCreated" integer NOT NULL DEFAULT '0', "goalsCompleted" integer NOT NULL DEFAULT '0', "activeGoals" integer NOT NULL DEFAULT '0', "topCategory" text, "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_9d3f35dfa1b75f0a03a8a8775e2" UNIQUE ("uuid"), CONSTRAINT "uq_ag_user_yearMonth" UNIQUE ("userId", "yearMonth"), CONSTRAINT "PK_9b7eb4c80d280cf0084d4ec0e2b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_ag_user_yearMonth_desc" ON "analytics_goals"  ("userId", "yearMonth") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_ag_user_yearMonth_desc"`);
    await queryRunner.query(`DROP TABLE "analytics_goals"`);
  }
}
