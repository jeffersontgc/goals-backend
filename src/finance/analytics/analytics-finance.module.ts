import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { UsersModule } from '@/core/users/users.module';
import { MonthExpenseStatusModule } from '@/finance/expense-month/month-expense-status.module';
import { MonthIncomeStatusModule } from '@/finance/income-month/month-income-status.module';
import { OneOffMovementsModule } from '@/finance/one-off/one-off-movements.module';

import { AnalyticsFinanceListener } from './analytics-finance.listener';
import { AnalyticsFinanceRepository } from './analytics-finance.repository';
import { AnalyticsFinanceResolver } from './analytics-finance.resolver';
import { AnalyticsFinanceService } from './analytics-finance.service';
import { FinanceAnalyticsReconcileService } from './analytics-reconcile.service';
import { AnalyticsFinance } from './entities/analytics-finance.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([AnalyticsFinance]),
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
    OneOffMovementsModule,
    UsersModule,
  ],
  providers: [
    AnalyticsFinanceResolver,
    AnalyticsFinanceService,
    AnalyticsFinanceRepository,
    AnalyticsFinanceListener,
    FinanceAnalyticsReconcileService,
  ],
  exports: [AnalyticsFinanceService, FinanceAnalyticsReconcileService],
})
export class AnalyticsFinanceModule {}
