import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { HistoryFinanceEntry } from "./entities/history-finance.entity";
import { HistoryFinanceListener } from "./history-finance.listener";
import { HistoryFinanceResolver } from "./history-finance.resolver";
import { HistoryFinanceService } from "./history-finance.service";

@Module({
  imports: [TypeOrmModule.forFeature([HistoryFinanceEntry])],
  providers: [HistoryFinanceResolver, HistoryFinanceService, HistoryFinanceListener],
  exports: [HistoryFinanceService],
})
export class HistoryFinanceModule {}
