import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { AchievementsResolver } from "./achievements.resolver";
import { AchievementsService } from "./achievements.service";
import { Achievement } from "./entities/achievement.entity";

@Module({
  imports: [TypeOrmModule.forFeature([Achievement])],
  providers: [AchievementsResolver, AchievementsService],
  exports: [AchievementsService, TypeOrmModule],
})
export class AchievementsModule {}
