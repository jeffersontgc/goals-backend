import { MigrationInterface, QueryRunner } from "typeorm";

export class AddPasswordResetTokens1779446898465 implements MigrationInterface {
    name = 'AddPasswordResetTokens1779446898465'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "password_reset_tokens" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "tokenHash" text NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL, "usedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_573c6c232c2b7d66202cbf49d87" UNIQUE ("uuid"), CONSTRAINT "PK_d16bebd73e844c48bca50ff8d3d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_password_reset_user_expires" ON "password_reset_tokens"  ("userId", "expiresAt") `);
        await queryRunner.query(`ALTER TABLE "analytics_finance" ALTER COLUMN "expensesByCategory" SET DEFAULT '{}'::jsonb`);
        await queryRunner.query(`ALTER TABLE "analytics_finance" ALTER COLUMN "incomesByCategory" SET DEFAULT '{}'::jsonb`);
        await queryRunner.query(`ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "FK_d6a19d4b4f6c62dcd29daa497e2" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "password_reset_tokens" DROP CONSTRAINT "FK_d6a19d4b4f6c62dcd29daa497e2"`);
        await queryRunner.query(`ALTER TABLE "analytics_finance" ALTER COLUMN "incomesByCategory" SET DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "analytics_finance" ALTER COLUMN "expensesByCategory" SET DEFAULT '{}'`);
        await queryRunner.query(`DROP INDEX "public"."idx_password_reset_user_expires"`);
        await queryRunner.query(`DROP TABLE "password_reset_tokens"`);
    }

}
