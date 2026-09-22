import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HistoryFinanceEntry } from './entities/history-finance.entity';
import { HistoryFinanceListener } from './history-finance.listener';
import { HistoryFinanceRepository } from './history-finance.repository';
import { HistoryFinanceResolver } from './history-finance.resolver';
import { HistoryFinanceService } from './history-finance.service';

@Module({
  imports: [TypeOrmModule.forFeature([HistoryFinanceEntry])],
  providers: [
    HistoryFinanceResolver,
    HistoryFinanceService,
    HistoryFinanceRepository,
    HistoryFinanceListener,
  ],
  exports: [HistoryFinanceService],
})
export class HistoryFinanceModule {}
