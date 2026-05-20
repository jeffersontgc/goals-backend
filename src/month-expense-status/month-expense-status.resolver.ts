import { Args, ID, Mutation, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { ExpenseMonthStatus } from "@/common/enums";
import { User } from "@/users/entities/user.entity";

import { MonthExpenseStatusEntity } from "./entities/month-expense-status.entity";
import { MonthExpenseStatusService } from "./month-expense-status.service";

@Resolver(() => MonthExpenseStatusEntity)
export class MonthExpenseStatusResolver {
  constructor(private readonly svc: MonthExpenseStatusService) {}

  @Query(() => [MonthExpenseStatusEntity], { name: "monthExpenseStatuses" })
  list(@CurrentUser() user: User, @Args("monthKey") monthKey: string): Promise<MonthExpenseStatusEntity[]> {
    return this.svc.list(user, monthKey);
  }

  @Mutation(() => MonthExpenseStatusEntity)
  setExpenseStatus(
    @CurrentUser() user: User,
    @Args("expenseUuid", { type: () => ID }) expenseUuid: string,
    @Args("monthKey") monthKey: string,
    @Args("status", { type: () => ExpenseMonthStatus }) status: ExpenseMonthStatus,
  ): Promise<MonthExpenseStatusEntity> {
    return this.svc.set(user, expenseUuid, monthKey, status);
  }
}
