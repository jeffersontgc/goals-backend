import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { DataSource } from "typeorm";

@Injectable()
export class AnalyticsReconcileService {
  private readonly logger = new Logger(AnalyticsReconcileService.name);

  constructor(private readonly dataSource: DataSource) {}

  @Cron("0 5 1 * *", { timeZone: "UTC" })
  async monthly(): Promise<void> {
    const d = new Date();
    d.setUTCMonth(d.getUTCMonth() - 1);
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    this.logger.log(`reconciling analytics for ${ym}`);
    await this.rebuild(ym);
  }

  async rebuild(yearMonth: string): Promise<void> {
    await this.rebuildGoals(yearMonth);
    await this.rebuildFinance(yearMonth);
  }

  private async rebuildGoals(yearMonth: string): Promise<void> {
    await this.dataSource.query(
      `
      INSERT INTO analytics_goals (uuid, "userId", "yearMonth", "totalDeposits", "totalWithdrawals", "netSavings", "goalsCreated", "goalsCompleted", "activeGoals", "updatedAt")
      SELECT gen_random_uuid(), t."userId", $1,
        COALESCE(SUM(CASE WHEN t.type = 'deposit'    THEN t.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN t.type = 'withdrawal' THEN -t.amount ELSE 0 END), 0),
        COALESCE(SUM(t.amount), 0),
        0, 0, 0, NOW()
      FROM transactions t
      WHERE to_char(t."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM') = $1
      GROUP BY t."userId"
      ON CONFLICT ("userId", "yearMonth") DO UPDATE SET
        "totalDeposits"    = EXCLUDED."totalDeposits",
        "totalWithdrawals" = EXCLUDED."totalWithdrawals",
        "netSavings"       = EXCLUDED."netSavings",
        "updatedAt"        = NOW();
      `,
      [yearMonth],
    );

    await this.dataSource.query(
      `
      WITH gc AS (
        SELECT "userId", COUNT(*) AS created
        FROM goals
        WHERE to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM') = $1
          AND "deletedAt" IS NULL
        GROUP BY "userId"
      ),
      gp AS (
        SELECT "userId", COUNT(*) AS completed
        FROM goals
        WHERE status = 'completed'
          AND to_char("updatedAt" AT TIME ZONE 'UTC', 'YYYY-MM') = $1
          AND "deletedAt" IS NULL
        GROUP BY "userId"
      ),
      ga AS (
        SELECT "userId", COUNT(*) AS active
        FROM goals
        WHERE status IN ('pending', 'in_progress')
          AND "deletedAt" IS NULL
        GROUP BY "userId"
      )
      UPDATE analytics_goals a SET
        "goalsCreated"   = COALESCE(gc.created, 0),
        "goalsCompleted" = COALESCE(gp.completed, 0),
        "activeGoals"    = COALESCE(ga.active, 0),
        "updatedAt"      = NOW()
      FROM gc
      FULL OUTER JOIN gp USING ("userId")
      FULL OUTER JOIN ga USING ("userId")
      WHERE a."userId" = COALESCE(gc."userId", gp."userId", ga."userId")
        AND a."yearMonth" = $1;
      `,
      [yearMonth],
    );
  }

  private async rebuildFinance(yearMonth: string): Promise<void> {
    await this.dataSource.query(
      `
      INSERT INTO analytics_finance (uuid, "userId", "yearMonth",
        "totalExpensesPaid", "totalExpensesSkipped",
        "totalIncomesReceived", "netCashFlow",
        "expensesByCategory", "incomesByCategory", "updatedAt",
        "totalExpensesPlanned", "totalIncomesPlanned")
      SELECT gen_random_uuid(),
        u."userId", $1,
        COALESCE(SUM(CASE WHEN u.kind = 'expense' AND u.status = 'paid'     THEN u.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN u.kind = 'expense' AND u.status = 'skipped'  THEN u.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN u.kind = 'income'  AND u.status = 'received' THEN u.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN u.kind = 'income'  AND u.status = 'received' THEN u.amount ELSE 0 END), 0)
          - COALESCE(SUM(CASE WHEN u.kind = 'expense' AND u.status = 'paid' THEN u.amount ELSE 0 END), 0),
        '{}'::jsonb, '{}'::jsonb, NOW(), 0, 0
      FROM (
        SELECT m."userId", 'expense' AS kind, m.status::text AS status, fe.amount
        FROM month_expense_status m
        JOIN fixed_expenses fe ON fe.id = m."expenseId"
        WHERE m."monthKey" = $1
        UNION ALL
        SELECT m."userId", 'income' AS kind, m.status::text AS status, i.amount
        FROM month_income_status m
        JOIN incomes i ON i.id = m."incomeId"
        WHERE m."monthKey" = $1
      ) u
      GROUP BY u."userId"
      ON CONFLICT ("userId", "yearMonth") DO UPDATE SET
        "totalExpensesPaid"    = EXCLUDED."totalExpensesPaid",
        "totalExpensesSkipped" = EXCLUDED."totalExpensesSkipped",
        "totalIncomesReceived" = EXCLUDED."totalIncomesReceived",
        "netCashFlow"          = EXCLUDED."netCashFlow",
        "updatedAt"            = NOW();
      `,
      [yearMonth],
    );
  }
}
