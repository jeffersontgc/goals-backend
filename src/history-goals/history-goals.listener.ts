import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";

import { HistoryGoalsAction, TransactionType } from "@/common/enums";

import { HistoryGoalsService } from "./history-goals.service";

interface GoalRef {
  id: number;
  name: string;
}

interface TxRef {
  id: number;
  amount: string;
  type: TransactionType;
}

@Injectable()
export class HistoryGoalsListener {
  private readonly logger = new Logger(HistoryGoalsListener.name);

  constructor(private readonly svc: HistoryGoalsService) {}

  @OnEvent("goal.created")
  async onCreated(p: { userId: number; goal: GoalRef }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryGoalsAction.GOAL_CREATED,
        goalId: p.goal.id,
        goalName: p.goal.name,
      });
    } catch (err) {
      this.logger.error("history goal.created failed", err as Error);
    }
  }

  @OnEvent("goal.updated")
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
        metadata: { before: p.before, after: p.after },
      });
    } catch (err) {
      this.logger.error("history goal.updated failed", err as Error);
    }
  }

  @OnEvent("goal.deleted")
  async onDeleted(p: { userId: number; goalId: number; snapshot: GoalRef }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryGoalsAction.GOAL_DELETED,
        goalId: p.goalId,
        goalName: p.snapshot.name,
      });
    } catch (err) {
      this.logger.error("history goal.deleted failed", err as Error);
    }
  }

  @OnEvent("goal.completed")
  async onCompleted(p: { userId: number; goalId: number; goal: GoalRef }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action: HistoryGoalsAction.GOAL_COMPLETED,
        goalId: p.goalId,
        goalName: p.goal.name,
      });
    } catch (err) {
      this.logger.error("history goal.completed failed", err as Error);
    }
  }

  @OnEvent("transaction.created")
  async onTransaction(p: {
    userId: number;
    transaction: TxRef;
    goal: GoalRef;
  }): Promise<void> {
    try {
      await this.svc.insert({
        userId: p.userId,
        action:
          p.transaction.type === TransactionType.DEPOSIT
            ? HistoryGoalsAction.DEPOSIT
            : HistoryGoalsAction.WITHDRAWAL,
        goalId: p.goal.id,
        goalName: p.goal.name,
        transactionId: p.transaction.id,
        amount: p.transaction.amount,
      });
    } catch (err) {
      this.logger.error("history transaction.created failed", err as Error);
    }
  }
}
