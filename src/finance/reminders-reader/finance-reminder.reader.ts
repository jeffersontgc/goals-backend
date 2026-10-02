import { Injectable } from '@nestjs/common';

import { ExpenseMonthRepository } from '@/finance/expense-month/expense-month.repository';
import { FixedExpense } from '@/finance/fixed-expense/entities/fixed-expense.entity';
import { FixedExpenseRepository } from '@/finance/fixed-expense/fixed-expense.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';
import { Income } from '@/finance/income/entities/income.entity';
import { IncomeRepository } from '@/finance/income/income.repository';

export type LinkedItemKind = 'expense' | 'income';

export interface LinkedItem {
  id: number;
  uuid: string;
  userId: number;
  name: string;
  /** numeric como string */
  amount: string;
  /** dueDay / receiveDay */
  day: number | null;
  /** YYYY-MM-DD */
  activeFrom: string;
  activeTo: string | null;
  isDeleted: boolean;
}

/** settled = pagado / recibido / omitido */
export type LinkedMonthStatus = 'pending' | 'settled';

const PENDING_STATUS = 'pending';

/** Par (item, mes) cuyo estado se consulta en lote. */
export interface MonthStatusQuery {
  itemId: number;
  monthKey: string;
}

export const monthStatusKey = (itemId: number, monthKey: string): string =>
  `${itemId}:${monthKey}`;

const toLinkedItem = (
  row: FixedExpense | Income,
  day: number | undefined,
): LinkedItem => ({
  id: row.id,
  uuid: row.uuid,
  userId: row.userId,
  name: row.name,
  amount: row.amount,
  day: day ?? null,
  activeFrom: row.activeFrom,
  activeTo: row.activeTo,
  isDeleted: Boolean(row.deletedAt),
});

const expenseToLinkedItem = (row: FixedExpense): LinkedItem =>
  toLinkedItem(row, row.dueDay);

const incomeToLinkedItem = (row: Income): LinkedItem =>
  toLinkedItem(row, row.receiveDay);

/**
 * Lectura que Finanzas expone al modulo de recordatorios. Solo lee: el
 * recordatorio guarda el id del gasto/ingreso y consulta aqui sus datos y el
 * estado del mes, sin tocar tablas de Finanzas.
 */
@Injectable()
export class FinanceReminderReader {
  constructor(
    private readonly expenses: FixedExpenseRepository,
    private readonly incomes: IncomeRepository,
    private readonly expenseMonths: ExpenseMonthRepository,
    private readonly incomeMonths: IncomeMonthRepository,
  ) {}

  /** Solo items vivos del usuario; otro usuario o inexistente da null. */
  async findByUuid(
    userId: number,
    kind: LinkedItemKind,
    uuid: string,
  ): Promise<LinkedItem | null> {
    if (kind === 'expense') {
      const expense = await this.expenses.findByUuid(uuid);
      return expense && expense.userId === userId
        ? expenseToLinkedItem(expense)
        : null;
    }
    const income = await this.incomes.findByUuid(uuid);
    return income && income.userId === userId
      ? incomeToLinkedItem(income)
      : null;
  }

  /** Incluye los dados de baja logica (`isDeleted`). */
  async findByIds(kind: LinkedItemKind, ids: number[]): Promise<LinkedItem[]> {
    if (ids.length === 0) return [];
    if (kind === 'expense') {
      const rows = await this.expenses.findByIdsWithDeleted(ids);
      return rows.map(expenseToLinkedItem);
    }
    const rows = await this.incomes.findByIdsWithDeleted(ids);
    return rows.map(incomeToLinkedItem);
  }

  /** Sin fila para el mes = 'pending'. */
  async monthStatus(
    kind: LinkedItemKind,
    itemId: number,
    monthKey: string,
  ): Promise<LinkedMonthStatus> {
    const row =
      kind === 'expense'
        ? await this.expenseMonths.findStatusRow(itemId, monthKey)
        : await this.incomeMonths.findStatusRow(itemId, monthKey);
    return !row || row.status === PENDING_STATUS ? 'pending' : 'settled';
  }

  /**
   * Estado de muchos (item, mes) con una consulta por tipo. La clave del mapa
   * es `monthStatusKey(itemId, monthKey)`; sin fila = 'pending'.
   */
  async monthStatuses(
    kind: LinkedItemKind,
    queries: MonthStatusQuery[],
  ): Promise<Map<string, LinkedMonthStatus>> {
    const result = new Map<string, LinkedMonthStatus>();
    if (queries.length === 0) return result;
    queries.forEach(({ itemId, monthKey }) =>
      result.set(monthStatusKey(itemId, monthKey), 'pending'),
    );
    const itemIds = [...new Set(queries.map((query) => query.itemId))];
    const monthKeys = [...new Set(queries.map((query) => query.monthKey))];
    const rows: { itemId: number; monthKey: string; status: string }[] =
      kind === 'expense'
        ? (await this.expenseMonths.findStatusRows(itemIds, monthKeys)).map(
            (row) => ({ ...row, itemId: row.expenseId }),
          )
        : (await this.incomeMonths.findStatusRows(itemIds, monthKeys)).map(
            (row) => ({ ...row, itemId: row.incomeId }),
          );
    rows.forEach((row) => {
      const key = monthStatusKey(row.itemId, row.monthKey);
      // Solo cuentan los pares pedidos: el producto cartesiano trae de mas.
      if (result.has(key) && row.status !== PENDING_STATUS) {
        result.set(key, 'settled');
      }
    });
    return result;
  }
}
