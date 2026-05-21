import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { AnalyticsFinance } from "./entities/analytics-finance.entity";

export type CategorySide = "expensesByCategory" | "incomesByCategory";

interface AnalyticsFinanceDelta {
  totalExpensesPlanned?: number;
  totalExpensesPaid?: number;
  totalExpensesSkipped?: number;
  totalIncomesPlanned?: number;
  totalIncomesReceived?: number;
  netCashFlow?: number;
}

@Injectable()
export class AnalyticsFinanceService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(AnalyticsFinance)
    private readonly repo: Repository<AnalyticsFinance>,
  ) {}

  async upsertDelta(
    userId: number,
    yearMonth: string,
    delta: AnalyticsFinanceDelta,
  ): Promise<void> {
    const tep = delta.totalExpensesPlanned ?? 0;
    const tepd = delta.totalExpensesPaid ?? 0;
    const teps = delta.totalExpensesSkipped ?? 0;
    const tip = delta.totalIncomesPlanned ?? 0;
    const tir = delta.totalIncomesReceived ?? 0;
    const ncf = delta.netCashFlow ?? 0;

    await this.dataSource.query(
      `
      INSERT INTO analytics_finance (uuid, "userId", "yearMonth",
        "totalExpensesPlanned", "totalExpensesPaid", "totalExpensesSkipped",
        "totalIncomesPlanned", "totalIncomesReceived", "netCashFlow",
        "expensesByCategory", "incomesByCategory", "updatedAt")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '{}'::jsonb, '{}'::jsonb, NOW())
      ON CONFLICT ("userId", "yearMonth") DO UPDATE SET
        "totalExpensesPlanned" = analytics_finance."totalExpensesPlanned" + EXCLUDED."totalExpensesPlanned",
        "totalExpensesPaid"    = analytics_finance."totalExpensesPaid"    + EXCLUDED."totalExpensesPaid",
        "totalExpensesSkipped" = analytics_finance."totalExpensesSkipped" + EXCLUDED."totalExpensesSkipped",
        "totalIncomesPlanned"  = analytics_finance."totalIncomesPlanned"  + EXCLUDED."totalIncomesPlanned",
        "totalIncomesReceived" = analytics_finance."totalIncomesReceived" + EXCLUDED."totalIncomesReceived",
        "netCashFlow"          = analytics_finance."netCashFlow"          + EXCLUDED."netCashFlow",
        "updatedAt"            = NOW();
      `,
      [uuidv4(), userId, yearMonth, tep, tepd, teps, tip, tir, ncf],
    );
  }

  async addCategoryDelta(
    userId: number,
    yearMonth: string,
    side: CategorySide,
    category: string,
    delta: number,
  ): Promise<void> {
    await this.dataSource.transaction(async (tx) => {
      await tx.query(
        `
        INSERT INTO analytics_finance (uuid, "userId", "yearMonth", "expensesByCategory", "incomesByCategory", "updatedAt")
        VALUES ($1, $2, $3, '{}'::jsonb, '{}'::jsonb, NOW())
        ON CONFLICT ("userId", "yearMonth") DO NOTHING;
        `,
        [uuidv4(), userId, yearMonth],
      );
      await tx.query(
        `
        UPDATE analytics_finance
        SET "${side}" = jsonb_set(
          COALESCE("${side}", '{}'::jsonb),
          ARRAY[$3],
          to_jsonb(COALESCE(("${side}"->>$3)::numeric, 0) + $4::numeric),
          true
        ),
        "updatedAt" = NOW()
        WHERE "userId" = $1 AND "yearMonth" = $2;
        `,
        [userId, yearMonth, category, delta],
      );
    });
  }

  findOne(userId: number, yearMonth: string): Promise<AnalyticsFinance | null> {
    return this.repo.findOne({ where: { userId, yearMonth } });
  }

  range(userId: number, from: string, to: string): Promise<AnalyticsFinance[]> {
    return this.repo
      .createQueryBuilder("a")
      .where("a.userId = :userId", { userId })
      .andWhere("a.yearMonth >= :from AND a.yearMonth <= :to", { from, to })
      .orderBy("a.yearMonth", "ASC")
      .getMany();
  }
}
