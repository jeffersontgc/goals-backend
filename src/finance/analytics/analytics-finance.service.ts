import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { MovementSource, OneOffMovementType } from '@/common/enums';
import { centsToNumeric, fromCents, toCents } from '@/common/utils/money.util';
import { isMonthKey, nextMonthKey } from '@/common/utils/month-window.util';
import { User } from '@/core/users/entities/user.entity';
import {
  ExpenseMonthRepository,
  MonthCategoryTotalRow,
} from '@/finance/expense-month/expense-month.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';
import {
  OneOffMonthTotalRow,
  OneOffMovementRepository,
} from '@/finance/one-off/one-off-movement.repository';

import {
  AnalyticsFinanceDelta,
  AnalyticsFinanceRepository,
} from './analytics-finance.repository';
import { AnalyticsFinance } from './entities/analytics-finance.entity';
import { categoryKey } from './entities/category-amount.type';

@Injectable()
export class AnalyticsFinanceService {
  constructor(
    private readonly repo: AnalyticsFinanceRepository,
    private readonly expenseMonth: ExpenseMonthRepository,
    private readonly incomeMonth: IncomeMonthRepository,
    private readonly oneOffMovements: OneOffMovementRepository,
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
   *
   * Los puntuales del mes (por fecha) van en oneOffIncomes/oneOffExpenses, entran
   * a netCashFlow y se mezclan en el desglose por categoria marcados como
   * `one_off`. Nunca se suman a lo recurrente: son otra fuente.
   */
  async forMonth(user: User, yearMonth: string): Promise<AnalyticsFinance> {
    if (!isMonthKey(yearMonth)) {
      throw new BadRequestException('yearMonth debe tener formato YYYY-MM');
    }

    const [stored, expenseRows, incomeRows, oneOffRows] = await Promise.all([
      this.repo.findOne(user.id, yearMonth),
      this.expenseMonth.findMonthTotals(user.id, yearMonth),
      this.incomeMonth.findMonthTotals(user.id, yearMonth),
      this.oneOffMovements.findMonthTotals(user.id, yearMonth),
    ]);

    const expenses = foldTotals(expenseRows, 'skipped');
    const incomes = foldTotals(incomeRows, 'skipped');

    const expensesPaid = sumWhere(expenseRows, 'paid');
    const incomesReceived = sumWhere(incomeRows, 'received');

    const oneOffExpenses = foldOneOff(oneOffRows, OneOffMovementType.EXPENSE);
    const oneOffIncomes = foldOneOff(oneOffRows, OneOffMovementType.INCOME);
    const netCashFlowCents =
      toCents(incomesReceived) +
      oneOffIncomes.totalCents -
      toCents(expensesPaid) -
      oneOffExpenses.totalCents;

    return {
      ...(stored ?? emptyRow(user.id, yearMonth)),
      totalExpensesPlanned: money(expenses.planned),
      totalExpensesPaid: money(expensesPaid),
      totalExpensesSkipped: money(expenses.excluded),
      totalIncomesPlanned: money(incomes.planned),
      totalIncomesReceived: money(incomesReceived),
      totalIncomesSkipped: money(incomes.excluded),
      oneOffIncomes: centsToNumeric(oneOffIncomes.totalCents),
      oneOffExpenses: centsToNumeric(oneOffExpenses.totalCents),
      netCashFlow: centsToNumeric(netCashFlowCents),
      expensesByCategory: {
        ...expenses.byCategory,
        ...oneOffExpenses.byCategory,
      },
      incomesByCategory: { ...incomes.byCategory, ...oneOffIncomes.byCategory },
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

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.repo.deleteAllByUser(userId, manager);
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

/**
 * Total en centavos y desglose de los puntuales de un tipo. Las claves llevan el
 * prefijo `one_off:`, asi que nunca pisan la categoria recurrente del mismo
 * nombre al mezclarse.
 */
const foldOneOff = (
  rows: OneOffMonthTotalRow[],
  type: OneOffMovementType,
): { totalCents: number; byCategory: Record<string, number> } => {
  let totalCents = 0;
  const byCategory: Record<string, number> = {};
  for (const row of rows.filter((candidate) => candidate.type === type)) {
    const cents = toCents(row.total);
    totalCents += cents;
    byCategory[categoryKey(MovementSource.ONE_OFF, row.category)] =
      fromCents(cents);
  }
  return { totalCents, byCategory };
};

const emptyRow = (
  userId: number,
  yearMonth: string,
): Partial<AnalyticsFinance> => ({
  userId,
  yearMonth,
  updatedAt: new Date(),
});
