import { Module } from '@nestjs/common';

import { MonthExpenseStatusModule } from '@/finance/expense-month/month-expense-status.module';
import { MonthIncomeStatusModule } from '@/finance/income-month/month-income-status.module';
import { OneOffMovementsModule } from '@/finance/one-off/one-off-movements.module';
import { OpeningBalanceModule } from '@/finance/opening-balance/opening-balance.module';

import { FinanceBalanceReader } from './finance-balance.reader';

@Module({
  imports: [
    MonthIncomeStatusModule,
    MonthExpenseStatusModule,
    OpeningBalanceModule,
    OneOffMovementsModule,
  ],
  providers: [FinanceBalanceReader],
  exports: [FinanceBalanceReader],
})
export class FinanceBalanceModule {}
