import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { codedError } from '@/common/errors/coded-error';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { AuthService } from '@/core/auth/services/auth.service';
import { LegalConsentService } from '@/core/legal/legal-consent.service';
import { UsersConfigService } from '@/core/users-config/users-config.service';
import { User } from '@/core/users/entities/user.entity';
import { UsersService } from '@/core/users/users.service';
import { AnalyticsFinanceService } from '@/finance/analytics/analytics-finance.service';
import { MonthExpenseStatusService } from '@/finance/expense-month/month-expense-status.service';
import { FixedExpensesService } from '@/finance/fixed-expense/fixed-expenses.service';
import { HistoryFinanceService } from '@/finance/history/history-finance.service';
import { MonthIncomeStatusService } from '@/finance/income-month/month-income-status.service';
import { IncomesService } from '@/finance/income/incomes.service';
import { OneOffMovementsService } from '@/finance/one-off/one-off-movements.service';
import { OpeningBalanceService } from '@/finance/opening-balance/opening-balance.service';
import { AnalyticsGoalsService } from '@/goals/analytics/analytics-goals.service';
import { GoalService } from '@/goals/goal/goal.service';
import { HistoryGoalsService } from '@/goals/history/history-goals.service';
import { TransactionsService } from '@/goals/transaction/transactions.service';
import { MoneyFlowRepository } from '@/money-flow/money-flow.repository';
import { PushNotificationsService } from '@/push-notifications/push-notifications.service';
import { RemindersService } from '@/reminders/reminders.service';
import { UserAchievementsService } from '@/user-achievements/user-achievements.service';

import { isDeleteConfirmationValid } from './account-deletion.helpers';
import { ACCOUNT_ERROR_CODES } from './account.errors';
import { DeleteMyAccountInput } from './dto/delete-my-account.input';
import { UserDataEraser } from './types/user-data-eraser.type';

/**
 * Borrado de cuenta (derecho de cancelacion ARCO; Apple 5.1.1(v) / Google
 * Play). Borrado FISICO de todo lo del usuario, tambien lo borrado logicamente.
 *
 * Inyecta un servicio por tabla a proposito: el borrado tiene que ser UNA
 * transaccion sobre un solo EntityManager, y un evento no puede compartirla.
 * Cada dominio borra lo suyo con `deleteAllForUser`; aqui solo se ordena.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);
  /** Hijos antes que padres; la fila del usuario al final. */
  private readonly erasers: readonly UserDataEraser[];

  constructor(
    private readonly dataSource: DataSource,
    private readonly locks: MoneyFlowRepository,
    private readonly auth: AuthService,
    transactions: TransactionsService,
    goals: GoalService,
    historyGoals: HistoryGoalsService,
    analyticsGoals: AnalyticsGoalsService,
    monthExpenseStatus: MonthExpenseStatusService,
    monthIncomeStatus: MonthIncomeStatusService,
    fixedExpenses: FixedExpensesService,
    incomes: IncomesService,
    oneOffMovements: OneOffMovementsService,
    openingBalance: OpeningBalanceService,
    historyFinance: HistoryFinanceService,
    analyticsFinance: AnalyticsFinanceService,
    userAchievements: UserAchievementsService,
    pushNotifications: PushNotificationsService,
    reminders: RemindersService,
    legal: LegalConsentService,
    usersConfig: UsersConfigService,
    users: UsersService,
  ) {
    this.erasers = [
      transactions,
      goals,
      historyGoals,
      analyticsGoals,
      monthExpenseStatus,
      monthIncomeStatus,
      fixedExpenses,
      incomes,
      oneOffMovements,
      openingBalance,
      historyFinance,
      analyticsFinance,
      userAchievements,
      pushNotifications,
      reminders,
      auth,
      legal,
      usersConfig,
      users,
    ];
  }

  async deleteMyAccount(
    user: User,
    input: DeleteMyAccountInput,
  ): Promise<SuccessResponse> {
    if (!isDeleteConfirmationValid(input.confirmation)) {
      throw new BadRequestException(
        codedError(
          ACCOUNT_ERROR_CODES.DELETE_CONFIRMATION_INVALID,
          'Escribe ELIMINAR para confirmar',
        ),
      );
    }
    await this.auth.assertCurrentPassword(user, input.password);

    await this.dataSource.transaction(async (manager) => {
      // Mismo lock que los movimientos de dinero: no se borra a mitad de un abono.
      await this.locks.lockUser(user.id, manager);
      for (const eraser of this.erasers) {
        await eraser.deleteAllForUser(user.id, manager);
      }
    });

    // Solo el id interno: ni correo ni nombre.
    this.logger.log(`cuenta ${user.id} eliminada`);
    return ok();
  }
}
