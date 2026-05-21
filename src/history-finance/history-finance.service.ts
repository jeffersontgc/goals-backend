import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import {
  CursorPaginationInput,
  decodeCursor,
  encodeCursor,
} from "@/common/dto/cursor-pagination.input";

import { HistoryFinanceFilter } from "./dto/history-finance-filter.input";
import { HistoryFinanceEntry } from "./entities/history-finance.entity";
import { HistoryFinanceConnection } from "./types/history-finance-connection.type";

@Injectable()
export class HistoryFinanceService {
  constructor(
    @InjectRepository(HistoryFinanceEntry)
    private readonly repo: Repository<HistoryFinanceEntry>,
  ) {}

  insert(row: Partial<HistoryFinanceEntry>): Promise<HistoryFinanceEntry> {
    return this.repo.save(this.repo.create({ uuid: uuidv4(), ...row }));
  }

  async list(
    userId: number,
    filter?: HistoryFinanceFilter,
    pagination?: CursorPaginationInput,
  ): Promise<HistoryFinanceConnection> {
    const first = pagination?.first ?? 20;

    const qb = this.repo
      .createQueryBuilder("h")
      .where("h.userId = :userId", { userId });

    if (filter?.actions?.length) {
      qb.andWhere("h.action IN (:...actions)", { actions: filter.actions });
    }
    if (filter?.entityUuid) {
      qb.andWhere(
        `h."entityId" IN (
          SELECT id FROM fixed_expenses WHERE uuid = :euuid
          UNION ALL
          SELECT id FROM incomes WHERE uuid = :euuid
        )`,
        { euuid: filter.entityUuid },
      );
    }
    if (filter?.monthKey) qb.andWhere("h.monthKey = :mk", { mk: filter.monthKey });
    if (filter?.from) qb.andWhere("h.occurredAt >= :from", { from: filter.from });
    if (filter?.to) qb.andWhere("h.occurredAt <= :to", { to: filter.to });

    if (pagination?.after) {
      const { occurredAt, id } = decodeCursor(pagination.after);
      qb.andWhere("(h.occurredAt, h.id) < (:occurredAt, :id)", {
        occurredAt,
        id: Number(id),
      });
    }

    qb.orderBy("h.occurredAt", "DESC").addOrderBy("h.id", "DESC").take(first + 1);

    const rows = await qb.getMany();
    const hasNextPage = rows.length > first;
    const nodes = hasNextPage ? rows.slice(0, first) : rows;
    const last = nodes[nodes.length - 1];
    const endCursor = last ? encodeCursor(last.occurredAt, String(last.id)) : undefined;

    return { nodes, pageInfo: { hasNextPage, endCursor } };
  }
}
