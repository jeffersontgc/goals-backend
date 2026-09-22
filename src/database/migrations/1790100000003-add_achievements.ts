import { MigrationInterface, QueryRunner } from 'typeorm';

export class addAchievements1790100000003 implements MigrationInterface {
  name = 'addAchievements1790100000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "achievements" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "code" text NOT NULL, "name" text NOT NULL, "description" text NOT NULL, "iconKey" text NOT NULL, "criteria" jsonb NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_14aa3957e14bd426f7ab3744a2d" UNIQUE ("uuid"), CONSTRAINT "UQ_cd74882f69ff37d7330e89c63d5" UNIQUE ("code"), CONSTRAINT "PK_1bc19c37c6249f70186f318d71d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_ach_isActive" ON "achievements"  ("isActive") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_ach_code" ON "achievements"  ("code") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."uq_ach_code"`);
    await queryRunner.query(`DROP INDEX "public"."idx_ach_isActive"`);
    await queryRunner.query(`DROP TABLE "achievements"`);
  }
}
