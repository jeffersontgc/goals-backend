import { MigrationInterface, QueryRunner } from 'typeorm';

export class addTransactions1790100000008 implements MigrationInterface {
  name = 'addTransactions1790100000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "transactions" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "goalId" integer NOT NULL, "amount" numeric(14,2) NOT NULL, "type" text NOT NULL, "note" text, "photoUrl" text, "idempotencyKey" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_71ee7072c1ba2c23edc34fabfee" UNIQUE ("uuid"), CONSTRAINT "PK_a219afd8dd77ed80f5a862f1db9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tx_user_type_createdAt" ON "transactions"  ("userId", "type", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tx_goal_createdAt" ON "transactions"  ("goalId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_tx_user_createdAt" ON "transactions"  ("userId", "createdAt") `,
    );
    // Idempotencia de createGoalTransaction: un reintento con la misma llave no
    // puede crear un segundo abono. Incluye las filas borradas a proposito: un
    // reintento tardio de un abono ya borrado tampoco debe revivirlo.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_tx_user_idempotencyKey" ON "transactions"  ("userId", "idempotencyKey") `,
    );
    // Un solo ahorro previo vigente por meta. Parcial: un ahorro previo borrado
    // no bloquea volver a agregarlo.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_tx_goal_prior_savings" ON "transactions"  ("goalId") WHERE "type" = 'prior_savings' AND "deletedAt" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_6bb58f2b6e30cb51a6504599f41" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_b61b716d75c18e5b061266c9ac9" FOREIGN KEY ("goalId") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_b61b716d75c18e5b061266c9ac9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_6bb58f2b6e30cb51a6504599f41"`,
    );
    await queryRunner.query(`DROP INDEX "public"."uq_tx_goal_prior_savings"`);
    await queryRunner.query(`DROP INDEX "public"."uq_tx_user_idempotencyKey"`);
    await queryRunner.query(`DROP INDEX "public"."idx_tx_user_createdAt"`);
    await queryRunner.query(`DROP INDEX "public"."idx_tx_goal_createdAt"`);
    await queryRunner.query(`DROP INDEX "public"."idx_tx_user_type_createdAt"`);
    await queryRunner.query(`DROP TABLE "transactions"`);
  }
}
