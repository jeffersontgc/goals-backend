import { MigrationInterface, QueryRunner } from 'typeorm';

export class addUsersConfig1790100000004 implements MigrationInterface {
  name = 'addUsersConfig1790100000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "users_config" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "themeMode" text NOT NULL DEFAULT 'light', "accentColor" text NOT NULL DEFAULT '#143d2c', "sidebarColor" text NOT NULL DEFAULT '#143d2c', "buttonColor" text NOT NULL DEFAULT '#143d2c', "backgroundColor" text NOT NULL DEFAULT '#f8fafc', "cardStyle" text NOT NULL DEFAULT 'modern', "language" text NOT NULL DEFAULT 'es', "appMode" text NOT NULL DEFAULT 'goals', "isBiometricEnabled" boolean NOT NULL DEFAULT false, "remindersEnabled" boolean NOT NULL DEFAULT false, "reminderTime" TIME NOT NULL DEFAULT '20:00:00', "hasSeenOnboarding" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_80293106aee0d18f1258dabd591" UNIQUE ("uuid"), CONSTRAINT "UQ_c16b009fce4c78932b88b39ac52" UNIQUE ("userId"), CONSTRAINT "REL_c16b009fce4c78932b88b39ac5" UNIQUE ("userId"), CONSTRAINT "PK_b529cae1138818ca95223e95db8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "users_config" ADD CONSTRAINT "FK_c16b009fce4c78932b88b39ac52" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users_config" DROP CONSTRAINT "FK_c16b009fce4c78932b88b39ac52"`,
    );
    await queryRunner.query(`DROP TABLE "users_config"`);
  }
}
