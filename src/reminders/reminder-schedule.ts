import {
  isActiveInMonth,
  isDateKey,
  monthEnd,
} from '@/common/utils/month-window.util';

import { ReminderDeliveryKind } from './reminder.enums';

/** Dia de calendario `YYYY-MM-DD`: nunca pasa por la zona horaria del servidor. */
export type DateKey = string;
export type Repeat = 'once' | 'weekly' | 'monthly' | 'yearly';

const DAY_MS = 86_400_000;
const DAYS_IN_WEEK = 7;
/** Este mes y el siguiente bastan: la anticipacion maxima es 30 dias. */
const LINKED_MONTHS_AHEAD = 2;

const toUtcMs = (date: DateKey): number => Date.parse(`${date}T00:00:00Z`);
const fromUtcMs = (ms: number): DateKey =>
  new Date(ms).toISOString().slice(0, 10);
const monthKeyOf = (date: DateKey): string => date.slice(0, 7);
const dayOf = (date: DateKey): number => Number(date.slice(8, 10));

const shiftMonth = (monthKey: string, months: number): string => {
  const [year, month] = monthKey.split('-').map(Number);
  const index = year * 12 + (month - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
};

export const addDays = (date: DateKey, days: number): DateKey =>
  fromUtcMs(toUtcMs(date) + days * DAY_MS);

/** El dia pedido, o el ultimo del mes si ese mes es mas corto. */
export const clampDayToMonth = (monthKey: string, day: number): DateKey => {
  const lastDay = dayOf(monthEnd(monthKey));
  return `${monthKey}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
};

export const alertDate = (occurrence: DateKey, leadDays: number): DateKey =>
  addDays(occurrence, -leadDays);

const laterOf = (a: DateKey, b: DateKey): DateKey => (a > b ? a : b);

/** Primer dia candidato: hoy, pero nunca antes de la referencia ni de lo hecho. */
const firstCandidate = (
  from: DateKey,
  anchorDate: DateKey,
  doneThrough: DateKey | null,
): DateKey => {
  const start = laterOf(from, anchorDate);
  return doneThrough && doneThrough >= start ? addDays(doneThrough, 1) : start;
};

export const nextStandaloneOccurrence = ({
  repeat,
  anchorDate,
  from,
  doneThrough,
}: {
  repeat: Repeat;
  anchorDate: DateKey;
  from: DateKey;
  doneThrough: DateKey | null;
}): DateKey | null => {
  if (!isDateKey(anchorDate)) return null;
  const start = firstCandidate(from, anchorDate, doneThrough);

  switch (repeat) {
    case 'once':
      return anchorDate >= start ? anchorDate : null;
    case 'weekly': {
      const offset =
        ((((toUtcMs(anchorDate) - toUtcMs(start)) / DAY_MS) % DAYS_IN_WEEK) +
          DAYS_IN_WEEK) %
        DAYS_IN_WEEK;
      return addDays(start, offset);
    }
    case 'monthly': {
      const day = dayOf(anchorDate);
      const thisMonth = clampDayToMonth(monthKeyOf(start), day);
      return thisMonth >= start
        ? thisMonth
        : clampDayToMonth(shiftMonth(monthKeyOf(start), 1), day);
    }
    case 'yearly': {
      const monthPart = anchorDate.slice(5, 7);
      const day = dayOf(anchorDate);
      const year = Number(start.slice(0, 4));
      const thisYear = clampDayToMonth(`${year}-${monthPart}`, day);
      return thisYear >= start
        ? thisYear
        : clampDayToMonth(`${year + 1}-${monthPart}`, day);
    }
  }
};

export const linkedOccurrences = ({
  day,
  activeFrom,
  activeTo,
  from,
  doneThrough,
}: {
  day: number;
  activeFrom: DateKey;
  activeTo: DateKey | null;
  from: DateKey;
  doneThrough: DateKey | null;
}): DateKey[] => {
  const occurrences: DateKey[] = [];
  for (let offset = 0; offset < LINKED_MONTHS_AHEAD; offset += 1) {
    const monthKey = shiftMonth(monthKeyOf(from), offset);
    const occurrence = clampDayToMonth(monthKey, day);
    const isActive = isActiveInMonth(activeFrom, activeTo, monthKey);
    const isPending =
      occurrence >= from && (!doneThrough || occurrence > doneThrough);
    if (isActive && isPending) occurrences.push(occurrence);
  }
  return occurrences;
};

/** Dias de calendario de `from` a `to` (negativo si `to` es anterior). */
export const daysBetween = (from: DateKey, to: DateKey): number =>
  Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);

/**
 * Avisos que tocan hoy para una ocurrencia pendiente (spec 4.2):
 * - `advance`: desde el dia de alerta hasta el vencimiento, y siempre a partir
 *   de la hora de aviso del dia en curso. Un dia de alerta perdido (servidor
 *   caido, reclamo liberado) sale al dia siguiente a esa hora, nunca de noche.
 *   Una ocurrencia pasada nunca avisa.
 * - `due_day`: solo ligados con anticipacion > 0, el dia del vencimiento y
 *   pasada la hora. Ese dia sustituye al `advance`: los dos dirian "vence hoy".
 */
export const dueAlertKinds = ({
  occurrence,
  today,
  leadDays,
  hasReachedNotifyTime,
  isLinked,
}: {
  occurrence: DateKey;
  today: DateKey;
  leadDays: number;
  hasReachedNotifyTime: boolean;
  isLinked: boolean;
}): ReminderDeliveryKind[] => {
  if (isLinked && leadDays > 0 && today === occurrence) {
    return hasReachedNotifyTime ? [ReminderDeliveryKind.DUE_DAY] : [];
  }
  const start = alertDate(occurrence, leadDays);
  const isInWindow = today >= start && today <= occurrence;
  return isInWindow && hasReachedNotifyTime
    ? [ReminderDeliveryKind.ADVANCE]
    : [];
};
