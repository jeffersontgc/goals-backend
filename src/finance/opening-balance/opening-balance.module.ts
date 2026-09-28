import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FinanceOpeningBalance } from './entities/finance-opening-balance.entity';
import { OpeningBalanceRepository } from './opening-balance.repository';
import { OpeningBalanceResolver } from './opening-balance.resolver';
import { OpeningBalanceService } from './opening-balance.service';

@Module({
  imports: [TypeOrmModule.forFeature([FinanceOpeningBalance])],
  providers: [
    OpeningBalanceResolver,
    OpeningBalanceService,
    OpeningBalanceRepository,
  ],
  exports: [OpeningBalanceService, OpeningBalanceRepository],
})
export class OpeningBalanceModule {}
