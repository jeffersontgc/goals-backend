import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";

import {
  ExpenseMonthStatus,
  HistoryFinanceAction,
  IncomeMonthStatus,
} from "@/common/enums";

import { HistoryFinanceService } from "./history-finance.service";

interface EntityRef {
  id: number;
  name: string;
  amount: string | number;
}

function mapExpenseStatus(next: ExpenseMonthStatus): HistoryFinanceAction {
  if (next === ExpenseMonthStatus.PAID) return HistoryFinanceAction.EXPENSE_MARKED_PAID;
  if (next === ExpenseMonthStatus.SKIPPED) return HistoryFinanceAction.EXPENSE_MARKED_SKIPPED;
  return HistoryFinanceAction.EXPENSE_UNMARKED;
}

function mapIncomeStatus(next: IncomeMonthStatus): HistoryFinanceAction {
  if (next === IncomeMonthStatus.RECEIVED) return HistoryFinanceAction.INCOME_MARKED_RECEIVED;
  if (next === IncomeMonthStatus.SKIPPED) return HistoryFinanceAction.INCOME_MARKED_SKIPPED;
  return HistoryFinanceAction.INCOME_UNMARKED;
}

@Injectable()
export class HistoryFinanceListener {
  private readonly logger = new Logger(HistoryFinanceListener.name);

  constructor(private readonly svc: HistoryFinanceService) {}

  @OnEvent("expense.created")
  async onExpenseCreated(p: { userId: number; expense: EntityRef }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.EXPENSE_CREATED,
        entityId: p.expense.id,
        entityName: p.expense.name,
        amount: String(p.expense.amount),
      });
    } catch (err) {
      this.logger.error("history expense.created failed", err as Error);
    }
  }

  @OnEvent("expense.updated")
  async onExpenseUpdated(p: {
    userId: number;
    expenseId: number;
    before: EntityRef & Record<string, unknown>;
    after: EntityRef & Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.EXPENSE_UPDATED,
        entityId: p.expenseId,
        entityName: p.after.name,
        amount: String(p.after.amount),
        metadata: { before: p.before, after: p.after },
      });
    } catch (err) {
      this.logger.error("history expense.updated failed", err as Error);
    }
  }

  @OnEvent("expense.deleted")
  async onExpenseDeleted(p: { userId: number; expenseId: number; snapshot: EntityRef }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.EXPENSE_DELETED,
        entityId: p.expenseId,
        entityName: p.snapshot.name,
        amount: String(p.snapshot.amount),
      });
    } catch (err) {
      this.logger.error("history expense.deleted failed", err as Error);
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
      await this.svc.insert({
        userId: p.userId,
        action: mapExpenseStatus(p.next),
        entityId: p.expenseId,
        entityName: p.name,
        amount: String(p.amount),
        monthKey: p.monthKey,
        metadata: { prev: p.prev, next: p.next },
      });
    } catch (err) {
      this.logger.error("history expense.status.changed failed", err as Error);
    }
  }

  @OnEvent("income.created")
  async onIncomeCreated(p: { userId: number; income: EntityRef }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.INCOME_CREATED,
        entityId: p.income.id,
        entityName: p.income.name,
        amount: String(p.income.amount),
      });
    } catch (err) {
      this.logger.error("history income.created failed", err as Error);
    }
  }

  @OnEvent("income.updated")
  async onIncomeUpdated(p: {
    userId: number;
    incomeId: number;
    before: EntityRef & Record<string, unknown>;
    after: EntityRef & Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.INCOME_UPDATED,
        entityId: p.incomeId,
        entityName: p.after.name,
        amount: String(p.after.amount),
        metadata: { before: p.before, after: p.after },
      });
    } catch (err) {
      this.logger.error("history income.updated failed", err as Error);
    }
  }

  @OnEvent("income.deleted")
  async onIncomeDeleted(p: { userId: number; incomeId: number; snapshot: EntityRef }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.INCOME_DELETED,
        entityId: p.incomeId,
        entityName: p.snapshot.name,
        amount: String(p.snapshot.amount),
      });
    } catch (err) {
      this.logger.error("history income.deleted failed", err as Error);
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
      await this.svc.insert({
        userId: p.userId,
        action: mapIncomeStatus(p.next),
        entityId: p.incomeId,
        entityName: p.name,
        amount: String(p.amount),
        monthKey: p.monthKey,
        metadata: { prev: p.prev, next: p.next },
      });
    } catch (err) {
      this.logger.error("history income.status.changed failed", err as Error);
    }
  }
}
