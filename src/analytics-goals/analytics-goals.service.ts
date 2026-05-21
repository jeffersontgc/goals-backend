import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { AnalyticsGoals } from "./entities/analytics-goal.entity";

interface AnalyticsGoalsDelta {
  totalDeposits?: number;
  totalWithdrawals?: number;
  netSavings?: number;
  goalsCreated?: number;
  goalsCompleted?: number;
}

@Injectable()
export class AnalyticsGoalsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(AnalyticsGoals) private readonly repo: Repository<AnalyticsGoals>,
  ) {}

  async upsertDelta(
    userId: number,
    yearMonth: string,
    delta: AnalyticsGoalsDelta,
  ): Promise<void> {
    const td = delta.totalDeposits ?? 0;
    const tw = delta.totalWithdrawals ?? 0;
    const ns = delta.netSavings ?? 0;
    const gc = delta.goalsCreated ?? 0;
    const gcp = delta.goalsCompleted ?? 0;

    await this.dataSource.query(
      `
      INSERT INTO analytics_goals (uuid, "userId", "yearMonth", "totalDeposits", "totalWithdrawals", "netSavings", "goalsCreated", "goalsCompleted", "activeGoals", "updatedAt")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, NOW())
      ON CONFLICT ("userId", "yearMonth") DO UPDATE SET
        "totalDeposits"    = analytics_goals."totalDeposits"    + EXCLUDED."totalDeposits",
        "totalWithdrawals" = analytics_goals."totalWithdrawals" + EXCLUDED."totalWithdrawals",
        "netSavings"       = analytics_goals."netSavings"       + EXCLUDED."netSavings",
        "goalsCreated"     = analytics_goals."goalsCreated"     + EXCLUDED."goalsCreated",
        "goalsCompleted"   = analytics_goals."goalsCompleted"   + EXCLUDED."goalsCompleted",
        "updatedAt"        = NOW();
      `,
      [uuidv4(), userId, yearMonth, td, tw, ns, gc, gcp],
    );
  }

  findOne(userId: number, yearMonth: string): Promise<AnalyticsGoals | null> {
    return this.repo.findOne({ where: { userId, yearMonth } });
  }

  range(userId: number, from: string, to: string): Promise<AnalyticsGoals[]> {
    return this.repo
      .createQueryBuilder("a")
      .where("a.userId = :userId", { userId })
      .andWhere("a.yearMonth >= :from AND a.yearMonth <= :to", { from, to })
      .orderBy("a.yearMonth", "ASC")
      .getMany();
  }
}
