import { MigrationInterface, QueryRunner } from 'typeorm';

export class addIncomes1790100000011 implements MigrationInterface {
  name = 'addIncomes1790100000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "incomes" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "name" text NOT NULL, "amount" numeric(14,2) NOT NULL, "receiveDay" integer, "category" text NOT NULL, "notes" text, "notifyEnabled" boolean NOT NULL DEFAULT false, "activeFrom" date NOT NULL DEFAULT ('now'::text)::date, "activeTo" date, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_5ab6f9dec1d76c28828a8c61aca" UNIQUE ("uuid"), CONSTRAINT "PK_d737b3d0314c1f0da5461a55e5e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_inc_user_activeTo" ON "incomes"  ("userId", "activeTo") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_inc_user_activeFrom" ON "incomes"  ("userId", "activeFrom") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_inc_user_notify" ON "incomes"  ("userId", "notifyEnabled") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_inc_user_receiveDay" ON "incomes"  ("userId", "receiveDay") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_inc_user_category" ON "incomes"  ("userId", "category") `,
    );
    await queryRunner.query(
      `ALTER TABLE "incomes" ADD CONSTRAINT "FK_f6b7c6bbe04a203dfc67ae627ab" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "incomes" DROP CONSTRAINT "FK_f6b7c6bbe04a203dfc67ae627ab"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_inc_user_category"`);
    await queryRunner.query(`DROP INDEX "public"."idx_inc_user_receiveDay"`);
    await queryRunner.query(`DROP INDEX "public"."idx_inc_user_notify"`);
    await queryRunner.query(`DROP INDEX "public"."idx_inc_user_activeFrom"`);
    await queryRunner.query(`DROP INDEX "public"."idx_inc_user_activeTo"`);
    await queryRunner.query(`DROP TABLE "incomes"`);
  }
}
