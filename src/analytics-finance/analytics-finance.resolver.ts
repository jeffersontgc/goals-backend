import { Args, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { User } from "@/users/entities/user.entity";

import { AnalyticsFinanceService } from "./analytics-finance.service";
import { AnalyticsFinance } from "./entities/analytics-finance.entity";

@Resolver(() => AnalyticsFinance)
export class AnalyticsFinanceResolver {
  constructor(private readonly svc: AnalyticsFinanceService) {}

  private currentYm(): string {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  }

  @Query(() => AnalyticsFinance, { name: "analyticsFinance", nullable: true })
  one(
    @CurrentUser() user: User,
    @Args("yearMonth", { nullable: true }) yearMonth?: string,
  ): Promise<AnalyticsFinance | null> {
    return this.svc.findOne(user.id, yearMonth ?? this.currentYm());
  }

  @Query(() => [AnalyticsFinance], { name: "analyticsFinanceRange" })
  range(
    @CurrentUser() user: User,
    @Args("from") from: string,
    @Args("to") to: string,
  ): Promise<AnalyticsFinance[]> {
    return this.svc.range(user.id, from, to);
  }
}
