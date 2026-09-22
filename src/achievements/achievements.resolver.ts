import { Query, Resolver } from '@nestjs/graphql';

import { Public } from '@/core/auth/decorators/public.decorator';

import { AchievementsService } from './achievements.service';
import { Achievement } from './entities/achievement.entity';

@Resolver(() => Achievement)
export class AchievementsResolver {
  constructor(private readonly svc: AchievementsService) {}

  @Public()
  @Query(() => [Achievement], { name: 'achievements' })
  list(): Promise<Achievement[]> {
    return this.svc.list();
  }
}
