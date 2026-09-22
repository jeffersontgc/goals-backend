import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { ExpenseMonthStatus } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

import { MonthExpenseStatusService } from './month-expense-status.service';
import {
  ExpenseMonthPlan,
  ExpenseMonthPlanItem,
} from './types/expense-month-plan.type';

@Resolver(() => ExpenseMonthPlan)
export class MonthExpenseStatusResolver {
  constructor(private readonly svc: MonthExpenseStatusService) {}

  @Query(() => ExpenseMonthPlan, { name: 'expenseMonthPlan' })
  plan(
    @CurrentUser() user: User,
    @Args('monthKey') monthKey: string,
  ): Promise<ExpenseMonthPlan> {
    return this.svc.plan(user, monthKey);
  }

  @Mutation(() => ExpenseMonthPlanItem)
  setExpenseMonthStatus(
    @CurrentUser() user: User,
    @Args('expenseUuid', { type: () => ID }) expenseUuid: string,
    @Args('monthKey') monthKey: string,
    @Args('status', { type: () => ExpenseMonthStatus })
    status: ExpenseMonthStatus,
  ): Promise<ExpenseMonthPlanItem> {
    return this.svc.set(user, expenseUuid, monthKey, status);
  }
}
