/** Codigos de error de dominio de la aceptacion legal (extensions.code). */
export const LEGAL_ERROR_CODES = {
  /** La version aceptada no es la vigente: la app debe pedir legalVersions y volver a mostrarla. */
  VERSION_MISMATCH: 'LEGAL_VERSION_MISMATCH',
  /** Alta por login social sin las versiones aceptadas. */
  CONSENT_REQUIRED: 'LEGAL_CONSENT_REQUIRED',
} as const;
