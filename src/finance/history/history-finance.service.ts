import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import {
  CursorPaginationInput,
  decodeCursor,
  encodeCursor,
} from '@/common/dto/cursor-pagination.input';

import { HistoryFinanceFilter } from './dto/history-finance-filter.input';
import { HistoryFinanceEntry } from './entities/history-finance.entity';
import { HistoryFinanceRepository } from './history-finance.repository';
import { HistoryFinanceConnection } from './types/history-finance-connection.type';

@Injectable()
export class HistoryFinanceService {
  constructor(private readonly repo: HistoryFinanceRepository) {}

  insert(row: Partial<HistoryFinanceEntry>): Promise<HistoryFinanceEntry> {
    return this.repo.insert(row);
  }

  async list(
    userId: number,
    filter?: HistoryFinanceFilter,
    pagination?: CursorPaginationInput,
  ): Promise<HistoryFinanceConnection> {
    const first = pagination?.first ?? 20;

    const decoded = pagination?.after
      ? decodeCursor(pagination.after)
      : undefined;
    const after = decoded
      ? { occurredAt: decoded.occurredAt, id: Number(decoded.id) }
      : undefined;

    const rows = await this.repo.findPage(userId, filter, after, first + 1);
    const hasNextPage = rows.length > first;
    const nodes = hasNextPage ? rows.slice(0, first) : rows;
    const last = nodes[nodes.length - 1];
    const endCursor = last
      ? encodeCursor(last.occurredAt, String(last.id))
      : undefined;

    return { nodes, pageInfo: { hasNextPage, endCursor } };
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.repo.deleteAllByUser(userId, manager);
  }
}
