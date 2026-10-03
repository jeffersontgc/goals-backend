import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, DeepPartial, EntityManager, Repository } from 'typeorm';

import { OneOffMovementType } from '@/common/enums';
import { monthEnd, monthStart } from '@/common/utils/month-window.util';

import { OneOffMovement } from './entities/one-off-movement.entity';

/** Totales acumulados de puntuales vigentes (numeric como string). */
export interface OneOffTotalsRow {
  incomes: string;
  expenses: string;
}

/** Total del mes por tipo y categoria. */
export interface OneOffMonthTotalRow {
  type: OneOffMovementType;
  category: string;
  total: string;
}

@Injectable()
export class OneOffMovementRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(OneOffMovement)
    private readonly repo: Repository<OneOffMovement>,
  ) {}

  findByUuid(uuid: string): Promise<OneOffMovement | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  /** Puntuales vigentes del mes (por `date`), el mas reciente primero. */
  findByUserInMonth(
    userId: number,
    monthKey: string,
  ): Promise<OneOffMovement[]> {
    return this.repo
      .createQueryBuilder('m')
      .where('m.userId = :userId', { userId })
      .andWhere('m.date BETWEEN :from AND :to', {
        from: monthStart(monthKey),
        to: monthEnd(monthKey),
      })
      .orderBy('m.date', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .getMany();
  }

  /**
   * Fila previa con la misma llave de idempotencia, INCLUIDAS las borradas: un
   * reintento tardio de algo ya borrado no debe revivirlo. Corre en la
   * transaccion del llamador.
   */
  findByIdempotencyKey(
    userId: number,
    idempotencyKey: string,
    manager: EntityManager,
  ): Promise<OneOffMovement | null> {
    return manager.getRepository(OneOffMovement).findOne({
      where: { userId, idempotencyKey },
      withDeleted: true,
    });
  }

  create(data: DeepPartial<OneOffMovement>): OneOffMovement {
    return this.repo.create(data);
  }

  /** Con `manager`, dentro de la transaccion del llamador. */
  save(
    movement: OneOffMovement,
    manager?: EntityManager,
  ): Promise<OneOffMovement> {
    return (manager ? manager.getRepository(OneOffMovement) : this.repo).save(
      movement,
    );
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }

  /**
   * Ingresos y gastos puntuales NO borrados de todas las fechas (acumulado).
   * Con `manager`, corre dentro de la transaccion del llamador.
   */
  async sumByUser(
    userId: number,
    manager?: EntityManager,
  ): Promise<OneOffTotalsRow> {
    const rows: OneOffTotalsRow[] = await (manager ?? this.dataSource).query(
      `
      SELECT
        COALESCE(SUM(CASE WHEN m.type = 'income'  THEN m.amount ELSE 0 END), 0) AS "incomes",
        COALESCE(SUM(CASE WHEN m.type = 'expense' THEN m.amount ELSE 0 END), 0) AS "expenses"
      FROM one_off_movements m
      WHERE m."userId" = $1
        AND m."deletedAt" IS NULL
      `,
      [userId],
    );
    return rows[0];
  }

  /** Totales del mes (por `date`) agrupados por tipo y categoria. */
  findMonthTotals(
    userId: number,
    monthKey: string,
  ): Promise<OneOffMonthTotalRow[]> {
    return this.dataSource.query(
      `
      SELECT m.type AS "type", m.category AS "category", SUM(m.amount) AS "total"
      FROM one_off_movements m
      WHERE m."userId" = $1
        AND m."deletedAt" IS NULL
        AND m.date BETWEEN $2::date AND $3::date
      GROUP BY m.type, m.category
      `,
      [userId, monthStart(monthKey), monthEnd(monthKey)],
    );
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(OneOffMovement).delete({ userId });
  }
}
