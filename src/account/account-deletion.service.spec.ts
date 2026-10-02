import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { DataSource, EntityManager } from 'typeorm';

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

import { AccountDeletionService } from './account-deletion.service';
import { isDeleteConfirmationValid } from './account-deletion.helpers';

const PASSWORD = 'password123';

/** Servicio de dominio falso: anota en `calls` cuando borra y con que manager. */
const buildEraser = (name: string, calls: string[]) => ({
  deleteAllForUser: jest.fn(
    async (_userId: number, _manager: EntityManager) => {
      calls.push(name);
    },
  ),
});

describe('isDeleteConfirmationValid', () => {
  it.each(['ELIMINAR', 'eliminar', '  Eliminar  ', '\tELIMINAR\n'])(
    'acepta %j',
    (confirmation) => {
      expect(isDeleteConfirmationValid(confirmation)).toBe(true);
    },
  );

  it.each(['', 'BORRAR', 'ELIMINA', 'ELIMINAR YA', 'E L I M I N A R'])(
    'rechaza %j',
    (confirmation) => {
      expect(isDeleteConfirmationValid(confirmation)).toBe(false);
    },
  );
});

describe('AccountDeletionService', () => {
  let service: AccountDeletionService;
  let calls: string[];

  const manager = { name: 'tx-manager' } as unknown as EntityManager;
  const dataSource = {
    transaction: jest.fn(async <T>(work: (tx: EntityManager) => Promise<T>) =>
      work(manager),
    ),
  };
  const locks = {
    lockUser: jest.fn(async () => {
      calls.push('lock');
    }),
  };

  const passwordUser = {
    id: 9,
    uuid: 'user-9',
    hasPassword: true,
    passwordHash: bcrypt.hashSync(PASSWORD, 4),
  } as User;
  const socialUser = { ...passwordUser, hasPassword: false } as User;

  const erasersByToken: Array<[unknown, string]> = [
    [TransactionsService, 'transactions'],
    [GoalService, 'goals'],
    [HistoryGoalsService, 'history_goals'],
    [AnalyticsGoalsService, 'analytics_goals'],
    [MonthExpenseStatusService, 'month_expense_status'],
    [MonthIncomeStatusService, 'month_income_status'],
    [FixedExpensesService, 'fixed_expenses'],
    [IncomesService, 'incomes'],
    [OneOffMovementsService, 'one_off_movements'],
    [OpeningBalanceService, 'finance_opening_balance'],
    [HistoryFinanceService, 'history_finance'],
    [AnalyticsFinanceService, 'analytics_finance'],
    [UserAchievementsService, 'user_achievements'],
    [PushNotificationsService, 'push_tokens'],
    [RemindersService, 'reminders'],
    [LegalConsentService, 'legal_consents'],
    [UsersConfigService, 'users_config'],
    [UsersService, 'users'],
  ];

  beforeEach(async () => {
    jest.clearAllMocks();
    calls = [];

    // AuthService real para el chequeo de contrasena (mismos errores que
    // changePassword); solo se sustituye su borrado de refresh tokens.
    const auth = Object.create(AuthService.prototype) as AuthService;
    auth.deleteAllForUser = buildEraser(
      'refresh_tokens',
      calls,
    ).deleteAllForUser;

    const moduleRef = await Test.createTestingModule({
      providers: [
        AccountDeletionService,
        { provide: DataSource, useValue: dataSource },
        { provide: MoneyFlowRepository, useValue: locks },
        { provide: AuthService, useValue: auth },
        ...erasersByToken.map(([token, name]) => ({
          provide: token as never,
          useValue: buildEraser(name, calls),
        })),
      ],
    }).compile();
    service = moduleRef.get(AccountDeletionService);
  });

  const codeOf = async (attempt: Promise<unknown>): Promise<string> => {
    const error = await attempt.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BadRequestException);
    const body = (error as BadRequestException).getResponse();
    return typeof body === 'object' && body !== null && 'code' in body
      ? String((body as { code: unknown }).code)
      : (error as BadRequestException).message;
  };

  it('con la confirmacion y la contrasena correctas borra todo en UNA transaccion, con el lock primero y el usuario al final', async () => {
    const result = await service.deleteMyAccount(passwordUser, {
      password: PASSWORD,
      confirmation: ' eliminar ',
    });

    expect(result.status).toBe('ok');
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(locks.lockUser).toHaveBeenCalledWith(passwordUser.id, manager);
    expect(calls[0]).toBe('lock');
    expect(calls[calls.length - 1]).toBe('users');
    expect(calls.slice(1).sort()).toEqual(
      [...erasersByToken.map(([, name]) => name), 'refresh_tokens'].sort(),
    );
    // Hijos antes que padres.
    expect(calls.indexOf('transactions')).toBeLessThan(calls.indexOf('goals'));
    expect(calls.indexOf('month_expense_status')).toBeLessThan(
      calls.indexOf('fixed_expenses'),
    );
    expect(calls.indexOf('month_income_status')).toBeLessThan(
      calls.indexOf('incomes'),
    );
  });

  it('pasa a cada dominio el id del usuario y el MISMO manager de la transaccion', async () => {
    const goals = { deleteAllForUser: jest.fn() };
    const moduleRef = await Test.createTestingModule({
      providers: [
        AccountDeletionService,
        { provide: DataSource, useValue: dataSource },
        { provide: MoneyFlowRepository, useValue: locks },
        {
          provide: AuthService,
          useValue: {
            assertCurrentPassword: jest.fn(),
            deleteAllForUser: jest.fn(),
          },
        },
        ...erasersByToken.map(([token]) => ({
          provide: token as never,
          useValue:
            token === GoalService ? goals : { deleteAllForUser: jest.fn() },
        })),
      ],
    }).compile();

    await moduleRef
      .get(AccountDeletionService)
      .deleteMyAccount(socialUser, { confirmation: 'ELIMINAR' });

    expect(goals.deleteAllForUser).toHaveBeenCalledWith(socialUser.id, manager);
  });

  it('rechaza una confirmacion distinta de ELIMINAR con DELETE_CONFIRMATION_INVALID sin tocar nada', async () => {
    expect(
      await codeOf(
        service.deleteMyAccount(passwordUser, {
          password: PASSWORD,
          confirmation: 'BORRAR',
        }),
      ),
    ).toBe('DELETE_CONFIRMATION_INVALID');
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('una cuenta con contrasena la exige: sin ella falla como changePassword', async () => {
    expect(
      await codeOf(
        service.deleteMyAccount(passwordUser, { confirmation: 'ELIMINAR' }),
      ),
    ).toBe('Current password required');
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('una contrasena incorrecta falla con el mismo error que changePassword', async () => {
    expect(
      await codeOf(
        service.deleteMyAccount(passwordUser, {
          password: 'otra-cosa',
          confirmation: 'ELIMINAR',
        }),
      ),
    ).toBe('Current password incorrect');
    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
  });

  it('una cuenta solo social se borra con la confirmacion, sin contrasena', async () => {
    const result = await service.deleteMyAccount(socialUser, {
      confirmation: 'Eliminar',
    });

    expect(result.status).toBe('ok');
    expect(calls).toContain('users');
  });

  it('si un borrado falla la transaccion lo propaga (rollback) y no responde ok', async () => {
    dataSource.transaction.mockImplementationOnce(async () => {
      throw new Error('fallo en medio');
    });

    await expect(
      service.deleteMyAccount(socialUser, { confirmation: 'ELIMINAR' }),
    ).rejects.toThrow('fallo en medio');
  });
});
