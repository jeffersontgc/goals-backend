import { MigrationInterface, QueryRunner } from 'typeorm';

export class addLegalConsents1790100000020 implements MigrationInterface {
  name = 'addLegalConsents1790100000020';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Evidencia de aceptacion de terminos y privacidad. Solo se inserta.
    await queryRunner.query(
      `CREATE TABLE "legal_consents" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "document" text NOT NULL, "version" text NOT NULL, "acceptedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "platform" text, "source" text NOT NULL, CONSTRAINT "UQ_5f9c02f7be8e69e8e4531b3c951" UNIQUE ("uuid"), CONSTRAINT "chk_lc_platform" CHECK ("platform" IS NULL OR "platform" IN ('ios', 'android', 'web')), CONSTRAINT "chk_lc_source" CHECK ("source" IN ('REGISTER', 'SOCIAL_SIGNUP', 'RECONSENT')), CONSTRAINT "chk_lc_document" CHECK ("document" IN ('TERMS', 'PRIVACY')), CONSTRAINT "PK_99429427aed6fb6c904c8165fa6" PRIMARY KEY ("id"))`,
    );
    // legalStatus lee la ultima aceptacion por documento: (userId, document, acceptedAt).
    await queryRunner.query(
      `CREATE INDEX "idx_lc_user_document_acceptedAt" ON "legal_consents"  ("userId", "document", "acceptedAt") `,
    );
    await queryRunner.query(
      `ALTER TABLE "legal_consents" ADD CONSTRAINT "FK_b38010bbe8382a2656038134170" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "legal_consents" DROP CONSTRAINT "FK_b38010bbe8382a2656038134170"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."idx_lc_user_document_acceptedAt"`,
    );
    await queryRunner.query(`DROP TABLE "legal_consents"`);
  }
}
