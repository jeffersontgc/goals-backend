import { Args, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { OffsetPaginationInput } from "@/common/dto/offset-pagination.input";
import { User } from "@/users/entities/user.entity";

import { HistoryGoalsFilter } from "./dto/history-goals-filter.input";
import { HistoryGoalsService } from "./history-goals.service";
import { HistoryGoalsConnection } from "./types/history-goals-connection.type";

@Resolver()
export class HistoryGoalsResolver {
  constructor(private readonly svc: HistoryGoalsService) {}

  @Query(() => HistoryGoalsConnection, { name: "historyGoals" })
  historyGoals(
    @CurrentUser() user: User,
    @Args("filter", { nullable: true }) filter?: HistoryGoalsFilter,
    @Args("pagination", { nullable: true }) pagination?: OffsetPaginationInput,
  ): Promise<HistoryGoalsConnection> {
    return this.svc.list(user.id, filter, pagination);
  }
}
