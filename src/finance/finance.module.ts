import { Module } from '@nestjs/common';

import { AnalyticsFinanceModule } from './analytics/analytics-finance.module';
import { FinanceBalanceModule } from './balance/finance-balance.module';
import { MonthExpenseStatusModule } from './expense-month/month-expense-status.module';
import { FixedExpensesModule } from './fixed-expense/fixed-expenses.module';
import { HistoryFinanceModule } from './history/history-finance.module';
import { MonthIncomeStatusModule } from './income-month/month-income-status.module';
import { IncomesModule } from './income/incomes.module';
import { OneOffMovementsModule } from './one-off/one-off-movements.module';
import { OpeningBalanceModule } from './opening-balance/opening-balance.module';
import { FinanceReminderReaderModule } from './reminders-reader/finance-reminder-reader.module';

/**
 * Modulo Finanzas. Unico punto de entrada del dominio: AppModule importa esto y
 * nada mas del dominio. No importa nada de src/goals.
 */
@Module({
  imports: [
    FixedExpensesModule,
    IncomesModule,
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
    HistoryFinanceModule,
    AnalyticsFinanceModule,
    FinanceBalanceModule,
    OpeningBalanceModule,
    OneOffMovementsModule,
    FinanceReminderReaderModule,
  ],
  exports: [
    FixedExpensesModule,
    IncomesModule,
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
    HistoryFinanceModule,
    AnalyticsFinanceModule,
    FinanceBalanceModule,
    OpeningBalanceModule,
    OneOffMovementsModule,
    FinanceReminderReaderModule,
  ],
})
export class FinanceModule {}
