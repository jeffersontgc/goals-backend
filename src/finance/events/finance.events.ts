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
} as const;
