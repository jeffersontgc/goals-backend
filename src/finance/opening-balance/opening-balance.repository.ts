import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { FinanceOpeningBalance } from './entities/finance-opening-balance.entity';

/** Monto anterior (null si no habia) y el nuevo, como numeric de Postgres. */
export interface OpeningBalanceChangeRow {
  previous: string | null;
  current: string;
}

@Injectable()
export class OpeningBalanceRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(FinanceOpeningBalance)
    private readonly repo: Repository<FinanceOpeningBalance>,
  ) {}

  /** Saldo inicial del usuario (numeric como string), o null si no esta configurado. */
  async findAmountByUser(
    userId: number,
    manager?: EntityManager,
  ): Promise<string | null> {
    const row = await (
      manager ? manager.getRepository(FinanceOpeningBalance) : this.repo
    ).findOne({ where: { userId }, select: { id: true, amount: true } });
    return row?.amount ?? null;
  }

  /**
   * Upsert en UNA sentencia: bloquea la fila existente (FOR UPDATE) para leer el
   * monto anterior y lo reemplaza. Dos llamadas concurrentes se serializan en la
   * fila (o en el indice unico de userId si todavia no existe).
   */
  async upsert(
    userId: number,
    amount: string,
  ): Promise<OpeningBalanceChangeRow> {
    const rows: OpeningBalanceChangeRow[] = await this.dataSource.query(
      `
      WITH prev AS (
        SELECT amount FROM finance_opening_balance
        WHERE "userId" = $1
        FOR UPDATE
      )
      INSERT INTO finance_opening_balance (uuid, "userId", amount)
      VALUES ($2, $1, $3)
      ON CONFLICT ("userId") DO UPDATE SET
        amount      = EXCLUDED.amount,
        "updatedAt" = now()
      RETURNING (SELECT amount FROM prev) AS "previous", amount AS "current"
      `,
      [userId, uuidv4(), amount],
    );
    return rows[0];
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(FinanceOpeningBalance).delete({ userId });
  }
}
