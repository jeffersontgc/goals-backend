import { registerEnumType } from '@nestjs/graphql';

/** Origen del recordatorio: independiente o ligado a un gasto/ingreso fijo. */
export enum ReminderKind {
  STANDALONE = 'standalone',
  EXPENSE = 'expense',
  INCOME = 'income',
}
registerEnumType(ReminderKind, { name: 'ReminderKind' });

/** Repeticion de un recordatorio independiente. */
export enum ReminderRepeat {
  ONCE = 'once',
  WEEKLY = 'weekly',
  MONTHLY = 'monthly',
  YEARLY = 'yearly',
}
registerEnumType(ReminderRepeat, { name: 'ReminderRepeat' });

/** Tipo de aviso enviado: con anticipacion o el dia del vencimiento. */
export enum ReminderDeliveryKind {
  ADVANCE = 'advance',
  DUE_DAY = 'due_day',
}

/** Fuente de un recordatorio ligado: gasto fijo o ingreso. */
export enum LinkedReminderSource {
  EXPENSE = 'expense',
  INCOME = 'income',
}
registerEnumType(LinkedReminderSource, { name: 'LinkedReminderSource' });
