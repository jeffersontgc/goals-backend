import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Goal } from './entities/goal.entity';
import { GoalRepository } from './goal.repository';
import { GoalsResolver } from './goal.resolver';
import { GoalService } from './goal.service';

@Module({
  imports: [TypeOrmModule.forFeature([Goal])],
  providers: [GoalsResolver, GoalService, GoalRepository],
  exports: [GoalService, GoalRepository, TypeOrmModule],
})
export class GoalModule {}
