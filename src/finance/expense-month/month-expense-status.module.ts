import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FixedExpensesModule } from '@/finance/fixed-expense/fixed-expenses.module';

import { MonthExpenseStatusEntity } from './entities/month-expense-status.entity';
import { ExpenseMonthRepository } from './expense-month.repository';
import { MonthExpenseStatusResolver } from './month-expense-status.resolver';
import { MonthExpenseStatusService } from './month-expense-status.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonthExpenseStatusEntity]),
    FixedExpensesModule,
  ],
  providers: [
    MonthExpenseStatusResolver,
    MonthExpenseStatusService,
    ExpenseMonthRepository,
  ],
  exports: [MonthExpenseStatusService, ExpenseMonthRepository],
})
export class MonthExpenseStatusModule {}
