import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { TransactionType } from '@/common/enums';
import { GOALS_EVENTS } from '@/goals/events/goals.events';

import { AnalyticsGoalsDelta } from './analytics-goals.repository';
import { AnalyticsGoalsService } from './analytics-goals.service';

interface TransactionRef {
  amount: string;
  type: TransactionType;
  createdAt: Date;
}

/**
 * Delta de una transaccion; `direction` -1 lo revierte (borrado). null para el
 * ahorro previo: no es ahorro de ese mes, ya estaba guardado antes.
 */
const transactionDelta = (
  transaction: TransactionRef,
  direction: 1 | -1,
): AnalyticsGoalsDelta | null => {
  const absolute = Math.abs(Number(transaction.amount)) * direction;
  if (transaction.type === TransactionType.DEPOSIT) {
    return { totalDeposits: absolute, netSavings: absolute };
  }
  if (transaction.type === TransactionType.WITHDRAWAL) {
    return { totalWithdrawals: absolute, netSavings: -absolute };
  }
  return null;
};

function ymOf(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function ymNow(): string {
  return ymOf(new Date());
}

@Injectable()
export class AnalyticsGoalsListener {
  private readonly logger = new Logger(AnalyticsGoalsListener.name);

  constructor(private readonly svc: AnalyticsGoalsService) {}

  @OnEvent(GOALS_EVENTS.GOAL_CREATED)
  async onGoalCreated(p: {
    userId: number;
    goal: { createdAt: Date };
  }): Promise<void> {
    try {
      await this.svc.upsertDelta(p.userId, ymOf(p.goal.createdAt), {
        goalsCreated: 1,
      });
    } catch (err) {
      this.logger.error('analytics goal.created failed', err as Error);
    }
  }

  @OnEvent(GOALS_EVENTS.GOAL_COMPLETED)
  async onGoalCompleted(p: { userId: number }): Promise<void> {
    try {
      await this.svc.upsertDelta(p.userId, ymNow(), { goalsCompleted: 1 });
    } catch (err) {
      this.logger.error('analytics goal.completed failed', err as Error);
    }
  }

  @OnEvent(GOALS_EVENTS.TRANSACTION_CREATED)
  async onTransaction(p: {
    userId: number;
    transaction: TransactionRef;
  }): Promise<void> {
    try {
      const delta = transactionDelta(p.transaction, 1);
      if (!delta) return;
      await this.svc.upsertDelta(
        p.userId,
        ymOf(p.transaction.createdAt),
        delta,
      );
    } catch (err) {
      this.logger.error('analytics transaction.created failed', err as Error);
    }
  }

  /**
   * Revierte el delta del alta en el MISMO mes en que se creo la transaccion.
   * Sin esto, borrar un abono lo dejaba contando para siempre en las
   * analiticas: crear + borrar + volver a crear lo contaba dos veces.
   */
  @OnEvent(GOALS_EVENTS.TRANSACTION_DELETED)
  async onTransactionDeleted(p: {
    userId: number;
    snapshot: TransactionRef;
  }): Promise<void> {
    try {
      const delta = transactionDelta(p.snapshot, -1);
      if (!delta) return;
      await this.svc.upsertDelta(p.userId, ymOf(p.snapshot.createdAt), delta);
    } catch (err) {
      this.logger.error('analytics transaction.deleted failed', err as Error);
    }
  }
}
