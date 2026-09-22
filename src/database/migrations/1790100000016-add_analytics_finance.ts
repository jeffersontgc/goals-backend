import { MigrationInterface, QueryRunner } from 'typeorm';

export class addAnalyticsFinance1790100000016 implements MigrationInterface {
  name = 'addAnalyticsFinance1790100000016';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "analytics_finance" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "yearMonth" character(7) NOT NULL, "totalExpensesPlanned" numeric(14,2) NOT NULL DEFAULT '0', "totalExpensesPaid" numeric(14,2) NOT NULL DEFAULT '0', "totalExpensesSkipped" numeric(14,2) NOT NULL DEFAULT '0', "totalIncomesPlanned" numeric(14,2) NOT NULL DEFAULT '0', "totalIncomesReceived" numeric(14,2) NOT NULL DEFAULT '0', "netCashFlow" numeric(14,2) NOT NULL DEFAULT '0', "expensesByCategory" jsonb NOT NULL DEFAULT '{}', "incomesByCategory" jsonb NOT NULL DEFAULT '{}', "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_2e58fd78f0fd17c0da8711d34fa" UNIQUE ("uuid"), CONSTRAINT "uq_af_user_yearMonth" UNIQUE ("userId", "yearMonth"), CONSTRAINT "PK_17e7ea1dd5cc5ab2bd348e78188" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_af_user_yearMonth_desc" ON "analytics_finance"  ("userId", "yearMonth") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_af_user_yearMonth_desc"`);
    await queryRunner.query(`DROP TABLE "analytics_finance"`);
  }
}
