/**
 * Nombres de los eventos del dominio Finanzas. El prefijo "finance." garantiza
 * que un listener de otro dominio no pueda capturarlos por accidente.
 */
export const FINANCE_EVENTS = {
  EXPENSE_CREATED: 'finance.expense.created',
  EXPENSE_UPDATED: 'finance.expense.updated',
  EXPENSE_DELETED: 'finance.expense.deleted',
  EXPENSE_STATUS_CHANGED: 'finance.expense.status.changed',
  INCOME_CREATED: 'finance.income.created',
  INCOME_UPDATED: 'finance.income.updated',
  INCOME_DELETED: 'finance.income.deleted',
  INCOME_STATUS_CHANGED: 'finance.income.status.changed',
  OPENING_BALANCE_SET: 'finance.opening_balance.set',
  ONE_OFF_CREATED: 'finance.one_off.created',
  ONE_OFF_UPDATED: 'finance.one_off.updated',
  ONE_OFF_DELETED: 'finance.one_off.deleted',
} as const;
