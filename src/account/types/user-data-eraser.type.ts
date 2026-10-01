import { EntityManager } from 'typeorm';

/**
 * Lo que el borrado de cuenta necesita de cada dominio: borrar todas sus filas
 * del usuario dentro de la transaccion que se le pasa.
 */
export interface UserDataEraser {
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void>;
}
