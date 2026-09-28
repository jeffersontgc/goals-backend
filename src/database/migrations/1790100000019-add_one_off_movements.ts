import { MigrationInterface, QueryRunner } from 'typeorm';

export class addOneOffMovements1790100000019 implements MigrationInterface {
  name = 'addOneOffMovements1790100000019';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "one_off_movements" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "type" text NOT NULL, "name" text NOT NULL, "amount" numeric(14,2) NOT NULL, "date" date NOT NULL, "category" text NOT NULL, "notes" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_1f7b9db074a553bf26b18d031f4" UNIQUE ("uuid"), CONSTRAINT "chk_oom_type" CHECK ("type" IN ('income', 'expense')), CONSTRAINT "chk_oom_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_53bb1f46dcaaa434ea8f8aff677" PRIMARY KEY ("id"))`,
    );
    // Lista del mes y agregados de analiticas filtran por (userId, date).
    await queryRunner.query(
      `CREATE INDEX "idx_oom_user_date" ON "one_off_movements"  ("userId", "date") `,
    );
    await queryRunner.query(
      `ALTER TABLE "one_off_movements" ADD CONSTRAINT "FK_a8670e59e088a1f2ed798afcad4" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "one_off_movements" DROP CONSTRAINT "FK_a8670e59e088a1f2ed798afcad4"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_oom_user_date"`);
    await queryRunner.query(`DROP TABLE "one_off_movements"`);
  }
}
