/** Caracteres finales que deja ver un token enmascarado. */
const VISIBLE_TOKEN_CHARS = 4;
const MASK = '***';

/**
 * Token apto para un log: solo sus ultimos caracteres, para poder distinguir
 * dispositivos sin dejar el token usable. Uno demasiado corto sale entero
 * enmascarado.
 */
export const maskToken = (
  token: string,
  visibleChars: number = VISIBLE_TOKEN_CHARS,
): string =>
  token.length <= visibleChars ? MASK : `${MASK}${token.slice(-visibleChars)}`;

/**
 * Nombre de la clase del error, sin su mensaje. Para errores de librerias que
 * meten datos del usuario en el mensaje (google-auth-library incluye el payload
 * del token).
 */
export const getErrorClassName = (error: unknown): string =>
  error instanceof Error ? error.constructor.name : typeof error;
