import { ForbiddenException } from "@nestjs/common";
import { Args, Mutation, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

import { AnalyticsGoalsService } from "./analytics-goals.service";
import { AnalyticsReconcileService } from "./analytics-reconcile.service";
import { AnalyticsGoals } from "./entities/analytics-goal.entity";

@Resolver(() => AnalyticsGoals)
export class AnalyticsGoalsResolver {
  constructor(
    private readonly svc: AnalyticsGoalsService,
    private readonly reconcile: AnalyticsReconcileService,
  ) {}

  private currentYm(): string {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  }

  @Query(() => AnalyticsGoals, { name: "analyticsGoals", nullable: true })
  one(
    @CurrentUser() user: User,
    @Args("yearMonth", { nullable: true }) yearMonth?: string,
  ): Promise<AnalyticsGoals | null> {
    return this.svc.findOne(user.id, yearMonth ?? this.currentYm());
  }

  @Query(() => [AnalyticsGoals], { name: "analyticsGoalsRange" })
  range(
    @CurrentUser() user: User,
    @Args("from") from: string,
    @Args("to") to: string,
  ): Promise<AnalyticsGoals[]> {
    return this.svc.range(user.id, from, to);
  }

  @Mutation(() => SuccessResponse)
  async rebuildAnalytics(
    @CurrentUser() _user: User,
    @Args("yearMonth") yearMonth: string,
  ): Promise<SuccessResponse> {
    if (process.env.NODE_ENV === "production") {
      throw new ForbiddenException();
    }
    await this.reconcile.rebuild(yearMonth);
    return { status: "ok", message: `Rebuilt ${yearMonth}` };
  }
}
