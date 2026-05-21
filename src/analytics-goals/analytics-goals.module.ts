import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { AnalyticsGoalsListener } from "./analytics-goals.listener";
import { AnalyticsGoalsResolver } from "./analytics-goals.resolver";
import { AnalyticsGoalsService } from "./analytics-goals.service";
import { AnalyticsReconcileService } from "./analytics-reconcile.service";
import { AnalyticsGoals } from "./entities/analytics-goal.entity";

@Module({
  imports: [TypeOrmModule.forFeature([AnalyticsGoals])],
  providers: [
    AnalyticsGoalsResolver,
    AnalyticsGoalsService,
    AnalyticsGoalsListener,
    AnalyticsReconcileService,
  ],
  exports: [AnalyticsGoalsService, AnalyticsReconcileService],
})
export class AnalyticsGoalsModule {}
