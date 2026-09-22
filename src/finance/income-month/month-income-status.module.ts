import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { IncomesModule } from '@/finance/income/incomes.module';

import { MonthIncomeStatusEntity } from './entities/month-income-status.entity';
import { IncomeMonthRepository } from './income-month.repository';
import { MonthIncomeStatusResolver } from './month-income-status.resolver';
import { MonthIncomeStatusService } from './month-income-status.service';

@Module({
  imports: [TypeOrmModule.forFeature([MonthIncomeStatusEntity]), IncomesModule],
  providers: [
    MonthIncomeStatusResolver,
    MonthIncomeStatusService,
    IncomeMonthRepository,
  ],
  exports: [MonthIncomeStatusService, IncomeMonthRepository],
})
export class MonthIncomeStatusModule {}
