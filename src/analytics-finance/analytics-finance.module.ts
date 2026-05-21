import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { AnalyticsFinanceListener } from "./analytics-finance.listener";
import { AnalyticsFinanceResolver } from "./analytics-finance.resolver";
import { AnalyticsFinanceService } from "./analytics-finance.service";
import { AnalyticsFinance } from "./entities/analytics-finance.entity";

@Module({
  imports: [TypeOrmModule.forFeature([AnalyticsFinance])],
  providers: [
    AnalyticsFinanceResolver,
    AnalyticsFinanceService,
    AnalyticsFinanceListener,
  ],
  exports: [AnalyticsFinanceService],
})
export class AnalyticsFinanceModule {}
