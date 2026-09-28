import { MigrationInterface, QueryRunner } from 'typeorm';

export class addFinanceOpeningBalance1790100000018 implements MigrationInterface {
  name = 'addFinanceOpeningBalance1790100000018';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Una fila por usuario (UNIQUE userId): el upsert del saldo inicial se apoya
    // en ese indice. Sin fila = aun no configurado.
    await queryRunner.query(
      `CREATE TABLE "finance_opening_balance" ("id" SERIAL NOT NULL, "uuid" uuid NOT NULL, "userId" integer NOT NULL, "amount" numeric(14,2) NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_b10f9e34548f4665e5463f0fe3e" UNIQUE ("uuid"), CONSTRAINT "UQ_5218d935708320743606edf52b6" UNIQUE ("userId"), CONSTRAINT "chk_fob_amount_non_negative" CHECK ("amount" >= 0), CONSTRAINT "PK_2e04dd41cd17a289c40ced2e412" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "finance_opening_balance" ADD CONSTRAINT "FK_5218d935708320743606edf52b6" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "finance_opening_balance" DROP CONSTRAINT "FK_5218d935708320743606edf52b6"`,
    );
    await queryRunner.query(`DROP TABLE "finance_opening_balance"`);
  }
}
