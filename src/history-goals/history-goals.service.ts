import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { OffsetPaginationInput } from "@/common/dto/offset-pagination.input";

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
    pagination?: OffsetPaginationInput,
  ): Promise<HistoryGoalsConnection> {
    const page = pagination?.page && pagination.page > 0 ? pagination.page : 1;
    const take = pagination?.take && pagination.take > 0 ? pagination.take : 20;
    const skip = (page - 1) * take;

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

    qb.orderBy("h.occurredAt", "DESC").addOrderBy("h.id", "DESC");

    const [data, total] = await qb.skip(skip).take(take).getManyAndCount();

    const totalPages = Math.max(1, Math.ceil(total / take));
    const currentPage = page;
    const prevPage = currentPage > 1 ? currentPage - 1 : null;
    const nextPage = currentPage < totalPages ? currentPage + 1 : null;

    return { data, total, currentPage, prevPage, nextPage };
  }
}
