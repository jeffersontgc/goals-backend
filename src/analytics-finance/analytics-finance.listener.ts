import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";

import {
  ExpenseCategory,
  ExpenseMonthStatus,
  IncomeCategory,
  IncomeMonthStatus,
} from "@/common/enums";

import { AnalyticsFinanceService } from "./analytics-finance.service";

function ymNow(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

interface ExpensePayload {
  id: number;
  name: string;
  amount: string | number;
  category: ExpenseCategory;
}

interface IncomePayload {
  id: number;
  name: string;
  amount: string | number;
  category: IncomeCategory;
}

@Injectable()
export class AnalyticsFinanceListener {
  private readonly logger = new Logger(AnalyticsFinanceListener.name);

  constructor(private readonly svc: AnalyticsFinanceService) {}

  @OnEvent("expense.created")
  async onExpenseCreated(p: { userId: number; expense: ExpensePayload }): Promise<void> {
    try {
      const amount = Number(p.expense.amount);
      const ym = ymNow();
      await this.svc.upsertDelta(p.userId, ym, { totalExpensesPlanned: amount });
      await this.svc.addCategoryDelta(p.userId, ym, "expensesByCategory", p.expense.category, amount);
    } catch (err) {
      this.logger.error("analytics expense.created failed", err as Error);
    }
  }

  @OnEvent("expense.deleted")
  async onExpenseDeleted(p: {
    userId: number;
    expenseId: number;
    snapshot: ExpensePayload;
  }): Promise<void> {
    try {
      const amount = Number(p.snapshot.amount);
      const ym = ymNow();
      await this.svc.upsertDelta(p.userId, ym, { totalExpensesPlanned: -amount });
      await this.svc.addCategoryDelta(p.userId, ym, "expensesByCategory", p.snapshot.category, -amount);
    } catch (err) {
      this.logger.error("analytics expense.deleted failed", err as Error);
    }
  }

  @OnEvent("expense.status.changed")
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
      this.logger.error("analytics expense.status.changed failed", err as Error);
    }
  }

  @OnEvent("income.created")
  async onIncomeCreated(p: { userId: number; income: IncomePayload }): Promise<void> {
    try {
      const amount = Number(p.income.amount);
      const ym = ymNow();
      await this.svc.upsertDelta(p.userId, ym, { totalIncomesPlanned: amount });
      await this.svc.addCategoryDelta(p.userId, ym, "incomesByCategory", p.income.category, amount);
    } catch (err) {
      this.logger.error("analytics income.created failed", err as Error);
    }
  }

  @OnEvent("income.deleted")
  async onIncomeDeleted(p: {
    userId: number;
    incomeId: number;
    snapshot: IncomePayload;
  }): Promise<void> {
    try {
      const amount = Number(p.snapshot.amount);
      const ym = ymNow();
      await this.svc.upsertDelta(p.userId, ym, { totalIncomesPlanned: -amount });
      await this.svc.addCategoryDelta(p.userId, ym, "incomesByCategory", p.snapshot.category, -amount);
    } catch (err) {
      this.logger.error("analytics income.deleted failed", err as Error);
    }
  }

  @OnEvent("income.status.changed")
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
      this.logger.error("analytics income.status.changed failed", err as Error);
    }
  }
}
