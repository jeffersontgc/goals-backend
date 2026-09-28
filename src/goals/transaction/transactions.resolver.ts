import { Args, ID, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { Transaction } from './entities/transaction.entity';
import { TransactionsService } from './transactions.service';

/**
 * Solo lectura. createGoalTransaction y deleteGoalTransaction viven en
 * MoneyFlowResolver: toda escritura que mueve dinero de una meta pasa por el
 * balance y por el lock del usuario.
 */
@Resolver(() => Transaction)
export class TransactionsResolver {
  constructor(private readonly tx: TransactionsService) {}

  @Query(() => [Transaction], { name: 'goalTransactions' })
  list(
    @CurrentUser() user: User,
    @Args('goalUuid', { type: () => ID, nullable: true }) goalUuid?: string,
  ): Promise<Transaction[]> {
    return this.tx.list(user, goalUuid ?? undefined);
  }
}
