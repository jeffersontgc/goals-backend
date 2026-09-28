import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/**
 * Espacio de nombres del advisory lock (primer argumento de la forma de dos
 * enteros). Evita chocar con cualquier otro lock que se tome por id de usuario.
 */
const USER_MONEY_LOCK_NAMESPACE = 7401;

@Injectable()
export class MoneyFlowRepository {
  /**
   * Lock exclusivo por usuario hasta el fin de la transaccion del `manager`.
   * Dos operaciones de dinero del mismo usuario se serializan: la segunda lee
   * el balance y la llave de idempotencia DESPUES del commit de la primera.
   */
  async lockUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.query('SELECT pg_advisory_xact_lock($1, $2)', [
      USER_MONEY_LOCK_NAMESPACE,
      userId,
    ]);
  }
}
