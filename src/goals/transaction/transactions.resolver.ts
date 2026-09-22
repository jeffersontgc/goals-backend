import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { SuccessResponse } from '@/common/types/success-response.type';
import { User } from '@/core/users/entities/user.entity';

import { CreateGoalTransactionInput } from './dto/create-transaction.input';
import { Transaction } from './entities/transaction.entity';
import { TransactionsService } from './transactions.service';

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

  @Mutation(() => Transaction)
  createGoalTransaction(
    @CurrentUser() user: User,
    @Args('input') input: CreateGoalTransactionInput,
  ): Promise<Transaction> {
    return this.tx.add(user, input);
  }

  @Mutation(() => SuccessResponse)
  deleteGoalTransaction(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.tx.deleteOne(user, uuid);
  }
}
