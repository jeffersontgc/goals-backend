import { MigrationInterface, QueryRunner } from 'typeorm';

export class addUserAchievements1790100000017 implements MigrationInterface {
  name = 'addUserAchievements1790100000017';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "user_achievements" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "achievementId" integer NOT NULL, "unlockedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_fed390010592341e305fe5a233a" UNIQUE ("uuid"), CONSTRAINT "PK_3d94aba7e9ed55365f68b5e77fa" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_ua_user_unlockedAt" ON "user_achievements"  ("userId", "unlockedAt") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_ua_user_ach" ON "user_achievements"  ("userId", "achievementId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "user_achievements" ADD CONSTRAINT "FK_6a5a5816f54d0044ba5f3dc2b74" FOREIGN KEY ("achievementId") REFERENCES "achievements"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_achievements" DROP CONSTRAINT "FK_6a5a5816f54d0044ba5f3dc2b74"`,
    );
    await queryRunner.query(`DROP INDEX "public"."uq_ua_user_ach"`);
    await queryRunner.query(`DROP INDEX "public"."idx_ua_user_unlockedAt"`);
    await queryRunner.query(`DROP TABLE "user_achievements"`);
  }
}
