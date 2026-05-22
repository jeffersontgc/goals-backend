import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

import { CreateFixedExpenseInput } from "./dto/create-fixed-expense.input";
import { UpdateFixedExpenseInput } from "./dto/update-fixed-expense.input";
import { FixedExpense } from "./entities/fixed-expense.entity";

@Injectable()
export class FixedExpensesService {
  constructor(
    @InjectRepository(FixedExpense) private readonly repo: Repository<FixedExpense>,
    private readonly events: EventEmitter2,
  ) {}

  list(user: User): Promise<FixedExpense[]> {
    return this.repo.find({ where: { userId: user.id }, order: { createdAt: "DESC" } });
  }

  async findOne(user: User, uuid: string): Promise<FixedExpense> {
    const e = await this.repo.findOne({ where: { uuid } });
    if (!e) throw new NotFoundException();
    if (e.userId !== user.id) throw new ForbiddenException();
    return e;
  }

  async create(user: User, input: CreateFixedExpenseInput): Promise<FixedExpense> {
    const expense = await this.repo.save(
      this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        name: input.name,
        amount: String(input.amount),
        dueDay: input.dueDay,
        category: input.category,
        notes: input.notes,
        notifyEnabled: input.notifyEnabled,
      }),
    );
    this.events.emit("expense.created", { userId: user.id, expense });
    return expense;
  }

  async update(user: User, uuid: string, input: UpdateFixedExpenseInput): Promise<FixedExpense> {
    const before = await this.findOne(user, uuid);
    const after = await this.repo.save(
      this.repo.merge(before, {
        name: input.name ?? before.name,
        amount: input.amount !== undefined ? String(input.amount) : before.amount,
        dueDay: input.dueDay ?? before.dueDay,
        category: input.category ?? before.category,
        notes: input.notes ?? before.notes,
        notifyEnabled: input.notifyEnabled ?? before.notifyEnabled,
      }),
    );
    this.events.emit("expense.updated", { userId: user.id, expenseId: before.id, before, after });
    return after;
  }

  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const snapshot = await this.findOne(user, uuid);
    await this.repo.softDelete({ id: snapshot.id });
    this.events.emit("expense.deleted", { userId: user.id, expenseId: snapshot.id, snapshot });
    return { status: "ok", uuid };
  }
}
