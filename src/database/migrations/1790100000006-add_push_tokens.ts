import { MigrationInterface, QueryRunner } from 'typeorm';

export class addPushTokens1790100000006 implements MigrationInterface {
  name = 'addPushTokens1790100000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "push_tokens" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "token" text NOT NULL, "platform" text NOT NULL, "deviceName" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "lastSeenAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_11e9652557f403240c5a883a8fe" UNIQUE ("uuid"), CONSTRAINT "UQ_869b4a9ba2c9e030aafc4b7dc7a" UNIQUE ("token"), CONSTRAINT "PK_32734e87f299c29ca3878861f4f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_push_tokens_user" ON "push_tokens"  ("userId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "push_tokens" ADD CONSTRAINT "FK_95b226ff93ba9b9edfd06136be0" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "push_tokens" DROP CONSTRAINT "FK_95b226ff93ba9b9edfd06136be0"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_push_tokens_user"`);
    await queryRunner.query(`DROP TABLE "push_tokens"`);
  }
}
