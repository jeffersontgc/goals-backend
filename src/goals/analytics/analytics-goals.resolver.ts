import { ForbiddenException } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { User } from '@/core/users/entities/user.entity';

import { AnalyticsGoalsService } from './analytics-goals.service';
import { GoalsAnalyticsReconcileService } from './analytics-reconcile.service';
import { AnalyticsGoals } from './entities/analytics-goal.entity';

@Resolver(() => AnalyticsGoals)
export class AnalyticsGoalsResolver {
  constructor(
    private readonly svc: AnalyticsGoalsService,
    private readonly reconcile: GoalsAnalyticsReconcileService,
  ) {}

  private currentYm(): string {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  @Query(() => AnalyticsGoals, { name: 'goalsAnalytics', nullable: true })
  one(
    @CurrentUser() user: User,
    @Args('yearMonth', { nullable: true }) yearMonth?: string,
  ): Promise<AnalyticsGoals | null> {
    return this.svc.findOne(user.id, yearMonth ?? this.currentYm());
  }

  @Query(() => [AnalyticsGoals], { name: 'goalsAnalyticsRange' })
  range(
    @CurrentUser() user: User,
    @Args('from') from: string,
    @Args('to') to: string,
  ): Promise<AnalyticsGoals[]> {
    return this.svc.range(user.id, from, to);
  }

  @Mutation(() => SuccessResponse, { name: 'rebuildGoalsAnalytics' })
  async rebuild(
    @Args('yearMonth') yearMonth: string,
  ): Promise<SuccessResponse> {
    // Reescribe los agregados de cualquier mes: es una herramienta de
    // mantenimiento, no una operacion de usuario. Mientras no haya roles, el
    // gate es el entorno (security-use-guards).
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException();
    }
    await this.reconcile.rebuild(yearMonth);
    return ok(undefined, `analytics de Metas reconstruidas para ${yearMonth}`);
  }
}
