import { MigrationInterface, QueryRunner } from 'typeorm';

export class addGoals1790100000007 implements MigrationInterface {
  name = 'addGoals1790100000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "goals" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "name" text NOT NULL, "targetAmount" numeric(14,2) NOT NULL, "currentAmount" numeric(14,2) NOT NULL DEFAULT '0', "imageUrl" text, "productLink" text, "status" text NOT NULL DEFAULT 'pending', "targetDate" date, "category" text, "completedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_0b9e985bca446e851a802432bef" UNIQUE ("uuid"), CONSTRAINT "PK_26e17b251afab35580dff769223" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_goals_user_completedAt" ON "goals"  ("userId", "completedAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_goals_user_targetDate" ON "goals"  ("userId", "targetDate") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_goals_user_category" ON "goals"  ("userId", "category") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_goals_user_createdAt" ON "goals"  ("userId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_goals_user_status" ON "goals"  ("userId", "status") `,
    );
    await queryRunner.query(
      `ALTER TABLE "goals" ADD CONSTRAINT "FK_57dd8a3fc26eb760d076bf8840e" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "goals" DROP CONSTRAINT "FK_57dd8a3fc26eb760d076bf8840e"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_goals_user_status"`);
    await queryRunner.query(`DROP INDEX "public"."idx_goals_user_createdAt"`);
    await queryRunner.query(`DROP INDEX "public"."idx_goals_user_category"`);
    await queryRunner.query(`DROP INDEX "public"."idx_goals_user_targetDate"`);
    await queryRunner.query(`DROP INDEX "public"."idx_goals_user_completedAt"`);
    await queryRunner.query(`DROP TABLE "goals"`);
  }
}
