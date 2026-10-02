import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { LinkedReminderSource } from './reminder.enums';
import { RemindersListener } from './reminders.listener';
import { RemindersRepository } from './reminders.repository';

describe('RemindersListener', () => {
  const deleteLinkedBySource = jest.fn();
  let listener: RemindersListener;
  let errorSpy: jest.SpyInstance;

  beforeEach(async () => {
    deleteLinkedBySource.mockReset().mockResolvedValue(undefined);
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const moduleRef = await Test.createTestingModule({
      providers: [
        RemindersListener,
        { provide: RemindersRepository, useValue: { deleteLinkedBySource } },
      ],
    }).compile();
    listener = moduleRef.get(RemindersListener);
  });

  afterEach(() => errorSpy.mockRestore());

  it('quita el recordatorio ligado al borrar el gasto', async () => {
    await listener.onExpenseDeleted({
      userId: 7,
      expenseId: 10,
      snapshot: { id: 10 },
    });
    expect(deleteLinkedBySource).toHaveBeenCalledWith(
      LinkedReminderSource.EXPENSE,
      10,
    );
  });

  it('quita el recordatorio ligado al borrar el ingreso', async () => {
    await listener.onIncomeDeleted({
      userId: 7,
      incomeId: 11,
      snapshot: { id: 11 },
    });
    expect(deleteLinkedBySource).toHaveBeenCalledWith(
      LinkedReminderSource.INCOME,
      11,
    );
  });

  it('si falla, lo registra con ids y no relanza', async () => {
    deleteLinkedBySource.mockRejectedValue(new Error('boom'));
    await expect(
      listener.onExpenseDeleted({ userId: 7, expenseId: 10, snapshot: {} }),
    ).resolves.toBeUndefined();
    await expect(
      listener.onIncomeDeleted({ userId: 7, incomeId: 11, snapshot: {} }),
    ).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(2);
    const logged = errorSpy.mock.calls.map(([message]) => String(message));
    expect(logged[0]).toContain('10');
    expect(logged[1]).toContain('11');
  });
});
