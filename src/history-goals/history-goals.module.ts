import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { HistoryGoalsEntry } from "./entities/history-goal.entity";
import { HistoryGoalsListener } from "./history-goals.listener";
import { HistoryGoalsResolver } from "./history-goals.resolver";
import { HistoryGoalsService } from "./history-goals.service";

@Module({
  imports: [TypeOrmModule.forFeature([HistoryGoalsEntry])],
  providers: [HistoryGoalsResolver, HistoryGoalsService, HistoryGoalsListener],
  exports: [HistoryGoalsService],
})
export class HistoryGoalsModule {}
