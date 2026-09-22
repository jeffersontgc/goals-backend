import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';

import { UserAchievement } from './entities/user-achievement.entity';
import { UserAchievementsService } from './user-achievements.service';

@Resolver(() => UserAchievement)
export class UserAchievementsResolver {
  constructor(private readonly svc: UserAchievementsService) {}

  @Query(() => [UserAchievement], { name: 'myAchievements' })
  mine(@CurrentUser() user: User): Promise<UserAchievement[]> {
    return this.svc.list(user.id);
  }

  @Mutation(() => UserAchievement)
  unlockAchievement(
    @CurrentUser() user: User,
    @Args('code') code: string,
  ): Promise<UserAchievement> {
    return this.svc.unlock(user.id, code);
  }
}
