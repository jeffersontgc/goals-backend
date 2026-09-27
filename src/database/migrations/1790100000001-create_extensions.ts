import { MigrationInterface, QueryRunner } from 'typeorm';

export class createExtensions1790100000001 implements MigrationInterface {
  name = 'createExtensions1790100000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "citext";`);
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // Dropear extensiones compartidas es peligroso: pueden estar en uso por
    // otras tablas o bases. No se revierten aquí.
  }
}
