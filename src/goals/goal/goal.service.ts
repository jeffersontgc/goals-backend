import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { v4 as uuidv4 } from 'uuid';

import { GoalStatus } from '@/common/enums';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { User } from '@/core/users/entities/user.entity';
import { patchNullable, patchRequired } from '@/common/utils/patch.util';
import { GOALS_EVENTS } from '@/goals/events/goals.events';

import { CreateGoalInput } from './dto/create-goal.input';
import { GoalFilter } from './dto/goal-filter.input';
import { UpdateGoalInput } from './dto/update-goal.input';
import { Goal } from './entities/goal.entity';
import { GoalRepository } from './goal.repository';

@Injectable()
export class GoalService {
  constructor(
    private readonly goals: GoalRepository,
    private readonly events: EventEmitter2,
  ) {}

  async create(user: User, input: CreateGoalInput): Promise<Goal> {
    const goal = await this.goals.save(
      this.goals.create({
        uuid: uuidv4(),
        userId: user.id,
        name: input.name,
        targetAmount: String(input.targetAmount),
        imageUrl: input.imageUrl,
        productLink: input.productLink,
        targetDate: input.targetDate,
        category: input.category,
        status: GoalStatus.PENDING,
      }),
    );
    this.events.emit(GOALS_EVENTS.GOAL_CREATED, { userId: user.id, goal });
    return goal;
  }

  list(user: User, filter?: GoalFilter): Promise<Goal[]> {
    return this.goals.findAllByUser(user.id, filter);
  }

  async findOne(user: User, uuid: string): Promise<Goal> {
    const goal = await this.goals.findByUuid(uuid);
    if (!goal) throw new NotFoundException();
    if (goal.userId !== user.id) throw new ForbiddenException();
    return goal;
  }

  async update(
    user: User,
    uuid: string,
    input: UpdateGoalInput,
  ): Promise<Goal> {
    const before = await this.findOne(user, uuid);
    const merged = Object.assign(before, {
      name: patchRequired(input.name, before.name),
      targetAmount: String(
        patchRequired(input.targetAmount, Number(before.targetAmount)),
      ),
      // Nulables: el usuario puede vaciarlos a proposito.
      imageUrl: patchNullable(input.imageUrl, before.imageUrl),
      productLink: patchNullable(input.productLink, before.productLink),
      targetDate: patchNullable(input.targetDate, before.targetDate),
      category: patchNullable(input.category, before.category),
    });
    const after = await this.goals.save(merged);
    this.events.emit(GOALS_EVENTS.GOAL_UPDATED, {
      userId: user.id,
      goalId: before.id,
      before,
      after,
    });
    return after;
  }

  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const goal = await this.findOne(user, uuid);
    await this.goals.softDelete(goal.id);
    this.events.emit(GOALS_EVENTS.GOAL_DELETED, {
      userId: user.id,
      goalId: goal.id,
      snapshot: goal,
    });
    return ok(uuid);
  }
}
