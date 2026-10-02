import { AppLanguage, Currency } from '@/common/enums';

import { ReminderDeliveryKind, ReminderKind } from './reminder.enums';

/** Aviso que toca enviar en esta corrida, ya con los datos para el texto. */
export interface DueAlert {
  reminderId: number;
  reminderUuid: string;
  userId: number;
  /** YYYY-MM-DD: el vencimiento del que avisa. */
  occurrenceDate: string;
  kind: ReminderDeliveryKind;
  sourceKind: ReminderKind;
  /** Solo en los ligados: el gasto o ingreso que la app abre. */
  sourceUuid: string | null;
  title: string;
  /** numeric como string */
  amount: string | null;
  note: string | null;
  /** Dias desde hoy (en la zona del usuario) hasta el vencimiento; 0 = hoy. */
  daysUntil: number;
}

export interface ReminderNotification {
  title: string;
  body: string;
  data: Record<string, unknown>;
}

const TODAY = 0;
const TOMORROW = 1;
const SEPARATOR = ' · ';
const FALLBACK_BODY = 'GoalsPay';

const LOCALE_BY_LANGUAGE: Record<AppLanguage, string> = {
  [AppLanguage.ES]: 'es-NI',
  [AppLanguage.EN]: 'en-US',
};

/** Frase por cercania: hoy, manana o en N dias (N >= 2). */
interface DayPhrases {
  today: (title: string) => string;
  tomorrow: (title: string) => string;
  inDays: (title: string, days: number) => string;
}

interface LanguageCopy {
  expense: DayPhrases;
  income: DayPhrases;
  standalone: DayPhrases;
  groupedTitle: string;
  groupedBody: (count: number) => string;
}

const COPY: Record<AppLanguage, LanguageCopy> = {
  [AppLanguage.ES]: {
    expense: {
      today: (title) => `${title} vence hoy y sigue pendiente`,
      tomorrow: (title) => `${title} vence mañana`,
      inDays: (title, days) => `${title} vence en ${days} días`,
    },
    income: {
      today: (title) => `${title}: lo recibes hoy`,
      tomorrow: (title) => `${title}: lo recibes mañana`,
      inDays: (title, days) => `${title}: lo recibes en ${days} días`,
    },
    standalone: {
      today: (title) => `${title}${SEPARATOR}hoy`,
      tomorrow: (title) => `${title}${SEPARATOR}mañana`,
      inDays: (title, days) => `${title}${SEPARATOR}en ${days} días`,
    },
    groupedTitle: 'Recordatorios',
    groupedBody: (count) => `Tienes ${count} pagos y recordatorios próximos`,
  },
  [AppLanguage.EN]: {
    expense: {
      today: (title) => `${title} is due today and still pending`,
      tomorrow: (title) => `${title} is due tomorrow`,
      inDays: (title, days) => `${title} is due in ${days} days`,
    },
    income: {
      today: (title) => `${title}: arrives today`,
      tomorrow: (title) => `${title}: arrives tomorrow`,
      inDays: (title, days) => `${title}: arrives in ${days} days`,
    },
    standalone: {
      today: (title) => `${title}${SEPARATOR}today`,
      tomorrow: (title) => `${title}${SEPARATOR}tomorrow`,
      inDays: (title, days) => `${title}${SEPARATOR}in ${days} days`,
    },
    groupedTitle: 'Reminders',
    groupedBody: (count) => `You have ${count} upcoming payments and reminders`,
  },
};

const phrasesFor = (
  copy: LanguageCopy,
  sourceKind: ReminderKind,
): DayPhrases => {
  switch (sourceKind) {
    case ReminderKind.EXPENSE:
      return copy.expense;
    case ReminderKind.INCOME:
      return copy.income;
    case ReminderKind.STANDALONE:
      return copy.standalone;
  }
};

/**
 * El aviso del dia y un anticipo a 0 dias dicen lo mismo: vence hoy. Un gasto
 * en ese punto sigue pendiente (los meses saldados no llegan aqui).
 */
const buildTitle = (alert: DueAlert, copy: LanguageCopy): string => {
  const phrases = phrasesFor(copy, alert.sourceKind);
  if (alert.kind === ReminderDeliveryKind.DUE_DAY || alert.daysUntil <= TODAY) {
    return phrases.today(alert.title);
  }
  if (alert.daysUntil === TOMORROW) return phrases.tomorrow(alert.title);
  return phrases.inDays(alert.title, alert.daysUntil);
};

const formatAmount = (
  amount: string,
  language: AppLanguage,
  currency: Currency,
): string =>
  new Intl.NumberFormat(LOCALE_BY_LANGUAGE[language], {
    style: 'currency',
    currency,
  }).format(Number(amount));

const buildBody = (
  alert: DueAlert,
  language: AppLanguage,
  currency: Currency,
): string => {
  const parts = [
    alert.amount === null
      ? null
      : formatAmount(alert.amount, language, currency),
    alert.note,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(SEPARATOR) : FALLBACK_BODY;
};

const buildData = (alert: DueAlert): Record<string, unknown> => ({
  type: 'reminder',
  reminderUuid: alert.reminderUuid,
  occurrenceDate: alert.occurrenceDate,
  kind: alert.kind,
  sourceKind: alert.sourceKind,
  ...(alert.sourceUuid === null ? {} : { sourceUuid: alert.sourceUuid }),
});

/** Un push por usuario: el aviso suelto con su detalle, o varios agrupados. */
export const buildNotification = (
  alerts: DueAlert[],
  language: AppLanguage,
  currency: Currency,
): ReminderNotification => {
  // Un valor fuera del enum (dato viejo) no deja el push sin texto.
  const resolvedLanguage = language in COPY ? language : AppLanguage.ES;
  const copy = COPY[resolvedLanguage];
  if (alerts.length !== 1) {
    return {
      title: copy.groupedTitle,
      body: copy.groupedBody(alerts.length),
      data: { type: 'reminders' },
    };
  }
  const [alert] = alerts;
  return {
    title: buildTitle(alert, copy),
    body: buildBody(alert, resolvedLanguage, currency),
    data: buildData(alert),
  };
};
