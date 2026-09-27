/**
 * Mezcla de actualizaciones parciales.
 *
 * En una actualizacion parcial hay TRES situaciones, no dos, y el operador `??`
 * solo distingue dos: confunde "borra este campo" con "no lo toques".
 *
 *   campo ausente   -> undefined -> conservar el valor actual
 *   campo con valor -> valor     -> reemplazar
 *   campo en null   -> null      -> BORRAR
 *
 * Con `input.x ?? actual.x`, el tercer caso cae en el primero: el usuario quita
 * la fecha objetivo, la app confirma "actualizado" y la fecha sigue ahi.
 */

/**
 * Para campos NULABLES, que el usuario puede vaciar a proposito.
 * Solo `undefined` conserva; `null` borra.
 */
export const patchNullable = <T>(
  incoming: T | null | undefined,
  current: T | null | undefined,
): T | undefined =>
  (incoming === undefined ? current : (incoming ?? undefined)) ?? undefined;

/**
 * Para campos OBLIGATORIOS, que no se pueden vaciar. Un `null` se trata como si
 * no se hubiera enviado, en vez de escribirlo: sin esto, `String(null)` guarda
 * la cadena "null" y la fila queda corrupta.
 */
export const patchRequired = <T>(
  incoming: T | null | undefined,
  current: T,
): T => (incoming === undefined || incoming === null ? current : incoming);
