import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { SuccessResponse } from '@/common/types/success-response.type';
import { User } from '@/core/users/entities/user.entity';
import { CreateGoalInput } from '@/goals/goal/dto/create-goal.input';
import { Goal } from '@/goals/goal/entities/goal.entity';
import { AddPriorSavingsInput } from '@/goals/transaction/dto/add-prior-savings.input';
import { CreateGoalTransactionInput } from '@/goals/transaction/dto/create-transaction.input';
import { Transaction } from '@/goals/transaction/entities/transaction.entity';

import { AvailableBalanceService } from './available-balance.service';
import { MoneyFlowService } from './money-flow.service';
import { AvailableBalance } from './types/available-balance.type';

/**
 * Toda mutacion que mueve dinero de una meta: abonos, retiros, ahorro previo,
 * crear la meta (con ahorro previo) y borrarla (lo que tenia vuelve al balance).
 */
@Resolver()
export class MoneyFlowResolver {
  constructor(
    private readonly moneyFlow: MoneyFlowService,
    private readonly balance: AvailableBalanceService,
  ) {}

  @Query(() => AvailableBalance)
  availableBalance(@CurrentUser() user: User): Promise<AvailableBalance> {
    return this.balance.getAvailableBalance(user.id);
  }

  @Mutation(() => Goal)
  createGoal(
    @CurrentUser() user: User,
    @Args('input') input: CreateGoalInput,
  ): Promise<Goal> {
    return this.moneyFlow.createGoal(user, input);
  }

  @Mutation(() => SuccessResponse)
  deleteGoal(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.moneyFlow.deleteGoal(user, uuid);
  }

  @Mutation(() => Transaction)
  createGoalTransaction(
    @CurrentUser() user: User,
    @Args('input') input: CreateGoalTransactionInput,
  ): Promise<Transaction> {
    return this.moneyFlow.createGoalTransaction(user, input);
  }

  @Mutation(() => Transaction)
  addPriorSavings(
    @CurrentUser() user: User,
    @Args('input') input: AddPriorSavingsInput,
  ): Promise<Transaction> {
    return this.moneyFlow.addPriorSavings(user, input);
  }

  @Mutation(() => SuccessResponse)
  deleteGoalTransaction(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.moneyFlow.deleteGoalTransaction(user, uuid);
  }
}
