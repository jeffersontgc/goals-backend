import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { GoalStatus } from "@/common/enums";
import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

import { CreateGoalInput } from "./dto/create-goal.input";
import { GoalFilter } from "./dto/goal-filter.input";
import { UpdateGoalInput } from "./dto/update-goal.input";
import { Goal } from "./entities/goal.entity";

@Injectable()
export class GoalsService {
  constructor(
    @InjectRepository(Goal) private readonly repo: Repository<Goal>,
    private readonly events: EventEmitter2,
  ) {}

  async create(user: User, input: CreateGoalInput): Promise<Goal> {
    const goal = await this.repo.save(
      this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        name: input.name,
        targetAmount: String(input.targetAmount),
        imageUrl: input.imageUrl,
        productLink: input.productLink,
        targetDate: input.targetDate ? new Date(input.targetDate) : undefined,
        category: input.category,
        status: GoalStatus.PENDING,
      }),
    );
    this.events.emit("goal.created", { userId: user.id, goal });
    return goal;
  }

  list(user: User, filter?: GoalFilter): Promise<Goal[]> {
    return this.repo.find({
      where: {
        userId: user.id,
        ...(filter?.status ? { status: filter.status } : {}),
        ...(filter?.category ? { category: filter.category } : {}),
      },
      order: { createdAt: "DESC" },
    });
  }

  async findOne(user: User, uuid: string): Promise<Goal> {
    const goal = await this.repo.findOne({ where: { uuid } });
    if (!goal) throw new NotFoundException();
    if (goal.userId !== user.id) throw new ForbiddenException();
    return goal;
  }

  async update(user: User, uuid: string, input: UpdateGoalInput): Promise<Goal> {
    const before = await this.findOne(user, uuid);
    const merged = this.repo.merge(before, {
      name: input.name ?? before.name,
      targetAmount: input.targetAmount !== undefined ? String(input.targetAmount) : before.targetAmount,
      imageUrl: input.imageUrl ?? before.imageUrl,
      productLink: input.productLink ?? before.productLink,
      targetDate: input.targetDate ? new Date(input.targetDate) : before.targetDate,
      category: input.category ?? before.category,
    });
    const after = await this.repo.save(merged);
    this.events.emit("goal.updated", { userId: user.id, goalId: before.id, before, after });
    return after;
  }

  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const goal = await this.findOne(user, uuid);
    await this.repo.softDelete({ id: goal.id });
    this.events.emit("goal.deleted", { userId: user.id, goalId: goal.id, snapshot: goal });
    return { status: "ok", uuid };
  }
}
