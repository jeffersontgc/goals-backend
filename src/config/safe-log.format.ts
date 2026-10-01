import { format } from 'winston';

/**
 * Propiedades que un QueryFailedError de TypeORM copia del error de Postgres:
 * la consulta con sus parametros y el `detail` ("Key (email)=(ana@...) already
 * exists"). Llevan datos personales y no deben salir en un log.
 */
const SENSITIVE_ERROR_KEYS = ['parameters', 'driverError', 'detail', 'query'];

/** Un Error se reduce a su stack (que ya empieza por clase y mensaje). */
const toSafeTrace = (value: unknown): unknown =>
  value instanceof Error
    ? (value.stack ?? `${value.name}: ${value.message}`)
    : value;

/**
 * nest-winston mete el Error de `logger.error(msg, err)` tal cual en
 * `info.stack`, y el formato JSON de produccion lo serializa con todas sus
 * propiedades propias. Este formato deja solo el stack de texto y quita los
 * campos sensibles que se esparcen cuando el mensaje mismo es el Error.
 */
export const safeErrorFormat = format((info) => {
  if (Array.isArray(info.stack)) {
    info.stack = info.stack.map(toSafeTrace);
  }
  if (info.error instanceof Error) {
    info.error = toSafeTrace(info.error);
  }
  for (const key of SENSITIVE_ERROR_KEYS) {
    delete info[key];
  }
  return info;
});
