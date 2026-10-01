import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { AnalyticsFinance } from './entities/analytics-finance.entity';

export interface AnalyticsFinanceDelta {
  totalExpensesPlanned?: number;
  totalExpensesPaid?: number;
  totalExpensesSkipped?: number;
  totalIncomesPlanned?: number;
  totalIncomesReceived?: number;
  netCashFlow?: number;
}

export interface AnalyticsFinanceSnapshot {
  totalExpensesPlanned: string;
  totalExpensesPaid: string;
  totalExpensesSkipped: string;
  totalIncomesPlanned: string;
  totalIncomesReceived: string;
  netCashFlow: string;
  expensesByCategory: Record<string, number>;
  incomesByCategory: Record<string, number>;
}

@Injectable()
export class AnalyticsFinanceRepository {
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

  findOne(userId: number, yearMonth: string): Promise<AnalyticsFinance | null> {
    return this.repo.findOne({ where: { userId, yearMonth } });
  }

  /**
   * Sobrescribe (no suma) la fila del mes con un snapshot ya calculado. Lo usa
   * la reconciliacion, que recalcula el mes entero desde cero.
   */
  async upsertSnapshot(
    userId: number,
    yearMonth: string,
    snapshot: AnalyticsFinanceSnapshot,
  ): Promise<void> {
    await this.dataSource.query(
      `
      INSERT INTO analytics_finance (uuid, "userId", "yearMonth",
        "totalExpensesPlanned", "totalExpensesPaid", "totalExpensesSkipped",
        "totalIncomesPlanned", "totalIncomesReceived", "netCashFlow",
        "expensesByCategory", "incomesByCategory", "updatedAt")
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, NOW())
      ON CONFLICT ("userId", "yearMonth") DO UPDATE SET
        "totalExpensesPlanned" = EXCLUDED."totalExpensesPlanned",
        "totalExpensesPaid"    = EXCLUDED."totalExpensesPaid",
        "totalExpensesSkipped" = EXCLUDED."totalExpensesSkipped",
        "totalIncomesPlanned"  = EXCLUDED."totalIncomesPlanned",
        "totalIncomesReceived" = EXCLUDED."totalIncomesReceived",
        "netCashFlow"          = EXCLUDED."netCashFlow",
        "expensesByCategory"   = EXCLUDED."expensesByCategory",
        "incomesByCategory"    = EXCLUDED."incomesByCategory",
        "updatedAt"            = NOW();
      `,
      [
        userId,
        yearMonth,
        snapshot.totalExpensesPlanned,
        snapshot.totalExpensesPaid,
        snapshot.totalExpensesSkipped,
        snapshot.totalIncomesPlanned,
        snapshot.totalIncomesReceived,
        snapshot.netCashFlow,
        JSON.stringify(snapshot.expensesByCategory),
        JSON.stringify(snapshot.incomesByCategory),
      ],
    );
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(AnalyticsFinance).delete({ userId });
  }
}
