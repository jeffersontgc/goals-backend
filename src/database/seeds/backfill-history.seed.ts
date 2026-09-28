import 'reflect-metadata';

import dataSource from '../../../ormconfig';

async function main(): Promise<void> {
  await dataSource.initialize();

  await dataSource.query(`
    INSERT INTO history_goals (uuid, "userId", "occurredAt", action, "goalId", "goalName", "goalUuid", "transactionId", "transactionUuid", amount)
    SELECT gen_random_uuid(), t."userId", t."createdAt",
      -- deposit / withdrawal / prior_savings: el tipo coincide con la accion.
      t.type,
      t."goalId", g.name, g.uuid, t.id, t.uuid, t.amount
    FROM transactions t
    JOIN goals g ON g.id = t."goalId"
    WHERE NOT EXISTS (
      SELECT 1 FROM history_goals h WHERE h."transactionId" = t.id
    );
  `);

  await dataSource.query(`
    INSERT INTO history_goals (uuid, "userId", "occurredAt", action, "goalId", "goalName", "goalUuid")
    SELECT gen_random_uuid(), g."userId", g."createdAt", 'goal_created', g.id, g.name, g.uuid
    FROM goals g
    WHERE NOT EXISTS (
      SELECT 1 FROM history_goals h WHERE h."goalId" = g.id AND h.action = 'goal_created'
    );
  `);

  await dataSource.query(`
    INSERT INTO history_finance (uuid, "userId", "occurredAt", action, "entityId", "entityName", "entityUuid", amount)
    SELECT gen_random_uuid(), e."userId", e."createdAt", 'expense_created', e.id, e.name, e.uuid, e.amount
    FROM fixed_expenses e
    WHERE NOT EXISTS (
      SELECT 1 FROM history_finance h WHERE h."entityId" = e.id AND h.action = 'expense_created'
    );
  `);

  await dataSource.query(`
    INSERT INTO history_finance (uuid, "userId", "occurredAt", action, "entityId", "entityName", "entityUuid", amount)
    SELECT gen_random_uuid(), i."userId", i."createdAt", 'income_created', i.id, i.name, i.uuid, i.amount
    FROM incomes i
    WHERE NOT EXISTS (
      SELECT 1 FROM history_finance h WHERE h."entityId" = i.id AND h.action = 'income_created'
    );
  `);

  await dataSource.query(`
    INSERT INTO history_finance (uuid, "userId", "occurredAt", action, "entityId", "entityName", "entityUuid", amount, "monthKey")
    SELECT gen_random_uuid(), m."userId", COALESCE(m."paidAt", m."updatedAt"),
      CASE m.status WHEN 'paid' THEN 'expense_marked_paid'
                    WHEN 'skipped' THEN 'expense_marked_skipped'
                    ELSE 'expense_unmarked' END,
      m."expenseId", e.name, e.uuid, e.amount, m."monthKey"
    FROM month_expense_status m
    JOIN fixed_expenses e ON e.id = m."expenseId"
    WHERE m.status <> 'pending'
      AND NOT EXISTS (
        SELECT 1 FROM history_finance h
        WHERE h."entityId" = m."expenseId" AND h."monthKey" = m."monthKey"
          AND h.action IN ('expense_marked_paid','expense_marked_skipped','expense_unmarked')
      );
  `);

  await dataSource.query(`
    INSERT INTO history_finance (uuid, "userId", "occurredAt", action, "entityId", "entityName", "entityUuid", amount, "monthKey")
    SELECT gen_random_uuid(), m."userId", COALESCE(m."receivedAt", m."updatedAt"),
      CASE m.status WHEN 'received' THEN 'income_marked_received'
                    WHEN 'skipped' THEN 'income_marked_skipped'
                    ELSE 'income_unmarked' END,
      m."incomeId", i.name, i.uuid, i.amount, m."monthKey"
    FROM month_income_status m
    JOIN incomes i ON i.id = m."incomeId"
    WHERE m.status <> 'pending'
      AND NOT EXISTS (
        SELECT 1 FROM history_finance h
        WHERE h."entityId" = m."incomeId" AND h."monthKey" = m."monthKey"
          AND h.action IN ('income_marked_received','income_marked_skipped','income_unmarked')
      );
  `);

  await dataSource.destroy();
  // eslint-disable-next-line no-console
  console.log('history backfill complete');
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
