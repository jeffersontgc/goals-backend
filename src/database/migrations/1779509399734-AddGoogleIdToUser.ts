import { MigrationInterface, QueryRunner } from "typeorm";

export class AddGoogleIdToUser1779509399734 implements MigrationInterface {
    name = 'AddGoogleIdToUser1779509399734'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "googleId" text`);
        await queryRunner.query(`ALTER TABLE "users" ADD CONSTRAINT "UQ_f382af58ab36057334fb262efd5" UNIQUE ("googleId")`);
        await queryRunner.query(`ALTER TABLE "analytics_finance" ALTER COLUMN "expensesByCategory" SET DEFAULT '{}'::jsonb`);
        await queryRunner.query(`ALTER TABLE "analytics_finance" ALTER COLUMN "incomesByCategory" SET DEFAULT '{}'::jsonb`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "analytics_finance" ALTER COLUMN "incomesByCategory" SET DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "analytics_finance" ALTER COLUMN "expensesByCategory" SET DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "UQ_f382af58ab36057334fb262efd5"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "googleId"`);
    }

}
