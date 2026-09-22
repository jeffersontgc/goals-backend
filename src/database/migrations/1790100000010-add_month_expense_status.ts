import { MigrationInterface, QueryRunner } from 'typeorm';

export class addMonthExpenseStatus1790100000010 implements MigrationInterface {
  name = 'addMonthExpenseStatus1790100000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "month_expense_status" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "expenseId" integer NOT NULL, "monthKey" character(7) NOT NULL, "status" text NOT NULL DEFAULT 'pending', "amount" numeric(14,2) NOT NULL DEFAULT '0', "paidAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_89b7588398b7927cb493ee021a0" UNIQUE ("uuid"), CONSTRAINT "uq_mes_expense_month" UNIQUE ("expenseId", "monthKey"), CONSTRAINT "PK_c39a5e5f967929021aad30012de" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_mes_user_month_status" ON "month_expense_status"  ("userId", "monthKey", "status") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_mes_user_month" ON "month_expense_status"  ("userId", "monthKey") `,
    );
    await queryRunner.query(
      `ALTER TABLE "month_expense_status" ADD CONSTRAINT "FK_c314c8f1c6a1ce219d77a8ae0ca" FOREIGN KEY ("expenseId") REFERENCES "fixed_expenses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "month_expense_status" DROP CONSTRAINT "FK_c314c8f1c6a1ce219d77a8ae0ca"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_mes_user_month"`);
    await queryRunner.query(`DROP INDEX "public"."idx_mes_user_month_status"`);
    await queryRunner.query(`DROP TABLE "month_expense_status"`);
  }
}
