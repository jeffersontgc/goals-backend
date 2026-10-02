import { Module } from '@nestjs/common';

import { MonthExpenseStatusModule } from '@/finance/expense-month/month-expense-status.module';
import { FixedExpensesModule } from '@/finance/fixed-expense/fixed-expenses.module';
import { MonthIncomeStatusModule } from '@/finance/income-month/month-income-status.module';
import { IncomesModule } from '@/finance/income/incomes.module';

import { FinanceReminderReader } from './finance-reminder.reader';

@Module({
  imports: [
    FixedExpensesModule,
    IncomesModule,
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
  ],
  providers: [FinanceReminderReader],
  exports: [FinanceReminderReader],
})
export class FinanceReminderReaderModule {}
