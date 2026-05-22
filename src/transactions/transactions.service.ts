import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { InjectRepository } from "@nestjs/typeorm";
import { DataSource, Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { GoalStatus, TransactionType } from "@/common/enums";
import { SuccessResponse } from "@/common/types/success-response.type";
import { Goal } from "@/goals/entities/goal.entity";
import { User } from "@/users/entities/user.entity";

import { AddTransactionInput } from "./dto/create-transaction.input";
import { Transaction } from "./entities/transaction.entity";

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction) private readonly txRepo: Repository<Transaction>,
    private readonly dataSource: DataSource,
    private readonly events: EventEmitter2,
  ) {}

  async add(user: User, input: AddTransactionInput): Promise<Transaction> {
    const signed =
      input.type === TransactionType.WITHDRAWAL ? -Math.abs(input.amount) : Math.abs(input.amount);

    const result = await this.dataSource.transaction(async (m) => {
      const goalRepo = m.getRepository(Goal);
      const goal = await goalRepo.findOne({ where: { uuid: input.goalUuid } });
      if (!goal) throw new NotFoundException("Goal not found");
      if (goal.userId !== user.id) throw new ForbiddenException();

      const newAmount = Math.max(0, Number(goal.currentAmount) + signed);
      const wasIncomplete = goal.status !== GoalStatus.COMPLETED;
      let newStatus: GoalStatus = goal.status;
      if (newAmount === 0) newStatus = GoalStatus.PENDING;
      else if (newAmount < Number(goal.targetAmount)) newStatus = GoalStatus.IN_PROGRESS;
      else newStatus = GoalStatus.COMPLETED;

      goal.currentAmount = String(newAmount);
      goal.status = newStatus;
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

      return { goal, tx, becameComplete: wasIncomplete && newStatus === GoalStatus.COMPLETED };
    });

    this.events.emit("transaction.created", { userId: user.id, transaction: result.tx, goal: result.goal });
    if (result.becameComplete) {
      this.events.emit("goal.completed", { userId: user.id, goalId: result.goal.id, goal: result.goal });
    }
    const tx = result.tx;
    tx.goalUuid = result.goal.uuid;
    return tx;
  }

  async deleteOne(user: User, uuid: string): Promise<SuccessResponse> {
    const tx = await this.txRepo.findOne({ where: { uuid } });
    if (!tx) throw new NotFoundException();
    if (tx.userId !== user.id) throw new ForbiddenException();
    await this.txRepo.softDelete({ id: tx.id });
    this.events.emit("transaction.deleted", { userId: user.id, snapshot: tx });
    return { status: "ok", uuid };
  }

  async list(user: User, goalUuid?: string): Promise<Transaction[]> {
    const qb = this.txRepo
      .createQueryBuilder("tx")
      .innerJoinAndSelect("tx.goal", "goal")
      .where("tx.userId = :userId", { userId: user.id })
      .orderBy("tx.createdAt", "DESC");

    if (goalUuid) qb.andWhere("goal.uuid = :goalUuid", { goalUuid });

    const rows = await qb.getMany();
    return rows.map((tx) => {
      tx.goalUuid = tx.goal.uuid;
      return tx;
    });
  }
}
