import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import {
  AnalyticsGoalsDelta,
  AnalyticsGoalsRepository,
} from './analytics-goals.repository';
import { AnalyticsGoals } from './entities/analytics-goal.entity';

@Injectable()
export class AnalyticsGoalsService {
  constructor(private readonly repo: AnalyticsGoalsRepository) {}

  upsertDelta(
    userId: number,
    yearMonth: string,
    delta: AnalyticsGoalsDelta,
  ): Promise<void> {
    return this.repo.upsertDelta(userId, yearMonth, delta);
  }

  findOne(userId: number, yearMonth: string): Promise<AnalyticsGoals | null> {
    return this.repo.findOne(userId, yearMonth);
  }

  range(userId: number, from: string, to: string): Promise<AnalyticsGoals[]> {
    return this.repo.findRange(userId, from, to);
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.repo.deleteAllByUser(userId, manager);
  }
}
