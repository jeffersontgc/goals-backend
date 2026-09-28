import { Test } from '@nestjs/testing';

import {
  ExpenseMonthStatus,
  HistoryFinanceAction,
  OneOffMovementType,
} from '@/common/enums';

import { HistoryFinanceListener } from './history-finance.listener';
import { HistoryFinanceService } from './history-finance.service';

describe('HistoryFinanceListener', () => {
  const insert = jest.fn().mockResolvedValue(undefined);
  let listener: HistoryFinanceListener;

  beforeEach(async () => {
    insert.mockClear();
    const moduleRef = await Test.createTestingModule({
      providers: [
        HistoryFinanceListener,
        { provide: HistoryFinanceService, useValue: { insert } },
      ],
    }).compile();
    listener = moduleRef.get(HistoryFinanceListener);
  });

  it('guarda el uuid del gasto al crearlo', async () => {
    await listener.onExpenseCreated({
      userId: 7,
      expense: {
        id: 1,
        uuid: 'exp-uuid-1',
        name: 'Renta',
        amount: '500',
      },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryFinanceAction.EXPENSE_CREATED,
        entityUuid: 'exp-uuid-1',
        entityName: 'Renta',
      }),
    );
  });

  it('guarda el uuid del gasto al marcarlo pagado', async () => {
    await listener.onExpenseStatus({
      userId: 7,
      expenseId: 1,
      expenseUuid: 'exp-uuid-1',
      monthKey: '2026-03',
      prev: ExpenseMonthStatus.PENDING,
      next: ExpenseMonthStatus.PAID,
      name: 'Renta',
      amount: 500,
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryFinanceAction.EXPENSE_MARKED_PAID,
        entityUuid: 'exp-uuid-1',
        monthKey: '2026-03',
      }),
    );
  });

  it('registra el saldo inicial con el antes y el despues', async () => {
    await listener.onOpeningBalanceSet({
      userId: 7,
      before: null,
      after: 1000,
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryFinanceAction.OPENING_BALANCE_SET,
        amount: '1000',
        metadata: { before: null, after: 1000 },
      }),
    );
  });

  it('registra un gasto puntual en el mes de su fecha', async () => {
    await listener.onOneOffCreated({
      userId: 7,
      movement: {
        id: 4,
        uuid: 'one-off-uuid-1',
        name: 'Reparacion',
        amount: '200.00',
        type: OneOffMovementType.EXPENSE,
        date: '2026-03-31',
        category: 'housing',
      },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryFinanceAction.ONE_OFF_EXPENSE_CREATED,
        entityUuid: 'one-off-uuid-1',
        monthKey: '2026-03',
      }),
    );
  });
});
