import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HistoryGoalsEntry } from './entities/history-goal.entity';
import { HistoryGoalsListener } from './history-goals.listener';
import { HistoryGoalsRepository } from './history-goals.repository';
import { HistoryGoalsResolver } from './history-goals.resolver';
import { HistoryGoalsService } from './history-goals.service';

@Module({
  imports: [TypeOrmModule.forFeature([HistoryGoalsEntry])],
  providers: [
    HistoryGoalsResolver,
    HistoryGoalsService,
    HistoryGoalsRepository,
    HistoryGoalsListener,
  ],
  exports: [HistoryGoalsService],
})
export class HistoryGoalsModule {}
