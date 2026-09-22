import { Module } from '@nestjs/common';

import { AnalyticsFinanceModule } from './analytics/analytics-finance.module';
import { MonthExpenseStatusModule } from './expense-month/month-expense-status.module';
import { FixedExpensesModule } from './fixed-expense/fixed-expenses.module';
import { HistoryFinanceModule } from './history/history-finance.module';
import { MonthIncomeStatusModule } from './income-month/month-income-status.module';
import { IncomesModule } from './income/incomes.module';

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
  ],
  exports: [
    FixedExpensesModule,
    IncomesModule,
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
    HistoryFinanceModule,
    AnalyticsFinanceModule,
  ],
})
export class FinanceModule {}
