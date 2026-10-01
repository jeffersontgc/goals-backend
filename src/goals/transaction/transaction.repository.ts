import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  DeepPartial,
  EntityManager,
  IsNull,
  Repository,
} from 'typeorm';

import { TransactionType } from '@/common/enums';

import { Transaction } from './entities/transaction.entity';

/** Abonos y retiros vigentes del usuario, en valor absoluto (numeric como string). */
export interface SavedTotalsRow {
  deposits: string;
  withdrawals: string;
}

@Injectable()
export class TransactionRepository {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
  ) {}

  /**
   * Transacciones del usuario con su meta cargada, opcionalmente filtradas por
   * meta. El join va aqui para que el servicio no tenga que saber que el uuid
   * de la meta vive en otra tabla (db-avoid-n-plus-one).
   */
  findByUserWithGoal(
    userId: number,
    goalUuid?: string,
  ): Promise<Transaction[]> {
    const qb = this.repo
      .createQueryBuilder('tx')
      .innerJoinAndSelect('tx.goal', 'goal')
      .where('tx.userId = :userId', { userId })
      .orderBy('tx.createdAt', 'DESC');

    if (goalUuid) {
      qb.andWhere('goal.uuid = :goalUuid', { goalUuid });
    }

    return qb.getMany();
  }

  /**
   * Transaccion NO borrada por uuid, con su meta aunque la meta este borrada:
   * el llamador necesita saber si la meta sigue viva para decidir si el borrado
   * mueve el balance.
   */
  findActiveByUuidWithGoal(
    uuid: string,
    manager: EntityManager,
  ): Promise<Transaction | null> {
    return manager.getRepository(Transaction).findOne({
      where: { uuid, deletedAt: IsNull() },
      relations: { goal: true },
      withDeleted: true,
    });
  }

  /**
   * Transaccion previa con la misma llave de idempotencia, INCLUIDAS las
   * borradas: un reintento tardio de un abono ya borrado no debe revivirlo.
   */
  findByIdempotencyKey(
    userId: number,
    idempotencyKey: string,
    manager: EntityManager,
  ): Promise<Transaction | null> {
    return manager.getRepository(Transaction).findOne({
      where: { userId, idempotencyKey },
      relations: { goal: true },
      withDeleted: true,
    });
  }

  /** Ahorro previo vigente (no borrado) de la meta, si lo hay. */
  findActivePriorSavings(
    goalId: number,
    manager: EntityManager,
  ): Promise<Transaction | null> {
    return manager.getRepository(Transaction).findOne({
      where: { goalId, type: TransactionType.PRIOR_SAVINGS },
    });
  }

  insert(
    data: DeepPartial<Transaction>,
    manager: EntityManager,
  ): Promise<Transaction> {
    const repo = manager.getRepository(Transaction);
    return repo.save(repo.create(data));
  }

  async softDelete(id: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(Transaction).softDelete({ id });
  }

  /**
   * Suma de abonos y retiros no borrados de TODAS las metas del usuario,
   * incluidas las borradas: su dinero paso por el balance y ahi se queda; lo
   * que la meta aun tenia al borrarse vuelve por `sumCurrentAmountOfDeleted`.
   * PRIOR_SAVINGS no entra: nunca paso por el balance.
   */
  async sumSavedByUser(
    userId: number,
    manager?: EntityManager,
  ): Promise<SavedTotalsRow> {
    const rows: SavedTotalsRow[] = await (manager ?? this.dataSource).query(
      `
      SELECT
        COALESCE(SUM(CASE WHEN t.type = 'deposit'    THEN ABS(t.amount) ELSE 0 END), 0) AS "deposits",
        COALESCE(SUM(CASE WHEN t.type = 'withdrawal' THEN ABS(t.amount) ELSE 0 END), 0) AS "withdrawals"
      FROM transactions t
      WHERE t."userId" = $1
        AND t."deletedAt" IS NULL
      `,
      [userId],
    );
    return rows[0];
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(Transaction).delete({ userId });
  }
}
