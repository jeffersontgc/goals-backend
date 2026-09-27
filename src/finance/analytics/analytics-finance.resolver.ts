import { ForbiddenException } from '@nestjs/common';
import {
  Args,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { ExpenseCategory, IncomeCategory } from '@/common/enums';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { currentMonthKey } from '@/common/utils/month-window.util';
import { User } from '@/core/users/entities/user.entity';

import { AnalyticsFinanceService } from './analytics-finance.service';
import { FinanceAnalyticsReconcileService } from './analytics-reconcile.service';
import { AnalyticsFinance } from './entities/analytics-finance.entity';
import {
  ExpenseCategoryAmount,
  IncomeCategoryAmount,
  toCategoryAmounts,
} from './entities/category-amount.type';

@Resolver(() => AnalyticsFinance)
export class AnalyticsFinanceResolver {
  constructor(
    private readonly svc: AnalyticsFinanceService,
    private readonly reconcile: FinanceAnalyticsReconcileService,
  ) {}

  @ResolveField(() => [ExpenseCategoryAmount])
  expensesByCategory(@Parent() row: AnalyticsFinance): ExpenseCategoryAmount[] {
    return toCategoryAmounts(
      row.expensesByCategory,
      Object.values(ExpenseCategory),
    );
  }

  @ResolveField(() => [IncomeCategoryAmount])
  incomesByCategory(@Parent() row: AnalyticsFinance): IncomeCategoryAmount[] {
    return toCategoryAmounts(
      row.incomesByCategory,
      Object.values(IncomeCategory),
    );
  }

  @Query(() => AnalyticsFinance, { name: 'financeAnalytics', nullable: true })
  forMonth(
    @CurrentUser() user: User,
    @Args('yearMonth', { nullable: true }) yearMonth?: string,
  ): Promise<AnalyticsFinance> {
    return this.svc.forMonth(user, yearMonth ?? currentMonthKey(user.timezone));
  }

  @Query(() => [AnalyticsFinance], { name: 'financeAnalyticsRange' })
  async range(
    @CurrentUser() user: User,
    @Args('from') from: string,
    @Args('to') to: string,
  ): Promise<AnalyticsFinance[]> {
    return this.svc.forRange(user, from, to);
  }

  @Mutation(() => SuccessResponse, { name: 'rebuildFinanceAnalytics' })
  async rebuild(
    @Args('yearMonth') yearMonth: string,
  ): Promise<SuccessResponse> {
    // Mismo gate que su gemela de Metas: herramienta de mantenimiento, no
    // operacion de usuario (security-use-guards).
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException();
    }
    await this.reconcile.rebuild(yearMonth);
    return ok(
      undefined,
      `analiticas de Finanzas reconstruidas para ${yearMonth}`,
    );
  }
}
