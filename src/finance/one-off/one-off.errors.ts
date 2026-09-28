/** Codigos de error de dominio de los movimientos puntuales (extensions.code). */
export const ONE_OFF_ERROR_CODES = {
  /** La fecha es posterior a hoy en la zona horaria del usuario. */
  DATE_IN_FUTURE: 'ONE_OFF_DATE_IN_FUTURE',
  /** La categoria no pertenece al tipo guardado (al editar). */
  CATEGORY_MISMATCH: 'ONE_OFF_CATEGORY_MISMATCH',
} as const;
