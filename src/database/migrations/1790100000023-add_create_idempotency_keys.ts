import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Idempotencia de las cuatro creaciones (meta, gasto fijo, ingreso y puntual),
 * igual que `transactions`: llave por intento de envio y unica por usuario.
 *
 * La columna es NULABLE a proposito: las filas existentes y las versiones del
 * app que aun no mandan llave siguen funcionando. El indice es parcial para que
 * las filas sin llave no compitan entre si. No filtra por `deletedAt`: un
 * reintento tardio de algo ya borrado no debe revivirlo.
 */
const TABLES = [
  { table: 'goals', index: 'uq_goals_user_idempotencyKey' },
  { table: 'fixed_expenses', index: 'uq_fe_user_idempotencyKey' },
  { table: 'incomes', index: 'uq_inc_user_idempotencyKey' },
  { table: 'one_off_movements', index: 'uq_oom_user_idempotencyKey' },
];

export class addCreateIdempotencyKeys1790100000023 implements MigrationInterface {
  name = 'addCreateIdempotencyKeys1790100000023';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const { table, index } of TABLES) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD "idempotencyKey" uuid`,
      );
      await queryRunner.query(
        `CREATE UNIQUE INDEX "${index}" ON "${table}" ("userId", "idempotencyKey") WHERE "idempotencyKey" IS NOT NULL`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const { table, index } of [...TABLES].reverse()) {
      await queryRunner.query(`DROP INDEX "public"."${index}"`);
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN "idempotencyKey"`,
      );
    }
  }
}
