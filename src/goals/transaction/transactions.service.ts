import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { GoalStatus, TransactionType } from '@/common/enums';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { User } from '@/core/users/entities/user.entity';
import { Goal } from '@/goals/goal/entities/goal.entity';
import { GOALS_EVENTS } from '@/goals/events/goals.events';

import { CreateGoalTransactionInput } from './dto/create-transaction.input';
import { Transaction } from './entities/transaction.entity';
import { TransactionRepository } from './transaction.repository';

/**
 * Aplica un movimiento con signo al saldo de la meta y recalcula su estado.
 * MUTA la meta; el llamador la guarda dentro de su transaccion.
 *
 * Vive fuera de `add` porque el borrado tiene que aplicar exactamente la misma
 * aritmetica con el signo invertido. Cuando estaba duplicada, el borrado
 * simplemente no la aplicaba: se borraba el abono y la meta seguia contando el
 * dinero, ademas de quedarse en COMPLETED.
 */
const applySignedAmount = (goal: Goal, signed: number): GoalStatus => {
  const newAmount = Math.max(0, Number(goal.currentAmount) + signed);

  let newStatus: GoalStatus;
  if (newAmount === 0) newStatus = GoalStatus.PENDING;
  else if (newAmount < Number(goal.targetAmount))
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

  goal.currentAmount = String(newAmount);
  goal.status = newStatus;
  return newStatus;
};

@Injectable()
export class TransactionsService {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly dataSource: DataSource,
    private readonly events: EventEmitter2,
  ) {}

  async add(
    user: User,
    input: CreateGoalTransactionInput,
  ): Promise<Transaction> {
    const signed =
      input.type === TransactionType.WITHDRAWAL
        ? -Math.abs(input.amount)
        : Math.abs(input.amount);

    // Dentro de dataSource.transaction se usan los repositorios del manager,
    // no TransactionRepository: escribir fuera del manager dejaria la meta y
    // el abono en transacciones distintas (db-use-transactions).
    const result = await this.dataSource.transaction(async (m) => {
      const goalRepo = m.getRepository(Goal);
      const goal = await goalRepo.findOne({ where: { uuid: input.goalUuid } });
      if (!goal) throw new NotFoundException('Goal not found');
      if (goal.userId !== user.id) throw new ForbiddenException();

      const wasIncomplete = goal.status !== GoalStatus.COMPLETED;
      const newStatus = applySignedAmount(goal, signed);
      await goalRepo.save(goal);

      const txRepo = m.getRepository(Transaction);
      const tx = await txRepo.save(
        txRepo.create({
          uuid: uuidv4(),
          userId: user.id,
          goalId: goal.id,
          amount: String(signed),
          type: input.type,
          note: input.note,
          photoUrl: input.photoUrl,
        }),
      );

      return {
        goal,
        tx,
        becameComplete: wasIncomplete && newStatus === GoalStatus.COMPLETED,
      };
    });

    this.events.emit(GOALS_EVENTS.TRANSACTION_CREATED, {
      userId: user.id,
      transaction: result.tx,
      goal: result.goal,
    });
    if (result.becameComplete) {
      this.events.emit(GOALS_EVENTS.GOAL_COMPLETED, {
        userId: user.id,
        goalId: result.goal.id,
        goal: result.goal,
      });
    }
    return { ...result.tx, goalUuid: result.goal.uuid };
  }

  async deleteOne(user: User, uuid: string): Promise<SuccessResponse> {
    const tx = await this.transactions.findByUuid(uuid);
    if (!tx) throw new NotFoundException();
    if (tx.userId !== user.id) throw new ForbiddenException();

    // Borrar el movimiento SIN deshacer su efecto dejaba la meta contando
    // dinero que ya no existe, y completada aunque se hubiera quedado a cero.
    // El saldo y el borrado van en la misma transaccion: a medias corrompen la
    // meta (db-use-transactions).
    await this.dataSource.transaction(async (m) => {
      const goalRepo = m.getRepository(Goal);
      const goal = await goalRepo.findOne({ where: { id: tx.goalId } });
      if (goal) {
        applySignedAmount(goal, -Number(tx.amount));
        await goalRepo.save(goal);
      }
      await m.getRepository(Transaction).softDelete(tx.id);
    });

    this.events.emit(GOALS_EVENTS.TRANSACTION_DELETED, {
      userId: user.id,
      snapshot: tx,
    });
    return ok(uuid);
  }

  async list(user: User, goalUuid?: string): Promise<Transaction[]> {
    const rows = await this.transactions.findByUserWithGoal(user.id, goalUuid);
    return rows.map((tx) => ({ ...tx, goalUuid: tx.goal.uuid }));
  }
}
