import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { codedError } from '@/common/errors/coded-error';
import { TransactionType } from '@/common/enums';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import {
  createOnce,
  keyReusedConflict,
} from '@/common/utils/idempotent-create.util';
import { fromCents, toCents } from '@/common/utils/money.util';
import { User } from '@/core/users/entities/user.entity';
import { CreateGoalInput } from '@/goals/goal/dto/create-goal.input';
import { Goal } from '@/goals/goal/entities/goal.entity';
import { GoalService } from '@/goals/goal/goal.service';
import { AddPriorSavingsInput } from '@/goals/transaction/dto/add-prior-savings.input';
import { CreateGoalTransactionInput } from '@/goals/transaction/dto/create-transaction.input';
import { Transaction } from '@/goals/transaction/entities/transaction.entity';
import {
  GoalTransactionCreated,
  TransactionsService,
} from '@/goals/transaction/transactions.service';

import { AvailableBalanceService } from './available-balance.service';
import { MONEY_FLOW_ERROR_CODES } from './money-flow.errors';
import { MoneyFlowRepository } from './money-flow.repository';

type CreateOutcome =
  | { kind: 'replayed'; transaction: Transaction }
  | { kind: 'created'; created: GoalTransactionCreated };

/** Lo que identifica un movimiento para comparar un reintento con el original. */
interface MovementRequest {
  goalUuid: string;
  amount: number;
  type: TransactionType;
  idempotencyKey: string;
}

/** Meta recien creada y su ahorro previo, si lo trajo. */
interface GoalCreation {
  goal: Goal;
  priorSavings: GoalTransactionCreated | null;
}

/** Indice unico (userId, idempotencyKey) de la tabla de metas. */
const GOAL_IDEMPOTENCY_INDEX = 'uq_goals_user_idempotencyKey';

/**
 * Conflict si la llave de una meta vuelve con otro contenido. Compara los
 * campos de la meta; el ahorro previo no, porque vive en otra fila que puede
 * haberse borrado despues y no es lo que identifica el intento.
 */
const assertSameGoalRequest = (
  existing: Goal,
  input: CreateGoalInput,
): void => {
  const isSame =
    existing.name === input.name &&
    toCents(existing.targetAmount) === toCents(input.targetAmount) &&
    (existing.imageUrl ?? null) === (input.imageUrl ?? null) &&
    (existing.productLink ?? null) === (input.productLink ?? null) &&
    (existing.targetDate ?? null) === (input.targetDate ?? null) &&
    (existing.category ?? null) === (input.category ?? null);
  if (!isSame) throw keyReusedConflict();
};

/** true si el reintento pide lo mismo que la transaccion ya creada con su llave. */
const isSamePayload = (
  existing: Transaction,
  request: MovementRequest,
): boolean =>
  existing.goalUuid === request.goalUuid &&
  existing.type === request.type &&
  Math.abs(toCents(existing.amount)) === toCents(request.amount);

/**
 * Orquestador del dinero entre Finanzas y Metas. Es la UNICA ruta que mueve
 * dinero de una meta: abonos, retiros, ahorro previo (al crear la meta o
 * despues) y el borrado de la meta, que devuelve lo que tenia al balance. Cada
 * operacion corre en una transaccion con:
 *  1. lock por usuario (pg_advisory_xact_lock),
 *  2. idempotencia por (userId, idempotencyKey) donde el cliente manda llave,
 *  3. verificacion de balance donde el dinero sale del balance,
 *  4. la escritura de Metas con el MISMO EntityManager,
 * y emite los eventos una sola vez, despues del commit.
 */
@Injectable()
export class MoneyFlowService {
  private readonly logger = new Logger(MoneyFlowService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly locks: MoneyFlowRepository,
    private readonly balance: AvailableBalanceService,
    private readonly transactions: TransactionsService,
    private readonly goals: GoalService,
  ) {}

  createGoalTransaction(
    user: User,
    input: CreateGoalTransactionInput,
  ): Promise<Transaction> {
    return this.applyIdempotent(user, input, async (manager) => {
      if (input.type === TransactionType.DEPOSIT) {
        await this.assertAffordable(user.id, toCents(input.amount), manager);
      }
      return this.transactions.add(user, input, manager);
    });
  }

  /**
   * Ahorro previo de una meta ya creada. No toca el balance (no se verifica
   * contra el): era dinero que ya estaba guardado fuera de la app.
   */
  addPriorSavings(
    user: User,
    input: AddPriorSavingsInput,
  ): Promise<Transaction> {
    return this.applyIdempotent(
      user,
      { ...input, type: TransactionType.PRIOR_SAVINGS },
      (manager) => this.transactions.addPriorSavings(user, input, manager),
    );
  }

  /**
   * Crea la meta y, si viene, su ahorro previo en la MISMA transaccion: o
   * existen los dos o ninguno. Con `idempotencyKey`, un reintento devuelve la
   * meta ya creada (sin segundo ahorro previo ni eventos); con otro contenido
   * es Conflict, como en los abonos.
   */
  async createGoal(user: User, input: CreateGoalInput): Promise<Goal> {
    const { entity: outcome, replayed } = await createOnce<GoalCreation>({
      dataSource: this.dataSource,
      idempotencyKey: input.idempotencyKey,
      indexName: GOAL_IDEMPOTENCY_INDEX,
      prepare: (manager) => this.locks.lockUser(user.id, manager),
      findExisting: async (key, manager) => {
        const goal = await this.goals.findByIdempotencyKey(
          user.id,
          key,
          manager,
        );
        return goal ? { goal, priorSavings: null } : null;
      },
      assertSamePayload: ({ goal }) => assertSameGoalRequest(goal, input),
      write: async (manager) => {
        const goal = await this.goals.create(user, input, manager);
        if (input.priorSavings === undefined || input.priorSavings === null) {
          return { goal, priorSavings: null };
        }
        const priorSavings = await this.transactions.addPriorSavings(
          user,
          {
            goalUuid: goal.uuid,
            amount: input.priorSavings,
            // La meta es nueva: el reintento se deduplica por la llave de la
            // meta. Esta llave solo cumple la unicidad de la tabla.
            idempotencyKey: uuidv4(),
          },
          manager,
        );
        return { goal: priorSavings.goal, priorSavings };
      },
    });

    if (replayed) {
      this.logger.log(
        `reintento idempotente de la meta ${outcome.goal.uuid} (usuario ${user.id})`,
      );
      return outcome.goal;
    }

    this.goals.publishCreated(user.id, outcome.goal);
    if (outcome.priorSavings) {
      this.transactions.publishCreated(user.id, outcome.priorSavings);
    }
    return outcome.goal;
  }

  /**
   * Borra la meta. Lo que tenia (`currentAmount`) vuelve al balance y sus
   * movimientos quedan congelados. Toma el lock para no cruzarse con un
   * movimiento de la misma meta a medio aplicar.
   */
  async deleteGoal(user: User, uuid: string): Promise<SuccessResponse> {
    const snapshot = await this.dataSource.transaction(async (manager) => {
      await this.locks.lockUser(user.id, manager);
      return this.goals.remove(user, uuid, manager);
    });
    this.goals.publishDeleted(user.id, snapshot);
    return ok(uuid);
  }

  async deleteGoalTransaction(
    user: User,
    uuid: string,
  ): Promise<SuccessResponse> {
    const snapshot = await this.dataSource.transaction(async (manager) => {
      await this.locks.lockUser(user.id, manager);

      // findOwnedActive ya rechaza los movimientos de una meta borrada.
      const tx = await this.transactions.findOwnedActive(user, uuid, manager);
      // Borrar un retiro devuelve el dinero a la meta: equivale a abonarlo.
      // Borrar un ahorro previo no toca el balance: nunca paso por el.
      if (tx.type === TransactionType.WITHDRAWAL) {
        await this.assertAffordable(
          user.id,
          Math.abs(toCents(tx.amount)),
          manager,
        );
      }
      return this.transactions.deleteOne(user, uuid, manager);
    });

    this.transactions.publishDeleted(user.id, snapshot);
    return ok(uuid);
  }

  /**
   * Lock + idempotencia + escritura en una transaccion; eventos tras el commit.
   * Si la llave ya existe para el usuario (incluso borrada) y pide lo mismo, se
   * devuelve la transaccion existente sin aplicar nada; si pide otra cosa, es
   * Conflict.
   */
  private async applyIdempotent(
    user: User,
    request: MovementRequest,
    write: (manager: EntityManager) => Promise<GoalTransactionCreated>,
  ): Promise<Transaction> {
    const outcome = await this.dataSource.transaction(
      async (manager): Promise<CreateOutcome> => {
        await this.locks.lockUser(user.id, manager);

        const existing = await this.transactions.findByIdempotencyKey(
          user.id,
          request.idempotencyKey,
          manager,
        );
        if (existing) {
          if (!isSamePayload(existing, request)) {
            throw new ConflictException(
              'La llave de idempotencia ya se uso con otra transaccion',
            );
          }
          return { kind: 'replayed', transaction: existing };
        }

        return { kind: 'created', created: await write(manager) };
      },
    );

    if (outcome.kind === 'replayed') {
      // Reintento del mismo intento: se devuelve lo ya creado, sin aplicar
      // nada ni volver a emitir eventos.
      this.logger.log(
        `reintento idempotente de la transaccion ${outcome.transaction.uuid} (usuario ${user.id})`,
      );
      return outcome.transaction;
    }

    this.transactions.publishCreated(user.id, outcome.created);
    return outcome.created.transaction;
  }

  private async assertAffordable(
    userId: number,
    amountCents: number,
    manager: EntityManager,
  ): Promise<void> {
    const { balanceCents } = await this.balance.getBreakdown(userId, manager);
    if (amountCents > balanceCents) {
      throw new BadRequestException(
        codedError(
          MONEY_FLOW_ERROR_CODES.INSUFFICIENT_BALANCE,
          'El monto supera el balance disponible',
          { available: fromCents(balanceCents) },
        ),
      );
    }
  }
}
