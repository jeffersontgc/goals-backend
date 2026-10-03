import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, EntityManager, In, Repository } from 'typeorm';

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

  /** Por id, incluyendo los dados de baja logica (para leer recordatorios). */
  findByIdsWithDeleted(ids: number[]): Promise<FixedExpense[]> {
    return this.repo.find({ where: { id: In(ids) }, withDeleted: true });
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

  /**
   * Fila previa con la misma llave de idempotencia, INCLUIDAS las borradas: un
   * reintento tardio de algo ya borrado no debe revivirlo. Corre en la
   * transaccion del llamador.
   */
  findByIdempotencyKey(
    userId: number,
    idempotencyKey: string,
    manager: EntityManager,
  ): Promise<FixedExpense | null> {
    return manager.getRepository(FixedExpense).findOne({
      where: { userId, idempotencyKey },
      withDeleted: true,
    });
  }

  create(data: DeepPartial<FixedExpense>): FixedExpense {
    return this.repo.create(data);
  }

  /** Con `manager`, dentro de la transaccion del llamador. */
  save(expense: FixedExpense, manager?: EntityManager): Promise<FixedExpense> {
    return (manager ? manager.getRepository(FixedExpense) : this.repo).save(
      expense,
    );
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(FixedExpense).delete({ userId });
  }
}
