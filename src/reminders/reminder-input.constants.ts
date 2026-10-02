export const TITLE_MIN_LENGTH = 1;
export const TITLE_MAX_LENGTH = 80;
export const NOTE_MAX_LENGTH = 500;
export const MIN_LEAD_DAYS = 0;
export const MAX_LEAD_DAYS = 30;
export const DEFAULT_NOTIFY_TIME = '09:00';
/**
 * Ultima hora de aviso que el cron entrega: corre en :00/:15/:30/:45, asi que
 * un aviso de 23:46 a 23:59 caeria ya en el dia siguiente y nunca saldria.
 */
export const MAX_NOTIFY_TIME = '23:45';
export const NOTIFY_TIME_PATTERN =
  /^(([01]\d|2[0-2]):[0-5]\d|23:[0-3]\d|23:4[0-5])$/;
export const NOTIFY_TIME_MESSAGE = `notifyTime debe tener formato HH:mm y no pasar de ${MAX_NOTIFY_TIME}`;
