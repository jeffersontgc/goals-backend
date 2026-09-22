import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import {
  ExpenseMonthStatus,
  HistoryFinanceAction,
  IncomeMonthStatus,
} from '@/common/enums';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { HistoryFinanceService } from './history-finance.service';

interface EntityRef {
  id: number;
  uuid: string;
  name: string;
  amount: string | number;
}

function mapExpenseStatus(next: ExpenseMonthStatus): HistoryFinanceAction {
  if (next === ExpenseMonthStatus.PAID)
    return HistoryFinanceAction.EXPENSE_MARKED_PAID;
  if (next === ExpenseMonthStatus.SKIPPED)
    return HistoryFinanceAction.EXPENSE_MARKED_SKIPPED;
  return HistoryFinanceAction.EXPENSE_UNMARKED;
}

function mapIncomeStatus(next: IncomeMonthStatus): HistoryFinanceAction {
  if (next === IncomeMonthStatus.RECEIVED)
    return HistoryFinanceAction.INCOME_MARKED_RECEIVED;
  if (next === IncomeMonthStatus.SKIPPED)
    return HistoryFinanceAction.INCOME_MARKED_SKIPPED;
  return HistoryFinanceAction.INCOME_UNMARKED;
}

@Injectable()
export class HistoryFinanceListener {
  private readonly logger = new Logger(HistoryFinanceListener.name);

  constructor(private readonly svc: HistoryFinanceService) {}

  @OnEvent(FINANCE_EVENTS.EXPENSE_CREATED)
  async onExpenseCreated(p: {
    userId: number;
    expense: EntityRef;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.EXPENSE_CREATED,
        entityId: p.expense.id,
        entityUuid: p.expense.uuid,
        entityName: p.expense.name,
        amount: String(p.expense.amount),
      });
    } catch (err) {
      this.logger.error('history expense.created failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.EXPENSE_UPDATED)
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
        entityUuid: p.after.uuid,
        entityName: p.after.name,
        amount: String(p.after.amount),
        metadata: { before: p.before, after: p.after },
      });
    } catch (err) {
      this.logger.error('history expense.updated failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.EXPENSE_DELETED)
  async onExpenseDeleted(p: {
    userId: number;
    expenseId: number;
    snapshot: EntityRef;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.EXPENSE_DELETED,
        entityId: p.expenseId,
        entityUuid: p.snapshot.uuid,
        entityName: p.snapshot.name,
        amount: String(p.snapshot.amount),
      });
    } catch (err) {
      this.logger.error('history expense.deleted failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.EXPENSE_STATUS_CHANGED)
  async onExpenseStatus(p: {
    userId: number;
    expenseId: number;
    expenseUuid: string;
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
        entityUuid: p.expenseUuid,
        entityName: p.name,
        amount: String(p.amount),
        monthKey: p.monthKey,
        metadata: { prev: p.prev, next: p.next },
      });
    } catch (err) {
      this.logger.error('history expense.status.changed failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.INCOME_CREATED)
  async onIncomeCreated(p: {
    userId: number;
    income: EntityRef;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.INCOME_CREATED,
        entityId: p.income.id,
        entityUuid: p.income.uuid,
        entityName: p.income.name,
        amount: String(p.income.amount),
      });
    } catch (err) {
      this.logger.error('history income.created failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.INCOME_UPDATED)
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
        entityUuid: p.after.uuid,
        entityName: p.after.name,
        amount: String(p.after.amount),
        metadata: { before: p.before, after: p.after },
      });
    } catch (err) {
      this.logger.error('history income.updated failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.INCOME_DELETED)
  async onIncomeDeleted(p: {
    userId: number;
    incomeId: number;
    snapshot: EntityRef;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.INCOME_DELETED,
        entityId: p.incomeId,
        entityUuid: p.snapshot.uuid,
        entityName: p.snapshot.name,
        amount: String(p.snapshot.amount),
      });
    } catch (err) {
      this.logger.error('history income.deleted failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.INCOME_STATUS_CHANGED)
  async onIncomeStatus(p: {
    userId: number;
    incomeId: number;
    incomeUuid: string;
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
        entityUuid: p.incomeUuid,
        entityName: p.name,
        amount: String(p.amount),
        monthKey: p.monthKey,
        metadata: { prev: p.prev, next: p.next },
      });
    } catch (err) {
      this.logger.error('history income.status.changed failed', err as Error);
    }
  }
}
