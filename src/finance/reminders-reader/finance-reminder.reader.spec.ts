import { Test } from '@nestjs/testing';

import { ExpenseMonthStatus, IncomeMonthStatus } from '@/common/enums';
import { ExpenseMonthRepository } from '@/finance/expense-month/expense-month.repository';
import { FixedExpenseRepository } from '@/finance/fixed-expense/fixed-expense.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';
import { IncomeRepository } from '@/finance/income/income.repository';

import { FinanceReminderReader } from './finance-reminder.reader';

const MONTH_KEY = '2026-10';

describe('FinanceReminderReader', () => {
  let reader: FinanceReminderReader;
  const expenses = { findByUuid: jest.fn(), findByIdsWithDeleted: jest.fn() };
  const incomes = { findByUuid: jest.fn(), findByIdsWithDeleted: jest.fn() };
  const expenseMonths = { findStatusRow: jest.fn(), findStatusRows: jest.fn() };
  const incomeMonths = { findStatusRow: jest.fn(), findStatusRows: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        FinanceReminderReader,
        { provide: FixedExpenseRepository, useValue: expenses },
        { provide: IncomeRepository, useValue: incomes },
        { provide: ExpenseMonthRepository, useValue: expenseMonths },
        { provide: IncomeMonthRepository, useValue: incomeMonths },
      ],
    }).compile();
    reader = moduleRef.get(FinanceReminderReader);
  });

  describe('monthStatus', () => {
    it.each([
      [ExpenseMonthStatus.PAID, 'settled'],
      [ExpenseMonthStatus.SKIPPED, 'settled'],
      [ExpenseMonthStatus.PENDING, 'pending'],
    ])('expense row %s -> %s', async (status, expected) => {
      expenseMonths.findStatusRow.mockResolvedValue({ status });
      await expect(reader.monthStatus('expense', 7, MONTH_KEY)).resolves.toBe(
        expected,
      );
      expect(expenseMonths.findStatusRow).toHaveBeenCalledWith(7, MONTH_KEY);
    });

    it.each([
      [IncomeMonthStatus.RECEIVED, 'settled'],
      [IncomeMonthStatus.SKIPPED, 'settled'],
      [IncomeMonthStatus.PENDING, 'pending'],
    ])('income row %s -> %s', async (status, expected) => {
      incomeMonths.findStatusRow.mockResolvedValue({ status });
      await expect(reader.monthStatus('income', 7, MONTH_KEY)).resolves.toBe(
        expected,
      );
    });

    it('is pending when there is no row', async () => {
      expenseMonths.findStatusRow.mockResolvedValue(null);
      incomeMonths.findStatusRow.mockResolvedValue(null);
      await expect(reader.monthStatus('expense', 1, MONTH_KEY)).resolves.toBe(
        'pending',
      );
      await expect(reader.monthStatus('income', 1, MONTH_KEY)).resolves.toBe(
        'pending',
      );
    });
  });

  describe('monthStatuses', () => {
    const queries = [
      { itemId: 7, monthKey: '2026-10' },
      { itemId: 7, monthKey: '2026-11' },
      { itemId: 8, monthKey: '2026-10' },
    ];

    it('expenses: one query, settled only for paid/skipped, pending otherwise', async () => {
      expenseMonths.findStatusRows.mockResolvedValue([
        { expenseId: 7, monthKey: '2026-10', status: ExpenseMonthStatus.PAID },
        {
          expenseId: 8,
          monthKey: '2026-10',
          status: ExpenseMonthStatus.PENDING,
        },
        // fila del producto cartesiano que nadie pidio (8, 2026-11)
        { expenseId: 8, monthKey: '2026-11', status: ExpenseMonthStatus.PAID },
      ]);

      const result = await reader.monthStatuses('expense', queries);

      expect(expenseMonths.findStatusRows).toHaveBeenCalledTimes(1);
      expect(expenseMonths.findStatusRows).toHaveBeenCalledWith(
        [7, 8],
        ['2026-10', '2026-11'],
      );
      expect(result.get('7:2026-10')).toBe('settled');
      expect(result.get('7:2026-11')).toBe('pending');
      expect(result.get('8:2026-10')).toBe('pending');
      expect(result.has('8:2026-11')).toBe(false);
    });

    it('incomes: received and skipped are settled', async () => {
      incomeMonths.findStatusRows.mockResolvedValue([
        {
          incomeId: 7,
          monthKey: '2026-10',
          status: IncomeMonthStatus.RECEIVED,
        },
        { incomeId: 7, monthKey: '2026-11', status: IncomeMonthStatus.SKIPPED },
      ]);

      const result = await reader.monthStatuses('income', queries);

      expect(incomeMonths.findStatusRows).toHaveBeenCalledTimes(1);
      expect(result.get('7:2026-10')).toBe('settled');
      expect(result.get('7:2026-11')).toBe('settled');
      expect(result.get('8:2026-10')).toBe('pending');
    });

    it('does not query when there is nothing to ask', async () => {
      const result = await reader.monthStatuses('expense', []);
      expect(result.size).toBe(0);
      expect(expenseMonths.findStatusRows).not.toHaveBeenCalled();
    });
  });

  describe('findByIds', () => {
    it('maps dueDay to day and deletedAt to isDeleted for expenses', async () => {
      expenses.findByIdsWithDeleted.mockResolvedValue([
        {
          id: 1,
          uuid: 'u1',
          userId: 9,
          name: 'Rent',
          amount: '100.00',
          dueDay: 31,
          activeFrom: '2026-01-01',
          activeTo: null,
          deletedAt: undefined,
        },
        {
          id: 2,
          uuid: 'u2',
          userId: 9,
          name: 'Gym',
          amount: '20.00',
          dueDay: undefined,
          activeFrom: '2026-02-01',
          activeTo: '2026-12-31',
          deletedAt: new Date(),
        },
      ]);
      const items = await reader.findByIds('expense', [1, 2]);
      expect(expenses.findByIdsWithDeleted).toHaveBeenCalledWith([1, 2]);
      expect(items).toEqual([
        {
          id: 1,
          uuid: 'u1',
          userId: 9,
          name: 'Rent',
          amount: '100.00',
          day: 31,
          activeFrom: '2026-01-01',
          activeTo: null,
          isDeleted: false,
        },
        {
          id: 2,
          uuid: 'u2',
          userId: 9,
          name: 'Gym',
          amount: '20.00',
          day: null,
          activeFrom: '2026-02-01',
          activeTo: '2026-12-31',
          isDeleted: true,
        },
      ]);
    });

    it('maps receiveDay to day for incomes', async () => {
      incomes.findByIdsWithDeleted.mockResolvedValue([
        {
          id: 3,
          uuid: 'u3',
          userId: 9,
          name: 'Salary',
          amount: '900.00',
          receiveDay: 15,
          activeFrom: '2026-01-01',
          activeTo: null,
          deletedAt: null,
        },
      ]);
      const [item] = await reader.findByIds('income', [3]);
      expect(item.day).toBe(15);
      expect(item.isDeleted).toBe(false);
    });

    it('skips the query for an empty id list', async () => {
      await expect(reader.findByIds('expense', [])).resolves.toEqual([]);
      expect(expenses.findByIdsWithDeleted).not.toHaveBeenCalled();
    });
  });

  describe('findByUuid', () => {
    it('returns the item when it belongs to the user', async () => {
      incomes.findByUuid.mockResolvedValue({
        id: 3,
        uuid: 'u3',
        userId: 9,
        name: 'Salary',
        amount: '900.00',
        receiveDay: 15,
        activeFrom: '2026-01-01',
        activeTo: null,
      });
      const item = await reader.findByUuid(9, 'income', 'u3');
      expect(item?.day).toBe(15);
    });

    it('returns null for another user or a missing item', async () => {
      expenses.findByUuid.mockResolvedValueOnce({ id: 1, userId: 5 });
      await expect(reader.findByUuid(9, 'expense', 'u1')).resolves.toBeNull();
      expenses.findByUuid.mockResolvedValueOnce(null);
      await expect(reader.findByUuid(9, 'expense', 'x')).resolves.toBeNull();
    });
  });
});
