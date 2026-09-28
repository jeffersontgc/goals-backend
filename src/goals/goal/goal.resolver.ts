import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { GoalFilter } from './dto/goal-filter.input';
import { UpdateGoalInput } from './dto/update-goal.input';
import { Goal } from './entities/goal.entity';
import { GoalService } from './goal.service';

/**
 * createGoal y deleteGoal viven en MoneyFlowResolver: crear con ahorro previo y
 * borrar (que devuelve lo ahorrado al balance) mueven dinero de la meta.
 */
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
  updateGoal(
    @CurrentUser() user: User,
    @Args('uuid', { type: () => ID }) uuid: string,
    @Args('input') input: UpdateGoalInput,
  ): Promise<Goal> {
    return this.goals.update(user, uuid, input);
  }
}
