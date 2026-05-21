import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";

import { TransactionType } from "@/common/enums";

import { AnalyticsGoalsService } from "./analytics-goals.service";

function ymOf(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function ymNow(): string {
  return ymOf(new Date());
}

@Injectable()
export class AnalyticsGoalsListener {
  private readonly logger = new Logger(AnalyticsGoalsListener.name);

  constructor(private readonly svc: AnalyticsGoalsService) {}

  @OnEvent("goal.created")
  async onGoalCreated(p: { userId: number; goal: { createdAt: Date } }): Promise<void> {
    try {
      await this.svc.upsertDelta(p.userId, ymOf(p.goal.createdAt), { goalsCreated: 1 });
    } catch (err) {
      this.logger.error("analytics goal.created failed", err as Error);
    }
  }

  @OnEvent("goal.completed")
  async onGoalCompleted(p: { userId: number }): Promise<void> {
    try {
      await this.svc.upsertDelta(p.userId, ymNow(), { goalsCompleted: 1 });
    } catch (err) {
      this.logger.error("analytics goal.completed failed", err as Error);
    }
  }

  @OnEvent("transaction.created")
  async onTransaction(p: {
    userId: number;
    transaction: { amount: string; type: TransactionType; createdAt: Date };
  }): Promise<void> {
    try {
      const abs = Math.abs(Number(p.transaction.amount));
      const ym = ymOf(p.transaction.createdAt);
      if (p.transaction.type === TransactionType.DEPOSIT) {
        await this.svc.upsertDelta(p.userId, ym, { totalDeposits: abs, netSavings: abs });
      } else {
        await this.svc.upsertDelta(p.userId, ym, { totalWithdrawals: abs, netSavings: -abs });
      }
    } catch (err) {
      this.logger.error("analytics transaction.created failed", err as Error);
    }
  }
}
