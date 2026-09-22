/**
 * Aritmetica de la ventana de un mes.
 *
 * PRECONDICION: `monthStart`, `monthEnd` y `previousMonthKey` NO validan su
 * entrada. Asumen un monthKey `YYYY-MM` real. Con uno invalido devuelven basura
 * sin lanzar: `monthEnd("2026-13")` da `"2026-13-31"`, que solo revienta mas
 * tarde, cuando Postgres lo casta a date.
 *
 * Validar es responsabilidad del llamador, en la frontera: todo resolver o
 * servicio que reciba un monthKey del cliente lanza `BadRequestException` si
 * `isMonthKey` falla, antes de pasarlo a estos helpers. Se hace asi, y no dentro
 * de cada funcion, porque los repositorios del plan mensual las invocan por fila.
 */
const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** true si el valor tiene forma YYYY-MM con un mes real. */
export const isMonthKey = (value: string): boolean =>
  MONTH_KEY_PATTERN.test(value);

/** Primer dia del mes, como YYYY-MM-DD. */
export const monthStart = (monthKey: string): string => `${monthKey}-01`;

/** Ultimo dia del mes, como YYYY-MM-DD. */
export const monthEnd = (monthKey: string): string => {
  const [year, month] = monthKey.split('-').map(Number);
  // Date.UTC cuenta los meses desde 0, asi que el dia 0 del mes siguiente
  // es el ultimo dia de este mes.
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${monthKey}-${String(lastDay).padStart(2, '0')}`;
};

/**
 * true si la ventana de vigencia solapa el mes. Las fechas son YYYY-MM-DD, que
 * se comparan bien como texto sin convertirlas a Date.
 */
export const isActiveInMonth = (
  activeFrom: string,
  activeTo: string | null,
  monthKey: string,
): boolean =>
  activeFrom <= monthEnd(monthKey) &&
  (activeTo === null || activeTo >= monthStart(monthKey));

const partsInZone = (
  timeZone: string,
  now: Date,
  options: Intl.DateTimeFormatOptions,
): Record<string, string> => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    ...options,
  }).formatToParts(now);
  return parts.reduce<Record<string, string>>((acc, part) => {
    acc[part.type] = part.value;
    return acc;
  }, {});
};

/** Mes en curso (YYYY-MM) en la zona indicada. */
export const currentMonthKey = (
  timeZone: string,
  now: Date = new Date(),
): string => {
  const { year, month } = partsInZone(timeZone, now, {
    year: 'numeric',
    month: '2-digit',
  });
  return `${year}-${month}`;
};

/** Hora en curso (0-23) en la zona indicada. */
export const currentHourInZone = (
  timeZone: string,
  now: Date = new Date(),
): number => {
  // hourCycle h23 evita que medianoche salga como 24.
  const { hour } = partsInZone(timeZone, now, {
    hour: '2-digit',
    hourCycle: 'h23',
  });
  return Number(hour);
};

/** Dia del mes en curso (1-31) en la zona indicada. */
export const currentDayInZone = (
  timeZone: string,
  now: Date = new Date(),
): number => {
  const { day } = partsInZone(timeZone, now, { day: '2-digit' });
  return Number(day);
};

/** Mes anterior a la clave dada. */
export const previousMonthKey = (monthKey: string): string => {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** Mes siguiente a la clave dada. */
export const nextMonthKey = (monthKey: string): string => {
  const [year, month] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(year, month, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
