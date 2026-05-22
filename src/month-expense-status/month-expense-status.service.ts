import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { ExpenseMonthStatus } from "@/common/enums";
import { FixedExpense } from "@/fixed-expenses/entities/fixed-expense.entity";
import { User } from "@/users/entities/user.entity";

import { MonthExpenseStatusEntity } from "./entities/month-expense-status.entity";

@Injectable()
export class MonthExpenseStatusService {
  constructor(
    @InjectRepository(MonthExpenseStatusEntity) private readonly repo: Repository<MonthExpenseStatusEntity>,
    @InjectRepository(FixedExpense) private readonly expensesRepo: Repository<FixedExpense>,
    private readonly events: EventEmitter2,
  ) {}

  async list(user: User, monthKey: string): Promise<MonthExpenseStatusEntity[]> {
    const rows = await this.repo
      .createQueryBuilder("m")
      .innerJoinAndSelect("m.expense", "expense")
      .where("m.userId = :userId", { userId: user.id })
      .andWhere("m.monthKey = :monthKey", { monthKey })
      .getMany();
    return rows.map((row) => {
      row.expenseUuid = row.expense.uuid;
      return row;
    });
  }

  async set(
    user: User,
    expenseUuid: string,
    monthKey: string,
    next: ExpenseMonthStatus,
  ): Promise<MonthExpenseStatusEntity> {
    const expense = await this.expensesRepo.findOne({ where: { uuid: expenseUuid } });
    if (!expense) throw new NotFoundException();
    if (expense.userId !== user.id) throw new ForbiddenException();

    let row = await this.repo.findOne({ where: { expenseId: expense.id, monthKey } });
    const prev = row?.status ?? ExpenseMonthStatus.PENDING;

    if (!row) {
      row = this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        expenseId: expense.id,
        monthKey,
        status: next,
        paidAt: next === ExpenseMonthStatus.PAID ? new Date() : null,
      });
    } else {
      row.status = next;
      row.paidAt = next === ExpenseMonthStatus.PAID ? new Date() : null;
    }
    const saved = await this.repo.save(row);
    saved.expenseUuid = expense.uuid;

    this.events.emit("expense.status.changed", {
      userId: user.id,
      expenseId: expense.id,
      monthKey,
      prev,
      next,
      name: expense.name,
      amount: Number(expense.amount),
    });

    return saved;
  }
}
