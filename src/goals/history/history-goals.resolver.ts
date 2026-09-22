import { Args, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { CursorPaginationInput } from '@/common/dto/cursor-pagination.input';
import { User } from '@/core/users/entities/user.entity';

import { HistoryGoalsFilter } from './dto/history-goals-filter.input';
import { HistoryGoalsService } from './history-goals.service';
import { HistoryGoalsConnection } from './types/history-goals-connection.type';

@Resolver()
export class HistoryGoalsResolver {
  constructor(private readonly svc: HistoryGoalsService) {}

  @Query(() => HistoryGoalsConnection, { name: 'goalsHistory' })
  historyGoals(
    @CurrentUser() user: User,
    @Args('filter', { nullable: true }) filter?: HistoryGoalsFilter,
    @Args('pagination', { nullable: true }) pagination?: CursorPaginationInput,
  ): Promise<HistoryGoalsConnection> {
    return this.svc.list(user.id, filter, pagination);
  }
}
