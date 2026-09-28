/**
 * Aritmetica de dinero en centavos enteros.
 *
 * Postgres devuelve `numeric` como string y el cliente manda Float. Comparar
 * floats de JS (`0.1 + 0.2 > 0.3`) haria que un abono igual al balance exacto
 * fallara o que uno de un centavo de mas pasara. Todo se compara en centavos.
 */
const CENTS_PER_UNIT = 100;

/** Convierte un monto (numeric de Postgres o Float de GraphQL) a centavos. */
export const toCents = (amount: string | number): number =>
  Math.round(Number(amount) * CENTS_PER_UNIT);

/** Convierte centavos al numero que se expone por GraphQL. */
export const fromCents = (cents: number): number => cents / CENTS_PER_UNIT;

/** Convierte centavos al string que se guarda en una columna numeric(14,2). */
export const centsToNumeric = (cents: number): string =>
  (cents / CENTS_PER_UNIT).toFixed(2);
