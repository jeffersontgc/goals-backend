import { Module } from '@nestjs/common';

import { CoreModule } from '@/core/core.module';
import { FinanceModule } from '@/finance/finance.module';
import { GoalsModule } from '@/goals/goals.module';
import { MoneyFlowModule } from '@/money-flow/money-flow.module';
import { PushNotificationsModule } from '@/push-notifications/push-notifications.module';
import { RemindersModule } from '@/reminders/reminders.module';
import { UserAchievementsModule } from '@/user-achievements/user-achievements.module';

import { AccountDeletionService } from './account-deletion.service';
import { AccountResolver } from './account.resolver';

/**
 * Orquestador del borrado de cuenta. Depende de todos los dominios que guardan
 * datos del usuario; ninguno de ellos lo importa a el.
 */
@Module({
  imports: [
    CoreModule,
    GoalsModule,
    FinanceModule,
    MoneyFlowModule,
    PushNotificationsModule,
    RemindersModule,
    UserAchievementsModule,
  ],
  providers: [AccountResolver, AccountDeletionService],
})
export class AccountModule {}
