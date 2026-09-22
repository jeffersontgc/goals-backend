import { MigrationInterface, QueryRunner } from 'typeorm';

export class addFixedExpenses1790100000009 implements MigrationInterface {
  name = 'addFixedExpenses1790100000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "fixed_expenses" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "name" text NOT NULL, "amount" numeric(14,2) NOT NULL, "dueDay" integer, "category" text NOT NULL, "notes" text, "notifyEnabled" boolean NOT NULL DEFAULT false, "activeFrom" date NOT NULL DEFAULT ('now'::text)::date, "activeTo" date, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_ade863c469dd445b29f2726622e" UNIQUE ("uuid"), CONSTRAINT "PK_dc4b92826670ae9b779ad9ebf90" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_fe_user_activeTo" ON "fixed_expenses"  ("userId", "activeTo") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_fe_user_activeFrom" ON "fixed_expenses"  ("userId", "activeFrom") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_fe_user_notify" ON "fixed_expenses"  ("userId", "notifyEnabled") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_fe_user_dueDay" ON "fixed_expenses"  ("userId", "dueDay") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_fe_user_category" ON "fixed_expenses"  ("userId", "category") `,
    );
    await queryRunner.query(
      `ALTER TABLE "fixed_expenses" ADD CONSTRAINT "FK_e9ae5ca55b6308a134028187821" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "fixed_expenses" DROP CONSTRAINT "FK_e9ae5ca55b6308a134028187821"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_fe_user_category"`);
    await queryRunner.query(`DROP INDEX "public"."idx_fe_user_dueDay"`);
    await queryRunner.query(`DROP INDEX "public"."idx_fe_user_notify"`);
    await queryRunner.query(`DROP INDEX "public"."idx_fe_user_activeFrom"`);
    await queryRunner.query(`DROP INDEX "public"."idx_fe_user_activeTo"`);
    await queryRunner.query(`DROP TABLE "fixed_expenses"`);
  }
}
