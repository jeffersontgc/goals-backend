import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { AnalyticsGoals } from './entities/analytics-goal.entity';

export interface AnalyticsGoalsDelta {
  totalDeposits?: number;
  totalWithdrawals?: number;
  netSavings?: number;
  goalsCreated?: number;
  goalsCompleted?: number;
}

@Injectable()
export class AnalyticsGoalsRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(AnalyticsGoals)
    private readonly repo: Repository<AnalyticsGoals>,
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

  findRange(
    userId: number,
    from: string,
    to: string,
  ): Promise<AnalyticsGoals[]> {
    return this.repo
      .createQueryBuilder('a')
      .where('a.userId = :userId', { userId })
      .andWhere('a.yearMonth >= :from AND a.yearMonth <= :to', { from, to })
      .orderBy('a.yearMonth', 'ASC')
      .getMany();
  }

  /**
   * Recalcula depositos, retiros y ahorro neto del mes a partir de las
   * transacciones. El ahorro previo no cuenta: no es ahorro de ese mes.
   */
  async rebuildTransactionTotals(yearMonth: string): Promise<void> {
    await this.dataSource.query(
      `
      INSERT INTO analytics_goals (uuid, "userId", "yearMonth", "totalDeposits", "totalWithdrawals", "netSavings", "goalsCreated", "goalsCompleted", "activeGoals", "updatedAt")
      SELECT gen_random_uuid(), t."userId", $1::text,
        COALESCE(SUM(CASE WHEN t.type = 'deposit'    THEN t.amount ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN t.type = 'withdrawal' THEN -t.amount ELSE 0 END), 0),
        COALESCE(SUM(t.amount), 0),
        0, 0, 0, NOW()
      FROM transactions t
      WHERE to_char(t."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM') = $1::text
        AND t."deletedAt" IS NULL
        AND t.type IN ('deposit', 'withdrawal')
      GROUP BY t."userId"
      ON CONFLICT ("userId", "yearMonth") DO UPDATE SET
        "totalDeposits"    = EXCLUDED."totalDeposits",
        "totalWithdrawals" = EXCLUDED."totalWithdrawals",
        "netSavings"       = EXCLUDED."netSavings",
        "updatedAt"        = NOW();
      `,
      [yearMonth],
    );
  }

  /** Recalcula metas creadas, completadas y activas del mes a partir de goals. */
  async rebuildGoalCounts(yearMonth: string): Promise<void> {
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
        WHERE "completedAt" IS NOT NULL
          AND to_char("completedAt" AT TIME ZONE 'UTC', 'YYYY-MM') = $1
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

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(AnalyticsGoals).delete({ userId });
  }
}
