import { registerEnumType } from '@nestjs/graphql';

export enum Currency {
  USD = 'USD',
  EUR = 'EUR',
  GTQ = 'GTQ',
  MXN = 'MXN',
  NIO = 'NIO',
  CRC = 'CRC',
  PAB = 'PAB',
  HNL = 'HNL',
  BRL = 'BRL',
  VEF = 'VEF',
  DOP = 'DOP',
  ARS = 'ARS',
  PYG = 'PYG',
  CLP = 'CLP',
}
registerEnumType(Currency, { name: 'Currency' });

export enum ThemeMode {
  LIGHT = 'light',
  DARK = 'dark',
}
registerEnumType(ThemeMode, { name: 'ThemeMode' });

export enum AppMode {
  GOALS = 'goals',
  FINANCE = 'finance',
}
registerEnumType(AppMode, { name: 'AppMode' });

export enum AppLanguage {
  ES = 'es',
  EN = 'en',
}
registerEnumType(AppLanguage, { name: 'AppLanguage' });

export enum GoalStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
}
registerEnumType(GoalStatus, { name: 'GoalStatus' });

export enum GoalCategory {
  TECH = 'tech',
  TRAVEL = 'travel',
  HOME = 'home',
  VEHICLE = 'vehicle',
  EDUCATION = 'education',
  EMERGENCY = 'emergency',
  GIFT = 'gift',
  HEALTH = 'health',
  ENTERTAINMENT = 'entertainment',
  OTHER = 'other',
}
registerEnumType(GoalCategory, { name: 'GoalCategory' });

export enum TransactionType {
  DEPOSIT = 'deposit',
  WITHDRAWAL = 'withdrawal',
  /**
   * Lo que el usuario ya tenia guardado para la meta antes de usar la app. Entra
   * a la meta SIN pasar por el balance. Uno vigente por meta (indice unico
   * parcial). Solo al crear la meta o con addPriorSavings, nunca como abono.
   */
  PRIOR_SAVINGS = 'prior_savings',
}
registerEnumType(TransactionType, { name: 'TransactionType' });

export enum ExpenseCategory {
  HOUSING = 'housing',
  UTILITIES = 'utilities',
  TRANSPORT = 'transport',
  SUBSCRIPTIONS = 'subscriptions',
  FOOD = 'food',
  HEALTH = 'health',
  EDUCATION = 'education',
  ENTERTAINMENT = 'entertainment',
  DEBTS = 'debts',
  OTHER = 'other',
}
registerEnumType(ExpenseCategory, { name: 'ExpenseCategory' });

export enum IncomeCategory {
  SALARY = 'salary',
  FREELANCE = 'freelance',
  BUSINESS = 'business',
  INVESTMENTS = 'investments',
  RENTAL = 'rental',
  GIFTS = 'gifts',
  OTHER = 'other',
}
registerEnumType(IncomeCategory, { name: 'IncomeCategory' });

export enum ExpenseMonthStatus {
  PENDING = 'pending',
  PAID = 'paid',
  SKIPPED = 'skipped',
}
registerEnumType(ExpenseMonthStatus, { name: 'ExpenseMonthStatus' });

export enum IncomeMonthStatus {
  PENDING = 'pending',
  RECEIVED = 'received',
  SKIPPED = 'skipped',
}
registerEnumType(IncomeMonthStatus, { name: 'IncomeMonthStatus' });

export enum HistoryGoalsAction {
  GOAL_CREATED = 'goal_created',
  GOAL_UPDATED = 'goal_updated',
  GOAL_DELETED = 'goal_deleted',
  GOAL_COMPLETED = 'goal_completed',
  DEPOSIT = 'deposit',
  WITHDRAWAL = 'withdrawal',
  PRIOR_SAVINGS = 'prior_savings',
}
registerEnumType(HistoryGoalsAction, { name: 'HistoryGoalsAction' });

export enum HistoryFinanceAction {
  EXPENSE_CREATED = 'expense_created',
  EXPENSE_UPDATED = 'expense_updated',
  EXPENSE_DELETED = 'expense_deleted',
  EXPENSE_MARKED_PAID = 'expense_marked_paid',
  EXPENSE_MARKED_SKIPPED = 'expense_marked_skipped',
  EXPENSE_UNMARKED = 'expense_unmarked',
  // Dar de baja no es editar: el usuario lo distingue en el formulario y el
  // historial tiene que distinguirlo tambien. La columna es text, sin migracion.
  EXPENSE_ENDED = 'expense_ended',
  EXPENSE_REACTIVATED = 'expense_reactivated',
  INCOME_CREATED = 'income_created',
  INCOME_UPDATED = 'income_updated',
  INCOME_DELETED = 'income_deleted',
  INCOME_MARKED_RECEIVED = 'income_marked_received',
  INCOME_MARKED_SKIPPED = 'income_marked_skipped',
  INCOME_UNMARKED = 'income_unmarked',
  INCOME_ENDED = 'income_ended',
  INCOME_REACTIVATED = 'income_reactivated',
  OPENING_BALANCE_SET = 'opening_balance_set',
  ONE_OFF_INCOME_CREATED = 'one_off_income_created',
  ONE_OFF_INCOME_UPDATED = 'one_off_income_updated',
  ONE_OFF_INCOME_DELETED = 'one_off_income_deleted',
  ONE_OFF_EXPENSE_CREATED = 'one_off_expense_created',
  ONE_OFF_EXPENSE_UPDATED = 'one_off_expense_updated',
  ONE_OFF_EXPENSE_DELETED = 'one_off_expense_deleted',
}
registerEnumType(HistoryFinanceAction, { name: 'HistoryFinanceAction' });

/** Ingreso o gasto puntual (una sola vez, con fecha exacta). */
export enum OneOffMovementType {
  INCOME = 'income',
  EXPENSE = 'expense',
}
registerEnumType(OneOffMovementType, { name: 'OneOffMovementType' });

/** Origen de un importe en el desglose por categoria de las analiticas. */
export enum MovementSource {
  RECURRING = 'recurring',
  ONE_OFF = 'one_off',
}
registerEnumType(MovementSource, { name: 'MovementSource' });

export enum PushPlatform {
  ANDROID = 'android',
  IOS = 'ios',
}
registerEnumType(PushPlatform, { name: 'PushPlatform' });
