import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  DeepPartial,
  EntityManager,
  In,
  Repository,
} from 'typeorm';

import { ExpenseCategory, ExpenseMonthStatus } from '@/common/enums';
import { monthEnd, monthStart } from '@/common/utils/month-window.util';

import { MonthExpenseStatusEntity } from './entities/month-expense-status.entity';

export interface ExpenseMonthPlanRow {
  expenseUuid: string;
  name: string;
  amount: string;
  dueDay: number | null;
  category: ExpenseCategory;
  notes: string | null;
  notifyEnabled: boolean;
  status: ExpenseMonthStatus;
  paidAt: Date | null;
}

export interface MonthCategoryTotalRow {
  category: string;
  status: string;
  total: string;
}

@Injectable()
export class ExpenseMonthRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(MonthExpenseStatusEntity)
    private readonly statusRepo: Repository<MonthExpenseStatusEntity>,
  ) {}

  /**
   * Gastos vigentes en el mes, con el estado y el monto de ese mes.
   *
   * La regla de vigencia vive aqui y solo aqui: la comparten esta query y los
   * agregados de analiticas. Si un mes no tiene fila en month_expense_status,
   * el estado es 'pending' y el monto es el vigente de la plantilla.
   */
  findPlan(userId: number, monthKey: string): Promise<ExpenseMonthPlanRow[]> {
    return this.dataSource.query(
      `
      SELECT
        e.uuid                        AS "expenseUuid",
        e.name                        AS "name",
        COALESCE(s.amount, e.amount)  AS "amount",
        e."dueDay"                    AS "dueDay",
        e.category                    AS "category",
        e.notes                       AS "notes",
        e."notifyEnabled"             AS "notifyEnabled",
        COALESCE(s.status, 'pending') AS "status",
        s."paidAt"                    AS "paidAt"
      FROM fixed_expenses e
      LEFT JOIN month_expense_status s
             ON s."expenseId" = e.id
            AND s."monthKey" = $2
      WHERE e."userId" = $1
        AND e."deletedAt" IS NULL
        AND e."activeFrom" <= $4::date
        AND (e."activeTo" IS NULL OR e."activeTo" >= $3::date)
      ORDER BY e."dueDay" ASC NULLS LAST, e.name ASC
      `,
      [userId, monthKey, monthStart(monthKey), monthEnd(monthKey)],
    );
  }

  /**
   * Totales del mes agrupados por categoria y estado, con la misma regla de
   * vigencia que findPlan. Es la fuente de planned, paid, skipped y del
   * desglose por categoria.
   */
  findMonthTotals(
    userId: number,
    monthKey: string,
  ): Promise<MonthCategoryTotalRow[]> {
    return this.dataSource.query(
      `
      SELECT
        e.category                          AS "category",
        COALESCE(s.status, 'pending')       AS "status",
        SUM(COALESCE(s.amount, e.amount))   AS "total"
      FROM fixed_expenses e
      LEFT JOIN month_expense_status s
             ON s."expenseId" = e.id
            AND s."monthKey" = $2
      WHERE e."userId" = $1
        AND e."deletedAt" IS NULL
        AND e."activeFrom" <= $4::date
        AND (e."activeTo" IS NULL OR e."activeTo" >= $3::date)
      GROUP BY e.category, COALESCE(s.status, 'pending')
      `,
      [userId, monthKey, monthStart(monthKey), monthEnd(monthKey)],
    );
  }

  /**
   * Gastos PAGADOS de TODOS los meses (acumulado), con el monto congelado del mes.
   * Un gasto borrado deja de contar, y tambien una fila de un mes que
   * quedo fuera de la vigencia (misma regla que findPlan: lo que el plan no
   * muestra no puede mover el balance). Con `manager`, corre dentro de la
   * transaccion del llamador.
   */
  async sumPaidByUser(
    userId: number,
    manager?: EntityManager,
  ): Promise<string> {
    const rows: { total: string }[] = await (manager ?? this.dataSource).query(
      `
      SELECT COALESCE(SUM(s.amount), 0) AS "total"
      FROM month_expense_status s
      JOIN fixed_expenses e ON e.id = s."expenseId"
      WHERE s."userId" = $1
        AND e."userId" = $1
        AND s.status = 'paid'
        AND e."deletedAt" IS NULL
        AND s."monthKey" >= to_char(e."activeFrom", 'YYYY-MM')
        AND (e."activeTo" IS NULL OR s."monthKey" <= to_char(e."activeTo", 'YYYY-MM'))
      `,
      [userId],
    );
    return rows[0].total;
  }

  /** Fila de estado de un gasto en un mes, si existe. */
  findStatusRow(
    expenseId: number,
    monthKey: string,
  ): Promise<MonthExpenseStatusEntity | null> {
    return this.statusRepo.findOne({ where: { expenseId, monthKey } });
  }

  /** Filas de estado de varios gastos en varios meses, en una sola consulta. */
  findStatusRows(
    expenseIds: number[],
    monthKeys: string[],
  ): Promise<MonthExpenseStatusEntity[]> {
    return this.statusRepo.find({
      where: { expenseId: In(expenseIds), monthKey: In(monthKeys) },
    });
  }

  create(
    data: DeepPartial<MonthExpenseStatusEntity>,
  ): MonthExpenseStatusEntity {
    return this.statusRepo.create(data);
  }

  saveStatus(row: MonthExpenseStatusEntity): Promise<MonthExpenseStatusEntity> {
    return this.statusRepo.save(row);
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(MonthExpenseStatusEntity).delete({ userId });
  }
}
