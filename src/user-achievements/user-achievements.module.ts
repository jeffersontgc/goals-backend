import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { AchievementsModule } from "@/achievements/achievements.module";

import { UserAchievement } from "./entities/user-achievement.entity";
import { UserAchievementsResolver } from "./user-achievements.resolver";
import { UserAchievementsService } from "./user-achievements.service";

@Module({
  imports: [TypeOrmModule.forFeature([UserAchievement]), AchievementsModule],
  providers: [UserAchievementsResolver, UserAchievementsService],
  exports: [UserAchievementsService],
})
export class UserAchievementsModule {}
