import { Args, ID, Mutation, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { IncomeMonthStatus } from "@/common/enums";
import { User } from "@/users/entities/user.entity";

import { MonthIncomeStatusEntity } from "./entities/month-income-status.entity";
import { MonthIncomeStatusService } from "./month-income-status.service";

@Resolver(() => MonthIncomeStatusEntity)
export class MonthIncomeStatusResolver {
  constructor(private readonly svc: MonthIncomeStatusService) {}

  @Query(() => [MonthIncomeStatusEntity], { name: "monthIncomeStatuses" })
  list(@CurrentUser() user: User, @Args("monthKey") monthKey: string): Promise<MonthIncomeStatusEntity[]> {
    return this.svc.list(user, monthKey);
  }

  @Mutation(() => MonthIncomeStatusEntity)
  setIncomeStatus(
    @CurrentUser() user: User,
    @Args("incomeUuid", { type: () => ID }) incomeUuid: string,
    @Args("monthKey") monthKey: string,
    @Args("status", { type: () => IncomeMonthStatus }) status: IncomeMonthStatus,
  ): Promise<MonthIncomeStatusEntity> {
    return this.svc.set(user, incomeUuid, monthKey, status);
  }
}
