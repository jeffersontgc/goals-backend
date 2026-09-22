import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, DeepPartial, Repository } from 'typeorm';

import { IncomeCategory, IncomeMonthStatus } from '@/common/enums';
import { monthEnd, monthStart } from '@/common/utils/month-window.util';

import { MonthIncomeStatusEntity } from './entities/month-income-status.entity';

export interface IncomeMonthPlanRow {
  incomeUuid: string;
  name: string;
  amount: string;
  receiveDay: number | null;
  category: IncomeCategory;
  notes: string | null;
  notifyEnabled: boolean;
  status: IncomeMonthStatus;
  receivedAt: Date | null;
}

export interface MonthCategoryTotalRow {
  category: string;
  status: string;
  total: string;
}

@Injectable()
export class IncomeMonthRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(MonthIncomeStatusEntity)
    private readonly statusRepo: Repository<MonthIncomeStatusEntity>,
  ) {}

  /**
   * Ingresos vigentes en el mes, con el estado y el monto de ese mes. Misma
   * regla de vigencia que los gastos.
   */
  findPlan(userId: number, monthKey: string): Promise<IncomeMonthPlanRow[]> {
    return this.dataSource.query(
      `
      SELECT
        i.uuid                        AS "incomeUuid",
        i.name                        AS "name",
        COALESCE(s.amount, i.amount)  AS "amount",
        i."receiveDay"                AS "receiveDay",
        i.category                    AS "category",
        i.notes                       AS "notes",
        i."notifyEnabled"             AS "notifyEnabled",
        COALESCE(s.status, 'pending') AS "status",
        s."receivedAt"                AS "receivedAt"
      FROM incomes i
      LEFT JOIN month_income_status s
             ON s."incomeId" = i.id
            AND s."monthKey" = $2
      WHERE i."userId" = $1
        AND i."deletedAt" IS NULL
        AND i."activeFrom" <= $4::date
        AND (i."activeTo" IS NULL OR i."activeTo" >= $3::date)
      ORDER BY i."receiveDay" ASC NULLS LAST, i.name ASC
      `,
      [userId, monthKey, monthStart(monthKey), monthEnd(monthKey)],
    );
  }

  /**
   * Totales del mes agrupados por categoria y estado, con la misma regla de
   * vigencia que findPlan.
   */
  findMonthTotals(
    userId: number,
    monthKey: string,
  ): Promise<MonthCategoryTotalRow[]> {
    return this.dataSource.query(
      `
      SELECT
        i.category                          AS "category",
        COALESCE(s.status, 'pending')       AS "status",
        SUM(COALESCE(s.amount, i.amount))   AS "total"
      FROM incomes i
      LEFT JOIN month_income_status s
             ON s."incomeId" = i.id
            AND s."monthKey" = $2
      WHERE i."userId" = $1
        AND i."deletedAt" IS NULL
        AND i."activeFrom" <= $4::date
        AND (i."activeTo" IS NULL OR i."activeTo" >= $3::date)
      GROUP BY i.category, COALESCE(s.status, 'pending')
      `,
      [userId, monthKey, monthStart(monthKey), monthEnd(monthKey)],
    );
  }

  /** Fila de estado de un ingreso en un mes, si existe. */
  findStatusRow(
    incomeId: number,
    monthKey: string,
  ): Promise<MonthIncomeStatusEntity | null> {
    return this.statusRepo.findOne({ where: { incomeId, monthKey } });
  }

  create(data: DeepPartial<MonthIncomeStatusEntity>): MonthIncomeStatusEntity {
    return this.statusRepo.create(data);
  }

  saveStatus(row: MonthIncomeStatusEntity): Promise<MonthIncomeStatusEntity> {
    return this.statusRepo.save(row);
  }
}
