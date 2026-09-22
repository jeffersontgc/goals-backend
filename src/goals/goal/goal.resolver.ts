import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { SuccessResponse } from '@/common/types/success-response.type';
import { User } from '@/core/users/entities/user.entity';

import { CreateGoalInput } from './dto/create-goal.input';
import { GoalFilter } from './dto/goal-filter.input';
import { UpdateGoalInput } from './dto/update-goal.input';
import { Goal } from './entities/goal.entity';
import { GoalService } from './goal.service';

@Resolver(() => Goal)
export class GoalsResolver {
  constructor(private readonly goals: GoalService) {}

  @Query(() => [Goal], { name: 'goals' })
  list(
    @CurrentUser() user: User,
    @Args('filter', { nullable: true }) filter?: GoalFilter,
  ): Promise<Goal[]> {
    return this.goals.list(user, filter);
  }

  @Query(() => Goal, { name: 'goal', nullable: true })
  one(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
  ): Promise<Goal> {
    return this.goals.findOne(user, uuid);
  }

  @Mutation(() => Goal)
  createGoal(
    @CurrentUser() user: User,
    @Args('input') input: CreateGoalInput,
  ): Promise<Goal> {
    return this.goals.create(user, input);
  }

  @Mutation(() => Goal)
  updateGoal(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
    @Args('input') input: UpdateGoalInput,
  ): Promise<Goal> {
    return this.goals.update(user, uuid, input);
  }

  @Mutation(() => SuccessResponse)
  deleteGoal(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.goals.remove(user, uuid);
  }
}
