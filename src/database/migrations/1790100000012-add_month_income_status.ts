import { MigrationInterface, QueryRunner } from 'typeorm';

export class addMonthIncomeStatus1790100000012 implements MigrationInterface {
  name = 'addMonthIncomeStatus1790100000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "month_income_status" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "incomeId" integer NOT NULL, "monthKey" character(7) NOT NULL, "status" text NOT NULL DEFAULT 'pending', "amount" numeric(14,2) NOT NULL DEFAULT '0', "receivedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_e8b8afe1c68de94c89133a36f84" UNIQUE ("uuid"), CONSTRAINT "uq_mis_income_month" UNIQUE ("incomeId", "monthKey"), CONSTRAINT "PK_92b46a9e2d95173e67f640c4149" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_mis_user_month_status" ON "month_income_status"  ("userId", "monthKey", "status") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_mis_user_month" ON "month_income_status"  ("userId", "monthKey") `,
    );
    await queryRunner.query(
      `ALTER TABLE "month_income_status" ADD CONSTRAINT "FK_c842c840ad25d77a5b619f822e8" FOREIGN KEY ("incomeId") REFERENCES "incomes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "month_income_status" DROP CONSTRAINT "FK_c842c840ad25d77a5b619f822e8"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_mis_user_month"`);
    await queryRunner.query(`DROP INDEX "public"."idx_mis_user_month_status"`);
    await queryRunner.query(`DROP TABLE "month_income_status"`);
  }
}
