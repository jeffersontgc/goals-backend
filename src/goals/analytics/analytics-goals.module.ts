import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AnalyticsGoalsListener } from './analytics-goals.listener';
import { AnalyticsGoalsRepository } from './analytics-goals.repository';
import { AnalyticsGoalsResolver } from './analytics-goals.resolver';
import { AnalyticsGoalsService } from './analytics-goals.service';
import { GoalsAnalyticsReconcileService } from './analytics-reconcile.service';
import { AnalyticsGoals } from './entities/analytics-goal.entity';

@Module({
  imports: [TypeOrmModule.forFeature([AnalyticsGoals])],
  providers: [
    AnalyticsGoalsResolver,
    AnalyticsGoalsService,
    AnalyticsGoalsRepository,
    AnalyticsGoalsListener,
    GoalsAnalyticsReconcileService,
  ],
  exports: [AnalyticsGoalsService, GoalsAnalyticsReconcileService],
})
export class AnalyticsGoalsModule {}
