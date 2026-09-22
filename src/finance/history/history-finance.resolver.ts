import { Args, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { CursorPaginationInput } from '@/common/dto/cursor-pagination.input';
import { User } from '@/core/users/entities/user.entity';

import { HistoryFinanceFilter } from './dto/history-finance-filter.input';
import { HistoryFinanceService } from './history-finance.service';
import { HistoryFinanceConnection } from './types/history-finance-connection.type';

@Resolver()
export class HistoryFinanceResolver {
  constructor(private readonly svc: HistoryFinanceService) {}

  @Query(() => HistoryFinanceConnection, { name: 'financeHistory' })
  historyFinance(
    @CurrentUser() user: User,
    @Args('filter', { nullable: true }) filter?: HistoryFinanceFilter,
    @Args('pagination', { nullable: true }) pagination?: CursorPaginationInput,
  ): Promise<HistoryFinanceConnection> {
    return this.svc.list(user.id, filter, pagination);
  }
}
