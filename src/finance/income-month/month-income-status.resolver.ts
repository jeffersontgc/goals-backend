import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { IncomeMonthStatus } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

import { MonthIncomeStatusService } from './month-income-status.service';
import {
  IncomeMonthPlan,
  IncomeMonthPlanItem,
} from './types/income-month-plan.type';

@Resolver(() => IncomeMonthPlan)
export class MonthIncomeStatusResolver {
  constructor(private readonly svc: MonthIncomeStatusService) {}

  @Query(() => IncomeMonthPlan, { name: 'incomeMonthPlan' })
  plan(
    @CurrentUser() user: User,
    @Args('monthKey') monthKey: string,
  ): Promise<IncomeMonthPlan> {
    return this.svc.plan(user, monthKey);
  }

  @Mutation(() => IncomeMonthPlanItem)
  setIncomeMonthStatus(
    @CurrentUser() user: User,
    @Args('incomeUuid', { type: () => ID }) incomeUuid: string,
    @Args('monthKey') monthKey: string,
    @Args('status', { type: () => IncomeMonthStatus })
    status: IncomeMonthStatus,
  ): Promise<IncomeMonthPlanItem> {
    return this.svc.set(user, incomeUuid, monthKey, status);
  }
}
