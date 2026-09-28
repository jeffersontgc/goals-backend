/** Codigos de error de dominio del balance disponible (extensions.code). */
export const MONEY_FLOW_ERROR_CODES = {
  /** Abono (o borrado de retiro) mayor que el balance disponible. */
  INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',
} as const;
