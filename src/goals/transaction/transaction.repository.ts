import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';

import { Transaction } from './entities/transaction.entity';

@Injectable()
export class TransactionRepository {
  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
  ) {}

  findByUuid(uuid: string): Promise<Transaction | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  /**
   * Transacciones del usuario con su meta cargada, opcionalmente filtradas por
   * meta. El join va aqui para que el servicio no tenga que saber que el uuid
   * de la meta vive en otra tabla (db-avoid-n-plus-one).
   */
  findByUserWithGoal(
    userId: number,
    goalUuid?: string,
  ): Promise<Transaction[]> {
    const qb = this.repo
      .createQueryBuilder('tx')
      .innerJoinAndSelect('tx.goal', 'goal')
      .where('tx.userId = :userId', { userId })
      .orderBy('tx.createdAt', 'DESC');

    if (goalUuid) {
      qb.andWhere('goal.uuid = :goalUuid', { goalUuid });
    }

    return qb.getMany();
  }

  create(data: DeepPartial<Transaction>): Transaction {
    return this.repo.create(data);
  }

  save(tx: Transaction): Promise<Transaction> {
    return this.repo.save(tx);
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }
}
