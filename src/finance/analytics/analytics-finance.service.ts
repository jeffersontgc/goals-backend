import { BadRequestException, Injectable } from '@nestjs/common';

import { isMonthKey, nextMonthKey } from '@/common/utils/month-window.util';
import { User } from '@/core/users/entities/user.entity';
import {
  ExpenseMonthRepository,
  MonthCategoryTotalRow,
} from '@/finance/expense-month/expense-month.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';

import {
  AnalyticsFinanceDelta,
  AnalyticsFinanceRepository,
} from './analytics-finance.repository';
import { AnalyticsFinance } from './entities/analytics-finance.entity';

@Injectable()
export class AnalyticsFinanceService {
  constructor(
    private readonly repo: AnalyticsFinanceRepository,
    private readonly expenseMonth: ExpenseMonthRepository,
    private readonly incomeMonth: IncomeMonthRepository,
  ) {}

  upsertDelta(
    userId: number,
    yearMonth: string,
    delta: AnalyticsFinanceDelta,
  ): Promise<void> {
    return this.repo.upsertDelta(userId, yearMonth, delta);
  }

  /**
   * Analiticas del mes. Los totales que dependen de un evento puntual (paid,
   * skipped, received) se leen de la fila almacenada; planned y el desglose por
   * categoria se recalculan en vivo, porque dependen de una ventana de fechas y
   * no de un evento: un gasto recurrente "aparece" en meses futuros sin que
   * nadie emita nada.
   */
  async forMonth(user: User, yearMonth: string): Promise<AnalyticsFinance> {
    if (!isMonthKey(yearMonth)) {
      throw new BadRequestException('yearMonth debe tener formato YYYY-MM');
    }

    const [stored, expenseRows, incomeRows] = await Promise.all([
      this.repo.findOne(user.id, yearMonth),
      this.expenseMonth.findMonthTotals(user.id, yearMonth),
      this.incomeMonth.findMonthTotals(user.id, yearMonth),
    ]);

    const expenses = foldTotals(expenseRows, 'skipped');
    const incomes = foldTotals(incomeRows, 'skipped');

    const expensesPaid = sumWhere(expenseRows, 'paid');
    const incomesReceived = sumWhere(incomeRows, 'received');

    return {
      ...(stored ?? emptyRow(user.id, yearMonth)),
      totalExpensesPlanned: money(expenses.planned),
      totalExpensesPaid: money(expensesPaid),
      totalExpensesSkipped: money(expenses.excluded),
      totalIncomesPlanned: money(incomes.planned),
      totalIncomesReceived: money(incomesReceived),
      totalIncomesSkipped: money(incomes.excluded),
      netCashFlow: money(incomesReceived - expensesPaid),
      expensesByCategory: expenses.byCategory,
      incomesByCategory: incomes.byCategory,
    } as AnalyticsFinance;
  }

  /** Analiticas de cada mes del rango, ambos extremos incluidos. */
  async forRange(
    user: User,
    from: string,
    to: string,
  ): Promise<AnalyticsFinance[]> {
    if (!isMonthKey(from) || !isMonthKey(to)) {
      throw new BadRequestException('from y to deben tener formato YYYY-MM');
    }
    if (from > to) {
      throw new BadRequestException('from no puede ser posterior a to');
    }

    const months: string[] = [];
    let cursor = from;
    while (cursor <= to) {
      months.push(cursor);
      cursor = nextMonthKey(cursor);
    }

    return Promise.all(months.map((month) => this.forMonth(user, month)));
  }
}

const money = (value: number): string => value.toFixed(2);

const sumWhere = (rows: MonthCategoryTotalRow[], status: string): number =>
  rows
    .filter((row) => row.status === status)
    .reduce((acc, row) => acc + Number(row.total), 0);

/**
 * Suma los totales dejando fuera un estado (el omitido) y devuelve tambien el
 * desglose por categoria de lo que si cuenta.
 */
const foldTotals = (
  rows: MonthCategoryTotalRow[],
  excludedStatus: string,
): {
  planned: number;
  excluded: number;
  byCategory: Record<string, number>;
} => {
  let planned = 0;
  let excluded = 0;
  const byCategory: Record<string, number> = {};

  for (const row of rows) {
    const total = Number(row.total);
    if (row.status === excludedStatus) {
      excluded += total;
      continue;
    }
    planned += total;
    byCategory[row.category] = (byCategory[row.category] ?? 0) + total;
  }

  return { planned, excluded, byCategory };
};

const emptyRow = (
  userId: number,
  yearMonth: string,
): Partial<AnalyticsFinance> => ({
  userId,
  yearMonth,
  updatedAt: new Date(),
});
