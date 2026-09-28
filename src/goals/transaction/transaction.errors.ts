/** Codigos de error de dominio de las transacciones de metas (extensions.code). */
export const TRANSACTION_ERROR_CODES = {
  /** Retiro mayor que lo ahorrado en la meta. */
  WITHDRAWAL_EXCEEDS_SAVED: 'WITHDRAWAL_EXCEEDS_SAVED',
  /** Borrar un abono cuyo dinero ya se retiro de la meta. */
  DEPOSIT_ALREADY_WITHDRAWN: 'DEPOSIT_ALREADY_WITHDRAWN',
  /** La meta ya tiene un ahorro previo vigente. */
  PRIOR_SAVINGS_ALREADY_SET: 'PRIOR_SAVINGS_ALREADY_SET',
} as const;
