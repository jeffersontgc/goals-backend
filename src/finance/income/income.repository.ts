import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, EntityManager, In, Repository } from 'typeorm';

import { Income } from './entities/income.entity';

@Injectable()
export class IncomeRepository {
  constructor(
    @InjectRepository(Income) private readonly repo: Repository<Income>,
  ) {}

  findByUuid(uuid: string): Promise<Income | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  /** Por id, incluyendo los dados de baja logica (para leer recordatorios). */
  findByIdsWithDeleted(ids: number[]): Promise<Income[]> {
    return this.repo.find({ where: { id: In(ids) }, withDeleted: true });
  }

  /**
   * Ingresos del usuario. Si se pasa una fecha, excluye los que ya estaban
   * dados de baja antes de ella.
   */
  findAllByUser(
    userId: number,
    activeOnOrAfter: string | null,
  ): Promise<Income[]> {
    const qb = this.repo
      .createQueryBuilder('i')
      .where('i.userId = :userId', { userId })
      .orderBy('i.createdAt', 'DESC');

    if (activeOnOrAfter) {
      qb.andWhere('(i."activeTo" IS NULL OR i."activeTo" >= :date)', {
        date: activeOnOrAfter,
      });
    }

    return qb.getMany();
  }

  create(data: DeepPartial<Income>): Income {
    return this.repo.create(data);
  }

  save(income: Income): Promise<Income> {
    return this.repo.save(income);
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
    await manager.getRepository(Income).delete({ userId });
  }
}
