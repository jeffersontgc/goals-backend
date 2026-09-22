import { Module } from '@nestjs/common';

import { AnalyticsGoalsModule } from './analytics/analytics-goals.module';
import { GoalModule } from './goal/goal.module';
import { HistoryGoalsModule } from './history/history-goals.module';
import { TransactionsModule } from './transaction/transactions.module';

/**
 * Modulo Metas. Unico punto de entrada del dominio: AppModule importa esto y
 * nada mas del dominio. No importa nada de src/finance.
 */
@Module({
  imports: [
    GoalModule,
    TransactionsModule,
    HistoryGoalsModule,
    AnalyticsGoalsModule,
  ],
  exports: [
    GoalModule,
    TransactionsModule,
    HistoryGoalsModule,
    AnalyticsGoalsModule,
  ],
})
export class GoalsModule {}
