import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, EntityManager, Repository } from 'typeorm';

import { GoalCategory, GoalStatus } from '@/common/enums';

import { Goal } from './entities/goal.entity';

/** Lo que el usuario puede editar de una meta. Ni el ahorro ni el estado. */
export type GoalEditableFields = Pick<
  Goal,
  | 'name'
  | 'targetAmount'
  | 'imageUrl'
  | 'productLink'
  | 'targetDate'
  | 'category'
>;

/**
 * NULL literal para `update`: la entidad tipa los opcionales como `T | undefined`
 * (sin `null`), y `update` se salta los `undefined` en vez de vaciarlos.
 */
const SQL_NULL = (): string => 'NULL';

export interface GoalListFilter {
  status?: GoalStatus;
  category?: GoalCategory;
}

@Injectable()
export class GoalRepository {
  constructor(
    @InjectRepository(Goal) private readonly repo: Repository<Goal>,
  ) {}

  /**
   * Con `manager`, la lectura corre dentro de la transaccion del llamador
   * (money-flow), que es quien tiene el lock del usuario.
   */
  findByUuid(uuid: string, manager?: EntityManager): Promise<Goal | null> {
    return this.repoFor(manager).findOne({ where: { uuid } });
  }

  /** Meta vigente (no borrada) por id, dentro de la transaccion del llamador. */
  findById(id: number, manager: EntityManager): Promise<Goal | null> {
    return this.repoFor(manager).findOne({ where: { id } });
  }

  /**
   * Meta previa con la misma llave de idempotencia, INCLUIDAS las borradas: un
   * reintento tardio de una meta ya borrada no debe revivirla. Corre en la
   * transaccion (y el lock) de money-flow.
   */
  findByIdempotencyKey(
    userId: number,
    idempotencyKey: string,
    manager: EntityManager,
  ): Promise<Goal | null> {
    return manager.getRepository(Goal).findOne({
      where: { userId, idempotencyKey },
      withDeleted: true,
    });
  }

  findAllByUser(userId: number, filter?: GoalListFilter): Promise<Goal[]> {
    return this.repo.find({
      where: {
        userId,
        ...(filter?.status ? { status: filter.status } : {}),
        ...(filter?.category ? { category: filter.category } : {}),
      },
      order: { createdAt: 'DESC' },
    });
  }

  create(data: DeepPartial<Goal>): Goal {
    return this.repo.create(data);
  }

  save(goal: Goal, manager?: EntityManager): Promise<Goal> {
    return this.repoFor(manager).save(goal);
  }

  /**
   * Escribe solo los campos editables. Un `save` de la meta entera pisaria
   * `currentAmount` con el valor leido antes, y un abono que entre en medio
   * quedaria registrado pero fuera de la meta.
   *
   * `update` ignora las claves en `undefined`, que es como `patchNullable`
   * dice "vaciar": por eso los opcionales vacios se escriben como NULL.
   */
  async updateEditableFields(
    id: number,
    fields: GoalEditableFields,
  ): Promise<void> {
    await this.repo.update(
      { id },
      {
        name: fields.name,
        targetAmount: fields.targetAmount,
        imageUrl: fields.imageUrl ?? SQL_NULL,
        productLink: fields.productLink ?? SQL_NULL,
        targetDate: fields.targetDate ?? SQL_NULL,
        category: fields.category ?? SQL_NULL,
      },
    );
  }

  /** Con `manager`, dentro de la transaccion (y el lock) de money-flow. */
  async softDelete(id: number, manager?: EntityManager): Promise<void> {
    await this.repoFor(manager).softDelete({ id });
  }

  /**
   * Suma de `currentAmount` de las metas BORRADAS del usuario: lo que tenian al
   * borrarse vuelve al balance. Una meta borrada ya no admite movimientos, asi
   * que ese monto queda fijo.
   */
  async sumCurrentAmountOfDeleted(
    userId: number,
    manager?: EntityManager,
  ): Promise<string> {
    const row = await this.repoFor(manager)
      .createQueryBuilder('g')
      .withDeleted()
      .select('COALESCE(SUM(g.currentAmount), 0)', 'total')
      .where('g.userId = :userId', { userId })
      .andWhere('g.deletedAt IS NOT NULL')
      .getRawOne<{ total: string }>();
    return row?.total ?? '0';
  }

  private repoFor(manager?: EntityManager): Repository<Goal> {
    return manager ? manager.getRepository(Goal) : this.repo;
  }

  /**
   * Borrado de cuenta: TODAS las filas del usuario, tambien las borradas
   * logicamente (`delete` no filtra por deletedAt). En la transaccion del
   * llamador.
   */
  async deleteAllByUser(userId: number, manager: EntityManager): Promise<void> {
    await manager.getRepository(Goal).delete({ userId });
  }
}
