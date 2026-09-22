import { BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';

import { ExpenseMonthStatus } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';
import { FixedExpenseRepository } from '@/finance/fixed-expense/fixed-expense.repository';

import { ExpenseMonthRepository } from './expense-month.repository';
import { MonthExpenseStatusService } from './month-expense-status.service';

const user = { id: 7, timezone: 'UTC' } as User;

const expense = {
  id: 1,
  uuid: 'exp-1',
  userId: 7,
  name: 'Renta',
  amount: '500.00',
  activeFrom: '2026-03-01',
  activeTo: null,
};

describe('MonthExpenseStatusService', () => {
  let service: MonthExpenseStatusService;
  let months: {
    findStatusRow: jest.Mock;
    create: jest.Mock;
    saveStatus: jest.Mock;
    findPlan: jest.Mock;
    findMonthTotals: jest.Mock;
  };
  let expenses: { findByUuid: jest.Mock };
  let emit: jest.Mock;

  beforeEach(async () => {
    months = {
      findStatusRow: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation((v: unknown) => v),
      saveStatus: jest
        .fn()
        .mockImplementation((v: unknown) => Promise.resolve(v)),
      findPlan: jest.fn(),
      findMonthTotals: jest.fn(),
    };
    expenses = { findByUuid: jest.fn().mockResolvedValue({ ...expense }) };
    emit = jest.fn();

    const moduleRef = await Test.createTestingModule({
      providers: [
        MonthExpenseStatusService,
        { provide: ExpenseMonthRepository, useValue: months },
        { provide: FixedExpenseRepository, useValue: expenses },
        { provide: EventEmitter2, useValue: { emit } },
      ],
    }).compile();

    service = moduleRef.get(MonthExpenseStatusService);
  });

  it('congela el monto vigente al crear la fila del mes', async () => {
    const row = await service.set(
      user,
      'exp-1',
      '2026-03',
      ExpenseMonthStatus.PAID,
    );

    expect(row.amount).toBe(500);
    expect(row.paidAt).toBeInstanceOf(Date);
  });

  it('no reescribe el monto congelado cuando el estado cambia despues', async () => {
    months.findStatusRow.mockResolvedValue({
      id: 9,
      uuid: 'row-1',
      userId: 7,
      expenseId: 1,
      monthKey: '2026-03',
      status: ExpenseMonthStatus.PAID,
      amount: '500.00',
      paidAt: new Date(),
    });
    // La plantilla ya subio de precio.
    expenses.findByUuid.mockResolvedValue({ ...expense, amount: '550.00' });

    const row = await service.set(
      user,
      'exp-1',
      '2026-03',
      ExpenseMonthStatus.SKIPPED,
    );

    expect(row.amount).toBe(500);
    expect(row.status).toBe(ExpenseMonthStatus.SKIPPED);
    expect(row.paidAt).toBeNull();
  });

  it('emite el evento con el monto congelado', async () => {
    await service.set(user, 'exp-1', '2026-03', ExpenseMonthStatus.PAID);

    expect(emit).toHaveBeenCalledWith(
      'finance.expense.status.changed',
      expect.objectContaining({ amount: 500, monthKey: '2026-03' }),
    );
  });

  it('rechaza un mes con formato invalido', async () => {
    await expect(
      service.set(user, 'exp-1', '2026-3', ExpenseMonthStatus.PAID),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza un mes anterior al inicio de la vigencia', async () => {
    await expect(
      service.set(user, 'exp-1', '2026-02', ExpenseMonthStatus.PAID),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza un mes posterior a la baja', async () => {
    expenses.findByUuid.mockResolvedValue({
      ...expense,
      activeTo: '2026-06-30',
    });

    await expect(
      service.set(user, 'exp-1', '2026-07', ExpenseMonthStatus.PAID),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
