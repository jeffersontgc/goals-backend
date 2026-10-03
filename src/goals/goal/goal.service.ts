import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { GoalStatus } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';
import { patchNullable, patchRequired } from '@/common/utils/patch.util';
import { GOALS_EVENTS } from '@/goals/events/goals.events';

import { CreateGoalInput } from './dto/create-goal.input';
import { GoalFilter } from './dto/goal-filter.input';
import { UpdateGoalInput } from './dto/update-goal.input';
import { Goal } from './entities/goal.entity';
import { GoalRepository } from './goal.repository';

/**
 * Crear y borrar una meta mueven dinero (el ahorro previo entra; al borrar, lo
 * que tenia vuelve al balance), asi que esas dos escrituras reciben el
 * EntityManager de money-flow y no emiten eventos: el orquestador llama a
 * `publishCreated`/`publishDeleted` despues del commit.
 */
@Injectable()
export class GoalService {
  constructor(
    private readonly goals: GoalRepository,
    private readonly events: EventEmitter2,
  ) {}

  create(
    user: User,
    input: CreateGoalInput,
    manager: EntityManager,
  ): Promise<Goal> {
    return this.goals.save(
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
        idempotencyKey: input.idempotencyKey ?? null,
      }),
      manager,
    );
  }

  /** Meta previa con la misma llave, incluidas las borradas. */
  findByIdempotencyKey(
    userId: number,
    idempotencyKey: string,
    manager: EntityManager,
  ): Promise<Goal | null> {
    return this.goals.findByIdempotencyKey(userId, idempotencyKey, manager);
  }

  /** Emite el alta. Solo despues del commit, una vez. */
  publishCreated(userId: number, goal: Goal): void {
    this.events.emit(GOALS_EVENTS.GOAL_CREATED, { userId, goal });
  }

  list(user: User, filter?: GoalFilter): Promise<Goal[]> {
    return this.goals.findAllByUser(user.id, filter);
  }

  async findOne(
    user: User,
    uuid: string,
    manager?: EntityManager,
  ): Promise<Goal> {
    const goal = await this.goals.findByUuid(uuid, manager);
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
    await this.goals.updateEditableFields(before.id, {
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
    const after = await this.findOne(user, uuid);
    this.events.emit(GOALS_EVENTS.GOAL_UPDATED, {
      userId: user.id,
      goalId: before.id,
      before,
      after,
    });
    return after;
  }

  /**
   * Borra la meta (soft delete) y devuelve el snapshot para `publishDeleted`.
   * Su `currentAmount` queda fijo y vuelve al balance.
   */
  async remove(
    user: User,
    uuid: string,
    manager: EntityManager,
  ): Promise<Goal> {
    const goal = await this.findOne(user, uuid, manager);
    await this.goals.softDelete(goal.id, manager);
    return goal;
  }

  /** Emite el borrado. Solo despues del commit, una vez. */
  publishDeleted(userId: number, snapshot: Goal): void {
    this.events.emit(GOALS_EVENTS.GOAL_DELETED, {
      userId,
      goalId: snapshot.id,
      snapshot,
    });
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.goals.deleteAllByUser(userId, manager);
  }
}
