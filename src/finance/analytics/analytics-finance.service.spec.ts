import { Test } from '@nestjs/testing';

import { User } from '@/core/users/entities/user.entity';
import { ExpenseMonthRepository } from '@/finance/expense-month/expense-month.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';
import { OneOffMovementRepository } from '@/finance/one-off/one-off-movement.repository';

import { AnalyticsFinanceRepository } from './analytics-finance.repository';
import { AnalyticsFinanceService } from './analytics-finance.service';
import { toCategoryAmounts } from './entities/category-amount.type';

const user = { id: 7, timezone: 'UTC' } as User;

describe('AnalyticsFinanceService.forMonth', () => {
  let service: AnalyticsFinanceService;
  let repo: { findOne: jest.Mock };
  let expenseTotals: jest.Mock;
  let incomeTotals: jest.Mock;
  let oneOffTotals: jest.Mock;

  beforeEach(async () => {
    repo = { findOne: jest.fn().mockResolvedValue(null) };
    expenseTotals = jest.fn().mockResolvedValue([]);
    incomeTotals = jest.fn().mockResolvedValue([]);
    oneOffTotals = jest.fn().mockResolvedValue([]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        AnalyticsFinanceService,
        { provide: AnalyticsFinanceRepository, useValue: repo },
        {
          provide: ExpenseMonthRepository,
          useValue: { findMonthTotals: expenseTotals },
        },
        {
          provide: IncomeMonthRepository,
          useValue: { findMonthTotals: incomeTotals },
        },
        {
          provide: OneOffMovementRepository,
          useValue: { findMonthTotals: oneOffTotals },
        },
      ],
    }).compile();

    service = moduleRef.get(AnalyticsFinanceService);
  });

  it('suma en planned todo lo no omitido', async () => {
    expenseTotals.mockResolvedValue([
      { category: 'housing', status: 'paid', total: '500.00' },
      { category: 'food', status: 'pending', total: '200.00' },
      { category: 'entertainment', status: 'skipped', total: '40.00' },
    ]);

    const result = await service.forMonth(user, '2026-03');

    expect(result.totalExpensesPlanned).toBe('700.00');
    expect(result.totalExpensesSkipped).toBe('40.00');
    expect(result.totalExpensesPaid).toBe('500.00');
  });

  it('deja fuera del desglose por categoria lo omitido', async () => {
    expenseTotals.mockResolvedValue([
      { category: 'housing', status: 'paid', total: '500.00' },
      { category: 'entertainment', status: 'skipped', total: '40.00' },
    ]);

    const result = await service.forMonth(user, '2026-03');

    expect(result.expensesByCategory).toEqual({ housing: 500 });
  });

  it('suma los ingresos recibidos y calcula el flujo neto', async () => {
    expenseTotals.mockResolvedValue([
      { category: 'housing', status: 'paid', total: '500.00' },
    ]);
    incomeTotals.mockResolvedValue([
      { category: 'salary', status: 'received', total: '1200.00' },
      { category: 'freelance', status: 'pending', total: '300.00' },
    ]);

    const result = await service.forMonth(user, '2026-03');

    expect(result.totalIncomesPlanned).toBe('1500.00');
    expect(result.totalIncomesReceived).toBe('1200.00');
    expect(result.netCashFlow).toBe('700.00');
    expect(result.incomesByCategory).toEqual({ salary: 1200, freelance: 300 });
  });

  it('devuelve ceros cuando el mes no tiene nada', async () => {
    const result = await service.forMonth(user, '2026-03');

    expect(result.totalExpensesPlanned).toBe('0.00');
    expect(result.netCashFlow).toBe('0.00');
    expect(result.expensesByCategory).toEqual({});
  });

  it('suma los puntuales aparte, los incluye en el flujo neto y los marca en el desglose', async () => {
    expenseTotals.mockResolvedValue([
      { category: 'food', status: 'paid', total: '100.00' },
    ]);
    incomeTotals.mockResolvedValue([
      { category: 'salary', status: 'received', total: '1000.00' },
    ]);
    oneOffTotals.mockResolvedValue([
      { type: 'expense', category: 'food', total: '40.10' },
      { type: 'income', category: 'gifts', total: '25.20' },
    ]);

    const result = await service.forMonth(user, '2026-03');

    // Lo recurrente no cambia: los puntuales no se suman ahi.
    expect(result.totalExpensesPaid).toBe('100.00');
    expect(result.totalIncomesReceived).toBe('1000.00');
    expect(result.oneOffExpenses).toBe('40.10');
    expect(result.oneOffIncomes).toBe('25.20');
    // 1000 + 25.20 - 100 - 40.10
    expect(result.netCashFlow).toBe('885.10');
    expect(
      toCategoryAmounts(result.expensesByCategory, ['food'] as const),
    ).toEqual([
      { category: 'food', amount: 100, source: 'recurring' },
      { category: 'food', amount: 40.1, source: 'one_off' },
    ]);
    expect(
      toCategoryAmounts(result.incomesByCategory, ['salary', 'gifts'] as const),
    ).toEqual([
      { category: 'salary', amount: 1000, source: 'recurring' },
      { category: 'gifts', amount: 25.2, source: 'one_off' },
    ]);
  });

  it('un puntual creado y borrado no deja rastro en el mes', async () => {
    // El repo real filtra deletedAt: tras borrar, el mes no devuelve filas.
    oneOffTotals.mockResolvedValueOnce([
      { type: 'income', category: 'gifts', total: '50.00' },
    ]);
    const withMovement = await service.forMonth(user, '2026-03');
    expect(withMovement.oneOffIncomes).toBe('50.00');

    const afterDelete = await service.forMonth(user, '2026-03');
    expect(afterDelete.oneOffIncomes).toBe('0.00');
    expect(afterDelete.netCashFlow).toBe('0.00');
    expect(afterDelete.incomesByCategory).toEqual({});
  });
});
