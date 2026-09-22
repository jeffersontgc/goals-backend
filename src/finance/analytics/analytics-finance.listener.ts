import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { ExpenseMonthStatus, IncomeMonthStatus } from '@/common/enums';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { AnalyticsFinanceService } from './analytics-finance.service';

@Injectable()
export class AnalyticsFinanceListener {
  private readonly logger = new Logger(AnalyticsFinanceListener.name);

  constructor(private readonly svc: AnalyticsFinanceService) {}

  @OnEvent(FINANCE_EVENTS.EXPENSE_STATUS_CHANGED)
  async onExpenseStatus(p: {
    userId: number;
    expenseId: number;
    monthKey: string;
    prev: ExpenseMonthStatus;
    next: ExpenseMonthStatus;
    name: string;
    amount: number;
  }): Promise<void> {
    try {
      const amount = Math.abs(Number(p.amount));
      const ym = p.monthKey;
      const delta: {
        totalExpensesPaid?: number;
        totalExpensesSkipped?: number;
        netCashFlow?: number;
      } = {};

      if (p.prev === ExpenseMonthStatus.PAID) {
        delta.totalExpensesPaid = (delta.totalExpensesPaid ?? 0) - amount;
        delta.netCashFlow = (delta.netCashFlow ?? 0) + amount;
      } else if (p.prev === ExpenseMonthStatus.SKIPPED) {
        delta.totalExpensesSkipped = (delta.totalExpensesSkipped ?? 0) - amount;
      }

      if (p.next === ExpenseMonthStatus.PAID) {
        delta.totalExpensesPaid = (delta.totalExpensesPaid ?? 0) + amount;
        delta.netCashFlow = (delta.netCashFlow ?? 0) - amount;
      } else if (p.next === ExpenseMonthStatus.SKIPPED) {
        delta.totalExpensesSkipped = (delta.totalExpensesSkipped ?? 0) + amount;
      }

      if (Object.keys(delta).length > 0) {
        await this.svc.upsertDelta(p.userId, ym, delta);
      }
    } catch (err) {
      this.logger.error(
        'analytics expense.status.changed failed',
        err as Error,
      );
    }
  }

  @OnEvent(FINANCE_EVENTS.INCOME_STATUS_CHANGED)
  async onIncomeStatus(p: {
    userId: number;
    incomeId: number;
    monthKey: string;
    prev: IncomeMonthStatus;
    next: IncomeMonthStatus;
    name: string;
    amount: number;
  }): Promise<void> {
    try {
      const amount = Math.abs(Number(p.amount));
      const ym = p.monthKey;
      const delta: { totalIncomesReceived?: number; netCashFlow?: number } = {};

      if (p.prev === IncomeMonthStatus.RECEIVED) {
        delta.totalIncomesReceived = (delta.totalIncomesReceived ?? 0) - amount;
        delta.netCashFlow = (delta.netCashFlow ?? 0) - amount;
      }
      if (p.next === IncomeMonthStatus.RECEIVED) {
        delta.totalIncomesReceived = (delta.totalIncomesReceived ?? 0) + amount;
        delta.netCashFlow = (delta.netCashFlow ?? 0) + amount;
      }

      if (Object.keys(delta).length > 0) {
        await this.svc.upsertDelta(p.userId, ym, delta);
      }
    } catch (err) {
      this.logger.error('analytics income.status.changed failed', err as Error);
    }
  }
}
