import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { codedError } from '@/common/errors/coded-error';
import { GoalStatus, TransactionType } from '@/common/enums';
import { centsToNumeric, fromCents, toCents } from '@/common/utils/money.util';
import { User } from '@/core/users/entities/user.entity';
import { Goal } from '@/goals/goal/entities/goal.entity';
import { GoalRepository } from '@/goals/goal/goal.repository';
import { GOALS_EVENTS } from '@/goals/events/goals.events';

import { AddPriorSavingsInput } from './dto/add-prior-savings.input';
import {
  CreateGoalTransactionInput,
  GOAL_TRANSACTION_TYPES,
} from './dto/create-transaction.input';
import { Transaction } from './entities/transaction.entity';
import { TRANSACTION_ERROR_CODES } from './transaction.errors';
import { TransactionRepository } from './transaction.repository';

/** Resultado de `add`: lo que `publishCreated` necesita tras el commit. */
export interface GoalTransactionCreated {
  transaction: Transaction;
  goal: Goal;
  becameComplete: boolean;
}

/**
 * Lo que las metas le quitan o devuelven al balance, en centavos y en positivo:
 * abonos y retiros de todas las metas (tambien las borradas) y lo que las metas
 * borradas tenian al borrarse.
 */
export interface SavedTotals {
  depositsCents: number;
  withdrawalsCents: number;
  releasedCents: number;
}

/** Movimiento ya validado que `applyToGoal` escribe. */
interface GoalMovement {
  type: TransactionType;
  amountCents: number;
  idempotencyKey: string;
  note?: string;
  photoUrl?: string;
}

/**
 * Aplica un movimiento con signo (en centavos) al saldo de la meta y recalcula
 * su estado. MUTA la meta; el llamador la guarda dentro de su transaccion.
 *
 * Vive fuera de `add` porque el borrado tiene que aplicar exactamente la misma
 * aritmetica con el signo invertido. Ya no recorta a 0: un saldo negativo era
 * dinero fantasma (el retiro contaba entero en el balance y la meta solo perdia
 * lo que tenia). Los llamadores rechazan antes el movimiento que lo dejaria
 * negativo.
 */
const applySignedAmount = (goal: Goal, signedCents: number): GoalStatus => {
  const newCents = toCents(goal.currentAmount) + signedCents;

  let newStatus: GoalStatus;
  if (newCents === 0) newStatus = GoalStatus.PENDING;
  else if (newCents < toCents(goal.targetAmount))
    newStatus = GoalStatus.IN_PROGRESS;
  else newStatus = GoalStatus.COMPLETED;

  // completedAt marca CUANDO se completo, no cuando se edito por ultima vez.
  // Solo se mueve en las transiciones, nunca si el estado no cambia.
  if (
    newStatus === GoalStatus.COMPLETED &&
    goal.status !== GoalStatus.COMPLETED
  ) {
    goal.completedAt = new Date();
  } else if (newStatus !== GoalStatus.COMPLETED) {
    goal.completedAt = null;
  }

  goal.currentAmount = centsToNumeric(newCents);
  goal.status = newStatus;
  return newStatus;
};

const withGoalUuid = (tx: Transaction): Transaction => ({
  ...tx,
  goalUuid: tx.goal.uuid,
});

/**
 * Escritura y lectura de las transacciones de metas.
 *
 * Las escrituras NO abren transaccion ni emiten eventos: reciben el
 * EntityManager del orquestador (money-flow), que tiene el lock del usuario y
 * valida el balance, y que llama a `publishCreated`/`publishDeleted` despues
 * del commit. Asi ninguna ruta mueve dinero de una meta sin pasar por el balance.
 */
@Injectable()
export class TransactionsService {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly goals: GoalRepository,
    private readonly events: EventEmitter2,
  ) {}

  /** Transaccion previa con la misma llave, incluidas las borradas. */
  async findByIdempotencyKey(
    userId: number,
    idempotencyKey: string,
    manager: EntityManager,
  ): Promise<Transaction | null> {
    const tx = await this.transactions.findByIdempotencyKey(
      userId,
      idempotencyKey,
      manager,
    );
    return tx ? withGoalUuid(tx) : null;
  }

  /**
   * Transaccion no borrada del usuario, de una meta NO borrada. Los movimientos
   * de una meta borrada quedan congelados: su `currentAmount` ya volvio al
   * balance, y borrar uno de ellos lo contaria dos veces.
   */
  async findOwnedActive(
    user: User,
    uuid: string,
    manager: EntityManager,
  ): Promise<Transaction> {
    const tx = await this.transactions.findActiveByUuidWithGoal(uuid, manager);
    if (!tx) throw new NotFoundException();
    if (tx.userId !== user.id) throw new ForbiddenException();
    if (tx.goal.deletedAt) throw new NotFoundException('Goal not found');
    return tx;
  }

  /** Abono o retiro. El ahorro previo tiene su propia ruta (`addPriorSavings`). */
  async add(
    user: User,
    input: CreateGoalTransactionInput,
    manager: EntityManager,
  ): Promise<GoalTransactionCreated> {
    if (!GOAL_TRANSACTION_TYPES.includes(input.type)) {
      throw new BadRequestException('type debe ser DEPOSIT o WITHDRAWAL');
    }
    const amountCents = toCents(input.amount);
    const goal = await this.findOwnedGoal(user, input.goalUuid, manager);

    const savedCents = toCents(goal.currentAmount);
    if (input.type === TransactionType.WITHDRAWAL && amountCents > savedCents) {
      throw new BadRequestException(
        codedError(
          TRANSACTION_ERROR_CODES.WITHDRAWAL_EXCEEDS_SAVED,
          'El retiro supera lo ahorrado en la meta',
          { available: fromCents(savedCents) },
        ),
      );
    }

    return this.applyToGoal(
      user,
      goal,
      {
        type: input.type,
        amountCents,
        idempotencyKey: input.idempotencyKey,
        note: input.note,
        photoUrl: input.photoUrl,
      },
      manager,
    );
  }

  /**
   * Ahorro previo: entra a la meta sin pasar por el balance (el llamador no lo
   * verifica contra el). Uno vigente por meta: el segundo es Conflict con
   * PRIOR_SAVINGS_ALREADY_SET. El indice unico parcial es la red de seguridad.
   */
  async addPriorSavings(
    user: User,
    input: AddPriorSavingsInput,
    manager: EntityManager,
  ): Promise<GoalTransactionCreated> {
    const goal = await this.findOwnedGoal(user, input.goalUuid, manager);

    const existing = await this.transactions.findActivePriorSavings(
      goal.id,
      manager,
    );
    if (existing) {
      throw new ConflictException(
        codedError(
          TRANSACTION_ERROR_CODES.PRIOR_SAVINGS_ALREADY_SET,
          'La meta ya tiene un ahorro previo',
        ),
      );
    }

    return this.applyToGoal(
      user,
      goal,
      {
        type: TransactionType.PRIOR_SAVINGS,
        amountCents: toCents(input.amount),
        idempotencyKey: input.idempotencyKey,
      },
      manager,
    );
  }

  /**
   * Borra el movimiento y deshace su efecto en la meta. Devuelve el snapshot
   * para `publishDeleted`. Un abono o un ahorro previo solo se pueden borrar si
   * la meta todavia tiene ese dinero.
   */
  async deleteOne(
    user: User,
    uuid: string,
    manager: EntityManager,
  ): Promise<Transaction> {
    const tx = await this.findOwnedActive(user, uuid, manager);
    const goal = await this.goals.findById(tx.goalId, manager);
    if (!goal) throw new NotFoundException('Goal not found');

    const signedCents = toCents(tx.amount);
    const savedCents = toCents(goal.currentAmount);
    if (tx.type !== TransactionType.WITHDRAWAL && savedCents < signedCents) {
      throw new BadRequestException(
        codedError(
          TRANSACTION_ERROR_CODES.DEPOSIT_ALREADY_WITHDRAWN,
          'El dinero de este movimiento ya se retiro de la meta',
          { available: fromCents(savedCents) },
        ),
      );
    }
    applySignedAmount(goal, -signedCents);
    await this.goals.save(goal, manager);
    await this.transactions.softDelete(tx.id, manager);
    return withGoalUuid(tx);
  }

  /** Emite los eventos de un alta. Solo despues del commit, una vez. */
  publishCreated(userId: number, created: GoalTransactionCreated): void {
    this.events.emit(GOALS_EVENTS.TRANSACTION_CREATED, {
      userId,
      transaction: created.transaction,
      goal: created.goal,
    });
    if (created.becameComplete) {
      this.events.emit(GOALS_EVENTS.GOAL_COMPLETED, {
        userId,
        goalId: created.goal.id,
        goal: created.goal,
      });
    }
  }

  /** Emite el evento de un borrado. Solo despues del commit, una vez. */
  publishDeleted(userId: number, snapshot: Transaction): void {
    this.events.emit(GOALS_EVENTS.TRANSACTION_DELETED, { userId, snapshot });
  }

  async getSavedTotals(
    userId: number,
    manager?: EntityManager,
  ): Promise<SavedTotals> {
    const [row, released] = await Promise.all([
      this.transactions.sumSavedByUser(userId, manager),
      this.goals.sumCurrentAmountOfDeleted(userId, manager),
    ]);
    return {
      depositsCents: toCents(row.deposits),
      withdrawalsCents: toCents(row.withdrawals),
      releasedCents: toCents(released),
    };
  }

  async list(user: User, goalUuid?: string): Promise<Transaction[]> {
    const rows = await this.transactions.findByUserWithGoal(user.id, goalUuid);
    return rows.map(withGoalUuid);
  }

  private async findOwnedGoal(
    user: User,
    goalUuid: string,
    manager: EntityManager,
  ): Promise<Goal> {
    const goal = await this.goals.findByUuid(goalUuid, manager);
    if (!goal) throw new NotFoundException('Goal not found');
    if (goal.userId !== user.id) throw new ForbiddenException();
    return goal;
  }

  /** Escribe el movimiento y su efecto en la meta, en la transaccion del llamador. */
  private async applyToGoal(
    user: User,
    goal: Goal,
    movement: GoalMovement,
    manager: EntityManager,
  ): Promise<GoalTransactionCreated> {
    const signedCents =
      movement.type === TransactionType.WITHDRAWAL
        ? -movement.amountCents
        : movement.amountCents;

    const wasIncomplete = goal.status !== GoalStatus.COMPLETED;
    const newStatus = applySignedAmount(goal, signedCents);
    await this.goals.save(goal, manager);

    const tx = await this.transactions.insert(
      {
        uuid: uuidv4(),
        userId: user.id,
        goalId: goal.id,
        amount: centsToNumeric(signedCents),
        type: movement.type,
        note: movement.note,
        photoUrl: movement.photoUrl,
        idempotencyKey: movement.idempotencyKey,
      },
      manager,
    );

    return {
      transaction: { ...tx, goalUuid: goal.uuid },
      goal,
      becameComplete: wasIncomplete && newStatus === GoalStatus.COMPLETED,
    };
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.transactions.deleteAllByUser(userId, manager);
  }
}
