import { ConflictException } from '@nestjs/common';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';

/** Codigo de Postgres para violacion de restriccion unica. */
const UNIQUE_VIOLATION = '23505';

/** Mensaje del Conflict cuando una llave vuelve con otro contenido. */
export const IDEMPOTENCY_KEY_REUSED_MESSAGE =
  'La llave de idempotencia ya se uso con otra solicitud';

/**
 * true si el error es la violacion del indice unico `indexName`. Postgres
 * reporta el nombre del indice en `constraint`, tambien para los parciales.
 */
export const isUniqueViolationOn = (
  error: unknown,
  indexName: string,
): boolean => {
  if (!(error instanceof QueryFailedError)) return false;
  const driverError = error.driverError as
    | { code?: string; constraint?: string }
    | undefined;
  return (
    driverError?.code === UNIQUE_VIOLATION &&
    driverError.constraint === indexName
  );
};

export interface CreateOnceOptions<T> {
  dataSource: DataSource;
  /** Llave del intento. Sin ella se crea siempre, como antes. */
  idempotencyKey: string | null | undefined;
  /** Indice unico (userId, idempotencyKey) de la tabla. */
  indexName: string;
  /** Fila previa con esa llave del usuario, INCLUIDAS las borradas. */
  findExisting: (key: string, manager: EntityManager) => Promise<T | null>;
  /** Lanza Conflict si la fila previa no corresponde a lo que se pide ahora. */
  assertSamePayload: (existing: T) => void;
  /** Escritura. Corre en la misma transaccion que el chequeo de la llave. */
  write: (manager: EntityManager) => Promise<T>;
  /** Antes del chequeo, en la misma transaccion (p. ej. el lock del usuario). */
  prepare?: (manager: EntityManager) => Promise<void>;
}

export interface CreateOnceResult<T> {
  entity: T;
  /** true si la fila ya existia: no se escribio nada y NO hay que emitir eventos. */
  replayed: boolean;
}

/**
 * Crea una fila una sola vez por (usuario, llave). Chequeo de la llave y
 * escritura van en UNA transaccion; si la llave ya existe se devuelve la fila
 * existente. Si dos peticiones con la misma llave corren a la vez y la segunda
 * choca con el indice unico (23505), la transaccion se revierte y se relee la
 * fila ganadora. Una llave con otro contenido es Conflict (via
 * `assertSamePayload`).
 */
export const createOnce = async <T>(
  options: CreateOnceOptions<T>,
): Promise<CreateOnceResult<T>> => {
  const {
    dataSource,
    idempotencyKey,
    indexName,
    findExisting,
    assertSamePayload,
    write,
    prepare,
  } = options;

  const replay = (existing: T): CreateOnceResult<T> => {
    assertSamePayload(existing);
    return { entity: existing, replayed: true };
  };

  try {
    return await dataSource.transaction(async (manager) => {
      await prepare?.(manager);
      if (idempotencyKey) {
        const existing = await findExisting(idempotencyKey, manager);
        if (existing) return replay(existing);
      }
      return { entity: await write(manager), replayed: false };
    });
  } catch (error) {
    if (!idempotencyKey || !isUniqueViolationOn(error, indexName)) throw error;
    // La peticion gemela ya hizo commit: la fila ganadora es visible.
    const winner = await findExisting(idempotencyKey, dataSource.manager);
    if (!winner) throw error;
    return replay(winner);
  }
};

/** Conflict para una llave reutilizada con otro contenido. */
export const keyReusedConflict = (): ConflictException =>
  new ConflictException(IDEMPOTENCY_KEY_REUSED_MESSAGE);
