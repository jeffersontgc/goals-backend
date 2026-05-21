import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import {
  CursorPaginationInput,
  decodeCursor,
  encodeCursor,
} from "@/common/dto/cursor-pagination.input";

import { HistoryGoalsFilter } from "./dto/history-goals-filter.input";
import { HistoryGoalsEntry } from "./entities/history-goal.entity";
import { HistoryGoalsConnection } from "./types/history-goals-connection.type";

@Injectable()
export class HistoryGoalsService {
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

  async list(
    userId: number,
    filter?: HistoryGoalsFilter,
    pagination?: CursorPaginationInput,
  ): Promise<HistoryGoalsConnection> {
    const first = pagination?.first ?? 20;

    const qb = this.repo
      .createQueryBuilder("h")
      .where("h.userId = :userId", { userId });

    if (filter?.actions?.length) {
      qb.andWhere("h.action IN (:...actions)", { actions: filter.actions });
    }
    if (filter?.goalUuid) {
      qb.innerJoin(
        "goals",
        "g",
        'g.id = h."goalId" AND g.uuid = :goalUuid',
        { goalUuid: filter.goalUuid },
      );
    }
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
