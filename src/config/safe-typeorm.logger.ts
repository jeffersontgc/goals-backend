import { Logger } from '@nestjs/common';
import { Logger as TypeOrmLogger } from 'typeorm';

/**
 * Logger de TypeORM fuera de desarrollo. El de consola imprime la consulta
 * fallida con `-- PARAMETERS: [...]`, y los parametros llevan correos, hashes,
 * nombres, montos y notas. Este solo deja el mensaje del error: nunca la
 * consulta ni sus parametros. El resto de eventos se ignora, igual que con
 * `logging: ['error']`.
 */
export class SafeTypeOrmLogger implements TypeOrmLogger {
  private readonly logger = new Logger(SafeTypeOrmLogger.name);

  logQuery(): void {
    // Sin log de consultas fuera de desarrollo.
  }

  logQueryError(error: string | Error): void {
    const message = error instanceof Error ? error.message : error;
    this.logger.error(`consulta fallida: ${message}`);
  }

  logQuerySlow(time: number): void {
    this.logger.warn(`consulta lenta: ${time} ms`);
  }

  logSchemaBuild(): void {
    // synchronize esta apagado: no hay construccion de esquema que loguear.
  }

  logMigration(message: string): void {
    this.logger.log(message);
  }

  log(): void {
    // Avisos e info del driver: apagados, como con `logging: ['error']`.
  }
}
