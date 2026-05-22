import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

import { CreateIncomeInput } from "./dto/create-income.input";
import { UpdateIncomeInput } from "./dto/update-income.input";
import { Income } from "./entities/income.entity";

@Injectable()
export class IncomesService {
  constructor(
    @InjectRepository(Income) private readonly repo: Repository<Income>,
    private readonly events: EventEmitter2,
  ) {}

  list(user: User): Promise<Income[]> {
    return this.repo.find({ where: { userId: user.id }, order: { createdAt: "DESC" } });
  }

  async findOne(user: User, uuid: string): Promise<Income> {
    const e = await this.repo.findOne({ where: { uuid } });
    if (!e) throw new NotFoundException();
    if (e.userId !== user.id) throw new ForbiddenException();
    return e;
  }

  async create(user: User, input: CreateIncomeInput): Promise<Income> {
    const income = await this.repo.save(
      this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        name: input.name,
        amount: String(input.amount),
        receiveDay: input.receiveDay,
        category: input.category,
        notes: input.notes,
        notifyEnabled: input.notifyEnabled,
      }),
    );
    this.events.emit("income.created", { userId: user.id, income });
    return income;
  }

  async update(user: User, uuid: string, input: UpdateIncomeInput): Promise<Income> {
    const before = await this.findOne(user, uuid);
    const after = await this.repo.save(
      this.repo.merge(before, {
        name: input.name ?? before.name,
        amount: input.amount !== undefined ? String(input.amount) : before.amount,
        receiveDay: input.receiveDay ?? before.receiveDay,
        category: input.category ?? before.category,
        notes: input.notes ?? before.notes,
        notifyEnabled: input.notifyEnabled ?? before.notifyEnabled,
      }),
    );
    this.events.emit("income.updated", { userId: user.id, incomeId: before.id, before, after });
    return after;
  }

  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const snapshot = await this.findOne(user, uuid);
    await this.repo.softDelete({ id: snapshot.id });
    this.events.emit("income.deleted", { userId: user.id, incomeId: snapshot.id, snapshot });
    return { status: "ok", uuid };
  }
}
