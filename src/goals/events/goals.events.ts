/**
 * Nombres de los eventos del dominio Metas. El prefijo "goals." garantiza que
 * un listener de otro dominio no pueda capturarlos por accidente.
 */
export const GOALS_EVENTS = {
  GOAL_CREATED: 'goals.goal.created',
  GOAL_UPDATED: 'goals.goal.updated',
  GOAL_DELETED: 'goals.goal.deleted',
  GOAL_COMPLETED: 'goals.goal.completed',
  TRANSACTION_CREATED: 'goals.transaction.created',
  TRANSACTION_DELETED: 'goals.transaction.deleted',
} as const;
