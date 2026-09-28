import { MigrationInterface, QueryRunner } from 'typeorm';

export class addUsers1790100000002 implements MigrationInterface {
  name = 'addUsers1790100000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "users" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "email" citext NOT NULL, "passwordHash" text NOT NULL, "hasPassword" boolean NOT NULL DEFAULT true, "firstName" text NOT NULL, "lastName" text NOT NULL DEFAULT '', "currency" text NOT NULL DEFAULT 'USD', "avatarUrl" text, "timezone" text NOT NULL DEFAULT 'UTC', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_951b8f1dfc94ac1d0301a14b7e1" UNIQUE ("uuid"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_users_email_active" ON "users"  ("email") WHERE "deletedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."uq_users_email_active"`);
    await queryRunner.query(`DROP TABLE "users"`);
  }
}
