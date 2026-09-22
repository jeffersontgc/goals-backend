import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';

import { FixedExpense } from './entities/fixed-expense.entity';

@Injectable()
export class FixedExpenseRepository {
  constructor(
    @InjectRepository(FixedExpense)
    private readonly repo: Repository<FixedExpense>,
  ) {}

  findByUuid(uuid: string): Promise<FixedExpense | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  /**
   * Gastos del usuario. Si se pasa una fecha, excluye los que ya estaban dados
   * de baja antes de ella.
   */
  findAllByUser(
    userId: number,
    activeOnOrAfter: string | null,
  ): Promise<FixedExpense[]> {
    const qb = this.repo
      .createQueryBuilder('e')
      .where('e.userId = :userId', { userId })
      .orderBy('e.createdAt', 'DESC');

    if (activeOnOrAfter) {
      qb.andWhere('(e."activeTo" IS NULL OR e."activeTo" >= :date)', {
        date: activeOnOrAfter,
      });
    }

    return qb.getMany();
  }

  create(data: DeepPartial<FixedExpense>): FixedExpense {
    return this.repo.create(data);
  }

  save(expense: FixedExpense): Promise<FixedExpense> {
    return this.repo.save(expense);
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }
}
