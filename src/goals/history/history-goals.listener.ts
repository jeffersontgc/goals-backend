import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { HistoryGoalsAction, TransactionType } from '@/common/enums';
import { GOALS_EVENTS } from '@/goals/events/goals.events';

import { HistoryGoalsService } from './history-goals.service';

interface GoalRef {
  id: number;
  uuid: string;
  name: string;
}

interface TxRef {
  id: number;
  uuid: string;
  amount: string;
  type: TransactionType;
}

const TX_ACTION: Record<TransactionType, HistoryGoalsAction> = {
  [TransactionType.DEPOSIT]: HistoryGoalsAction.DEPOSIT,
  [TransactionType.WITHDRAWAL]: HistoryGoalsAction.WITHDRAWAL,
  [TransactionType.PRIOR_SAVINGS]: HistoryGoalsAction.PRIOR_SAVINGS,
};

@Injectable()
export class HistoryGoalsListener {
  private readonly logger = new Logger(HistoryGoalsListener.name);

  constructor(private readonly svc: HistoryGoalsService) {}

  @OnEvent(GOALS_EVENTS.GOAL_CREATED)
  async onCreated(p: { userId: number; goal: GoalRef }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryGoalsAction.GOAL_CREATED,
        goalId: p.goal.id,
        goalName: p.goal.name,
        goalUuid: p.goal.uuid,
      });
    } catch (err) {
      this.logger.error('history goal.created failed', err as Error);
    }
  }

  @OnEvent(GOALS_EVENTS.GOAL_UPDATED)
  async onUpdated(p: {
    userId: number;
    goalId: number;
    before: GoalRef & Record<string, unknown>;
    after: GoalRef & Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryGoalsAction.GOAL_UPDATED,
        goalId: p.goalId,
        goalName: p.after.name,
        goalUuid: p.after.uuid,
        metadata: { before: p.before, after: p.after },
      });
    } catch (err) {
      this.logger.error('history goal.updated failed', err as Error);
    }
  }

  @OnEvent(GOALS_EVENTS.GOAL_DELETED)
  async onDeleted(p: {
    userId: number;
    goalId: number;
    snapshot: GoalRef;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryGoalsAction.GOAL_DELETED,
        goalId: p.goalId,
        goalName: p.snapshot.name,
        goalUuid: p.snapshot.uuid,
      });
    } catch (err) {
      this.logger.error('history goal.deleted failed', err as Error);
    }
  }

  @OnEvent(GOALS_EVENTS.GOAL_COMPLETED)
  async onCompleted(p: {
    userId: number;
    goalId: number;
    goal: GoalRef;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryGoalsAction.GOAL_COMPLETED,
        goalId: p.goalId,
        goalName: p.goal.name,
        goalUuid: p.goal.uuid,
      });
    } catch (err) {
      this.logger.error('history goal.completed failed', err as Error);
    }
  }

  @OnEvent(GOALS_EVENTS.TRANSACTION_CREATED)
  async onTransaction(p: {
    userId: number;
    transaction: TxRef;
    goal: GoalRef;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: TX_ACTION[p.transaction.type],
        goalId: p.goal.id,
        goalName: p.goal.name,
        goalUuid: p.goal.uuid,
        transactionId: p.transaction.id,
        transactionUuid: p.transaction.uuid,
        amount: p.transaction.amount,
      });
    } catch (err) {
      this.logger.error('history transaction.created failed', err as Error);
    }
  }
}
