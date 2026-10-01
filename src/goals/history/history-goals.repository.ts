import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { HistoryGoalsFilter } from './dto/history-goals-filter.input';
import { HistoryGoalsEntry } from './entities/history-goal.entity';

export interface HistoryGoalsCursor {
  occurredAt: Date;
  id: number;
}

@Injectable()
export class HistoryGoalsRepository {
  constructor(
    @InjectRepository(HistoryGoalsEntry)
    private readonly repo: Repository<HistoryGoalsEntry>,
  ) {}

  insert(row: Partial<HistoryGoalsEntry>): Promise<HistoryGoalsEntry> {
    return this.repo.save(
      this.repo.create({
        uuid: uuidv4(),
        ...row,
      }),
    );
  }

  /**
   * Pagina el historial del usuario, mas reciente primero. `limit` ya viene
   * con el +1 que el servicio usa para saber si hay pagina siguiente.
   */
  findPage(
    userId: number,
    filter: HistoryGoalsFilter | undefined,
    after: HistoryGoalsCursor | undefined,
    limit: number,
  ): Promise<HistoryGoalsEntry[]> {
    const qb = this.repo
      .createQueryBuilder('h')
      .where('h.userId = :userId', { userId });

    if (filter?.actions?.length) {
      qb.andWhere('h.action IN (:...actions)', { actions: filter.actions });
    }
    if (filter?.goalUuid) {
      qb.innerJoin('goals', 'g', 'g.id = h."goalId" AND g.uuid = :goalUuid', {
        goalUuid: filter.goalUuid,
      });
    }
    if (filter?.from)
      qb.andWhere('h.occurredAt >= :from', { from: filter.from });
    if (filter?.to) qb.andWhere('h.occurredAt <= :to', { to: filter.to });

    if (after) {
      qb.andWhere('(h.occurredAt, h.id) < (:occurredAt, :id)', {
        occurredAt: after.occurredAt,
        id: after.id,
      });
    }

    qb.orderBy('h.occurredAt', 'DESC').addOrderBy('h.id', 'DESC').take(limit);

    return qb.getMany();
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(HistoryGoalsEntry).delete({ userId });
  }
}
