import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import {
  ExpenseMonthStatus,
  HistoryFinanceAction,
  IncomeMonthStatus,
  OneOffMovementType,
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


interface OneOffRef {
  id: number;
  uuid: string;
  name: string;
  amount: string;
  type: OneOffMovementType;
  date: string;
  category: string;
}

type OneOffChange = 'created' | 'updated' | 'deleted';

const ONE_OFF_ACTIONS: Record<
  OneOffMovementType,
  Record<OneOffChange, HistoryFinanceAction>
> = {
  [OneOffMovementType.INCOME]: {
    created: HistoryFinanceAction.ONE_OFF_INCOME_CREATED,
    updated: HistoryFinanceAction.ONE_OFF_INCOME_UPDATED,
    deleted: HistoryFinanceAction.ONE_OFF_INCOME_DELETED,
  },
  [OneOffMovementType.EXPENSE]: {
    created: HistoryFinanceAction.ONE_OFF_EXPENSE_CREATED,
    updated: HistoryFinanceAction.ONE_OFF_EXPENSE_UPDATED,
    deleted: HistoryFinanceAction.ONE_OFF_EXPENSE_DELETED,
  },
};

type Lifecycle = 'ended' | 'reactivated';

/**
 * Una baja o una reactivacion llegan por el mismo evento que una edicion, con
 * `lifecycle` marcando la diferencia. Se traduce aqui y solo aqui: es el unico
 * consumidor al que le importa.
 *
 * Una baja lleva mes: el ultimo en que aplica. Sin el, la entrada diria que
 * diste de baja algo pero no desde cuando, que es lo unico que importa.
 */
const resolveLifecycle = (
  lifecycle: Lifecycle | undefined,
  after: Record<string, unknown>,
  actions: {
    updated: HistoryFinanceAction;
    ended: HistoryFinanceAction;
    reactivated: HistoryFinanceAction;
  },
): { action: HistoryFinanceAction; monthKey: string | null } => {
  if (lifecycle === 'ended') {
    const activeTo = typeof after.activeTo === 'string' ? after.activeTo : null;
    return { action: actions.ended, monthKey: activeTo ? activeTo.slice(0, 7) : null };
  }
  if (lifecycle === 'reactivated') {
    return { action: actions.reactivated, monthKey: null };
  }
  return { action: actions.updated, monthKey: null };
};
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
    lifecycle?: Lifecycle;
  }): Promise<void> {
    try {
      const { action, monthKey } = resolveLifecycle(p.lifecycle, p.after, {
        updated: HistoryFinanceAction.EXPENSE_UPDATED,
        ended: HistoryFinanceAction.EXPENSE_ENDED,
        reactivated: HistoryFinanceAction.EXPENSE_REACTIVATED,
      });
      await this.svc.insert({
        userId: p.userId,
        action,
        monthKey,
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
    lifecycle?: Lifecycle;
  }): Promise<void> {
    try {
      const { action, monthKey } = resolveLifecycle(p.lifecycle, p.after, {
        updated: HistoryFinanceAction.INCOME_UPDATED,
        ended: HistoryFinanceAction.INCOME_ENDED,
        reactivated: HistoryFinanceAction.INCOME_REACTIVATED,
      });
      await this.svc.insert({
        userId: p.userId,
        action,
        monthKey,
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

  @OnEvent(FINANCE_EVENTS.OPENING_BALANCE_SET)
  async onOpeningBalanceSet(p: {
    userId: number;
    before: number | null;
    after: number;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryFinanceAction.OPENING_BALANCE_SET,
        amount: String(p.after),
        metadata: { before: p.before, after: p.after },
      });
    } catch (err) {
      this.logger.error('history opening_balance.set failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.ONE_OFF_CREATED)
  async onOneOffCreated(p: {
    userId: number;
    movement: OneOffRef;
  }): Promise<void> {
    try {
      await this.insertOneOff(p.userId, 'created', p.movement, {
        date: p.movement.date,
        category: p.movement.category,
      });
    } catch (err) {
      this.logger.error('history one_off.created failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.ONE_OFF_UPDATED)
  async onOneOffUpdated(p: {
    userId: number;
    before: OneOffRef;
    after: OneOffRef;
  }): Promise<void> {
    try {
      await this.insertOneOff(p.userId, 'updated', p.after, {
        before: p.before,
        after: p.after,
      });
    } catch (err) {
      this.logger.error('history one_off.updated failed', err as Error);
    }
  }

  @OnEvent(FINANCE_EVENTS.ONE_OFF_DELETED)
  async onOneOffDeleted(p: {
    userId: number;
    snapshot: OneOffRef;
  }): Promise<void> {
    try {
      await this.insertOneOff(p.userId, 'deleted', p.snapshot, {
        date: p.snapshot.date,
        category: p.snapshot.category,
      });
    } catch (err) {
      this.logger.error('history one_off.deleted failed', err as Error);
    }
  }

  /** El mes de la entrada es el de la fecha del puntual, no el de la edicion. */
  private async insertOneOff(
    userId: number,
    change: OneOffChange,
    movement: OneOffRef,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await this.svc.insert({
      userId,
      action: ONE_OFF_ACTIONS[movement.type][change],
      entityId: movement.id,
      entityUuid: movement.uuid,
      entityName: movement.name,
      amount: String(movement.amount),
      monthKey: movement.date.slice(0, 7),
      metadata,
    });
  }
}
