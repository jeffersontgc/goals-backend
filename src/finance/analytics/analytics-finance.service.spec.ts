import { Test } from '@nestjs/testing';

import { User } from '@/core/users/entities/user.entity';
import { ExpenseMonthRepository } from '@/finance/expense-month/expense-month.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';

import { AnalyticsFinanceRepository } from './analytics-finance.repository';
import { AnalyticsFinanceService } from './analytics-finance.service';

const user = { id: 7, timezone: 'UTC' } as User;

describe('AnalyticsFinanceService.forMonth', () => {
  let service: AnalyticsFinanceService;
  let repo: { findOne: jest.Mock };
  let expenseTotals: jest.Mock;
  let incomeTotals: jest.Mock;

  beforeEach(async () => {
    repo = { findOne: jest.fn().mockResolvedValue(null) };
    expenseTotals = jest.fn().mockResolvedValue([]);
    incomeTotals = jest.fn().mockResolvedValue([]);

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
});
