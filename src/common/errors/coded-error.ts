/**
 * Cuerpo de una HttpException que lleva un codigo de dominio propio en vez del
 * codigo generico por estado HTTP. AllExceptionsFilter lo lee y lo pone en
 * `extensions.code`; los datos extra van en `extensions` tal cual.
 *
 * Uso: `throw new BadRequestException(codedError('INSUFFICIENT_BALANCE', 'mensaje', { available: 10 }))`.
 */
export interface CodedErrorBody {
  message: string;
  code: string;
  extensions?: Record<string, unknown>;
}

export const codedError = (
  code: string,
  message: string,
  extensions?: Record<string, unknown>,
): CodedErrorBody => ({ message, code, extensions });

export const isCodedErrorBody = (body: unknown): body is CodedErrorBody =>
  typeof body === 'object' &&
  body !== null &&
  typeof (body as { code?: unknown }).code === 'string' &&
  typeof (body as { message?: unknown }).message === 'string';

/**
 * Extensiones que se permite que lleguen al cliente. formatError descarta el
 * resto (stacktrace, detalles internos del driver).
 */
export const PUBLIC_ERROR_EXTENSIONS = [
  'code',
  'available',
  'currentTermsVersion',
  'currentPrivacyVersion',
] as const;
