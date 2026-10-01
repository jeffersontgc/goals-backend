import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { HistoryFinanceFilter } from './dto/history-finance-filter.input';
import { HistoryFinanceEntry } from './entities/history-finance.entity';

export interface HistoryFinanceCursor {
  occurredAt: Date;
  id: number;
}

@Injectable()
export class HistoryFinanceRepository {
  constructor(
    @InjectRepository(HistoryFinanceEntry)
    private readonly repo: Repository<HistoryFinanceEntry>,
  ) {}

  insert(row: Partial<HistoryFinanceEntry>): Promise<HistoryFinanceEntry> {
    return this.repo.save(this.repo.create({ uuid: uuidv4(), ...row }));
  }

  /**
   * Pagina el historial del usuario, mas reciente primero. `limit` ya viene
   * con el +1 que el servicio usa para saber si hay pagina siguiente.
   */
  findPage(
    userId: number,
    filter: HistoryFinanceFilter | undefined,
    after: HistoryFinanceCursor | undefined,
    limit: number,
  ): Promise<HistoryFinanceEntry[]> {
    const qb = this.repo
      .createQueryBuilder('h')
      .where('h.userId = :userId', { userId });

    if (filter?.actions?.length) {
      qb.andWhere('h.action IN (:...actions)', { actions: filter.actions });
    }
    if (filter?.entityUuid) {
      qb.andWhere(
        `h."entityId" IN (
          SELECT id FROM fixed_expenses WHERE uuid = :euuid
          UNION ALL
          SELECT id FROM incomes WHERE uuid = :euuid
          UNION ALL
          SELECT id FROM one_off_movements WHERE uuid = :euuid
        )`,
        { euuid: filter.entityUuid },
      );
    }
    if (filter?.monthKey)
      qb.andWhere('h.monthKey = :mk', { mk: filter.monthKey });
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
    await manager.getRepository(HistoryFinanceEntry).delete({ userId });
  }
}
