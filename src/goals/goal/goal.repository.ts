import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DeepPartial, Repository } from 'typeorm';

import { GoalCategory, GoalStatus } from '@/common/enums';

import { Goal } from './entities/goal.entity';

export interface GoalListFilter {
  status?: GoalStatus;
  category?: GoalCategory;
}

@Injectable()
export class GoalRepository {
  constructor(
    @InjectRepository(Goal) private readonly repo: Repository<Goal>,
  ) {}

  findByUuid(uuid: string): Promise<Goal | null> {
    return this.repo.findOne({ where: { uuid } });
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

  save(goal: Goal): Promise<Goal> {
    return this.repo.save(goal);
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }
}
