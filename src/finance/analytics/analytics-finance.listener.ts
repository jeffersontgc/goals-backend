import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import {
  ExpenseMonthStatus,
  IncomeMonthStatus,
  OneOffMovementType,
} from '@/common/enums';
import { fromCents, toCents } from '@/common/utils/money.util';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { AnalyticsFinanceService } from './analytics-finance.service';

interface OneOffRef {
  type: OneOffMovementType;
  amount: string;
  date: string;
}

/**
 * Efecto de un puntual en el netCashFlow guardado del mes de su fecha;
 * `direction` -1 lo revierte. Un ingreso suma, un gasto resta.
 */
const oneOffCashFlowCents = (movement: OneOffRef, direction: 1 | -1): number =>
  toCents(movement.amount) *
  direction *
  (movement.type === OneOffMovementType.INCOME ? 1 : -1);

const monthOfDate = (date: string): string => date.slice(0, 7);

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

  @OnEvent(FINANCE_EVENTS.ONE_OFF_CREATED)
  async onOneOffCreated(p: {
    userId: number;
    movement: OneOffRef;
  }): Promise<void> {
    try {
      await this.applyOneOff(p.userId, p.movement, 1);
    } catch (err) {
      this.logger.error('analytics one_off.created failed', err as Error);
    }
  }

  /** Revierte el antes en su mes y aplica el despues en el suyo (la fecha puede cambiar de mes). */
  @OnEvent(FINANCE_EVENTS.ONE_OFF_UPDATED)
  async onOneOffUpdated(p: {
    userId: number;
    before: OneOffRef;
    after: OneOffRef;
  }): Promise<void> {
    try {
      await this.applyOneOff(p.userId, p.before, -1);
      await this.applyOneOff(p.userId, p.after, 1);
    } catch (err) {
      this.logger.error('analytics one_off.updated failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.ONE_OFF_DELETED)
  async onOneOffDeleted(p: {
    userId: number;
    snapshot: OneOffRef;
  }): Promise<void> {
    try {
      await this.applyOneOff(p.userId, p.snapshot, -1);
    } catch (err) {
      this.logger.error('analytics one_off.deleted failed', err as Error);
    }
  }

  private applyOneOff(
    userId: number,
    movement: OneOffRef,
    direction: 1 | -1,
  ): Promise<void> {
    return this.svc.upsertDelta(userId, monthOfDate(movement.date), {
      netCashFlow: fromCents(oneOffCashFlowCents(movement, direction)),
    });
  }
}
