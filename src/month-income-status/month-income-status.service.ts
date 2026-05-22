import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { IncomeMonthStatus } from "@/common/enums";
import { Income } from "@/incomes/entities/income.entity";
import { User } from "@/users/entities/user.entity";

import { MonthIncomeStatusEntity } from "./entities/month-income-status.entity";

@Injectable()
export class MonthIncomeStatusService {
  constructor(
    @InjectRepository(MonthIncomeStatusEntity) private readonly repo: Repository<MonthIncomeStatusEntity>,
    @InjectRepository(Income) private readonly incomesRepo: Repository<Income>,
    private readonly events: EventEmitter2,
  ) {}

  async list(user: User, monthKey: string): Promise<MonthIncomeStatusEntity[]> {
    const rows = await this.repo
      .createQueryBuilder("m")
      .innerJoinAndSelect("m.income", "income")
      .where("m.userId = :userId", { userId: user.id })
      .andWhere("m.monthKey = :monthKey", { monthKey })
      .getMany();
    return rows.map((row) => {
      row.incomeUuid = row.income.uuid;
      return row;
    });
  }

  async set(
    user: User,
    incomeUuid: string,
    monthKey: string,
    next: IncomeMonthStatus,
  ): Promise<MonthIncomeStatusEntity> {
    const income = await this.incomesRepo.findOne({ where: { uuid: incomeUuid } });
    if (!income) throw new NotFoundException();
    if (income.userId !== user.id) throw new ForbiddenException();

    let row = await this.repo.findOne({ where: { incomeId: income.id, monthKey } });
    const prev = row?.status ?? IncomeMonthStatus.PENDING;

    if (!row) {
      row = this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        incomeId: income.id,
        monthKey,
        status: next,
        receivedAt: next === IncomeMonthStatus.RECEIVED ? new Date() : null,
      });
    } else {
      row.status = next;
      row.receivedAt = next === IncomeMonthStatus.RECEIVED ? new Date() : null;
    }
    const saved = await this.repo.save(row);
    saved.incomeUuid = income.uuid;

    this.events.emit("income.status.changed", {
      userId: user.id,
      incomeId: income.id,
      monthKey,
      prev,
      next,
      name: income.name,
      amount: Number(income.amount),
    });

    return saved;
  }
}
