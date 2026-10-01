/** Una version legal es una fecha: 2026-10-01. */
export const LEGAL_VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Version vigente si el entorno no fija LEGAL_TERMS_VERSION / LEGAL_PRIVACY_VERSION. */
export const DEFAULT_LEGAL_VERSION = '2026-10-01';

export const LEGAL_VERSION_MAX_LENGTH = 10;
