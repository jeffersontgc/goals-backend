import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  DeepPartial,
  EntityManager,
  In,
  Repository,
} from 'typeorm';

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

export interface IncomeReceivedTotalRow {
  incomeId: number;
  total: string;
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

  /**
   * Ingresos RECIBIDOS de TODOS los meses (acumulado), con el monto congelado del mes.
   * Un ingreso borrado deja de contar, y tambien una fila de un mes que
   * quedo fuera de la vigencia (misma regla que findPlan: lo que el plan no
   * muestra no puede mover el balance). Con `manager`, corre dentro de la
   * transaccion del llamador.
   */
  async sumReceivedByUser(
    userId: number,
    manager?: EntityManager,
  ): Promise<string> {
    const rows: { total: string }[] = await (manager ?? this.dataSource).query(
      `
      SELECT COALESCE(SUM(s.amount), 0) AS "total"
      FROM month_income_status s
      JOIN incomes i ON i.id = s."incomeId"
      WHERE s."userId" = $1
        AND i."userId" = $1
        AND s.status = 'received'
        AND i."deletedAt" IS NULL
        AND s."monthKey" >= to_char(i."activeFrom", 'YYYY-MM')
        AND (i."activeTo" IS NULL OR s."monthKey" <= to_char(i."activeTo", 'YYYY-MM'))
      `,
      [userId],
    );
    return rows[0].total;
  }

  /**
   * Total RECIBIDO de cada ingreso, sumando todos sus meses, con la MISMA regla
   * que sumReceivedByUser (vigencia incluida): es exactamente lo que el balance
   * pierde si se borra ese ingreso. Una sola consulta para todos los ids.
   */
  sumReceivedByIncomes(
    userId: number,
    incomeIds: number[],
  ): Promise<IncomeReceivedTotalRow[]> {
    return this.dataSource.query(
      `
      SELECT s."incomeId" AS "incomeId", COALESCE(SUM(s.amount), 0) AS "total"
      FROM month_income_status s
      JOIN incomes i ON i.id = s."incomeId"
      WHERE s."userId" = $1
        AND i."userId" = $1
        AND s."incomeId" = ANY($2::int[])
        AND s.status = 'received'
        AND i."deletedAt" IS NULL
        AND s."monthKey" >= to_char(i."activeFrom", 'YYYY-MM')
        AND (i."activeTo" IS NULL OR s."monthKey" <= to_char(i."activeTo", 'YYYY-MM'))
      GROUP BY s."incomeId"
      `,
      [userId, incomeIds],
    );
  }

  /** Fila de estado de un ingreso en un mes, si existe. */
  findStatusRow(
    incomeId: number,
    monthKey: string,
  ): Promise<MonthIncomeStatusEntity | null> {
    return this.statusRepo.findOne({ where: { incomeId, monthKey } });
  }

  /** Filas de estado de varios items en varios meses, en una sola consulta. */
  findStatusRows(
    incomeIds: number[],
    monthKeys: string[],
  ): Promise<MonthIncomeStatusEntity[]> {
    return this.statusRepo.find({
      where: { incomeId: In(incomeIds), monthKey: In(monthKeys) },
    });
  }

  create(data: DeepPartial<MonthIncomeStatusEntity>): MonthIncomeStatusEntity {
    return this.statusRepo.create(data);
  }

  saveStatus(row: MonthIncomeStatusEntity): Promise<MonthIncomeStatusEntity> {
    return this.statusRepo.save(row);
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(MonthIncomeStatusEntity).delete({ userId });
  }
}
