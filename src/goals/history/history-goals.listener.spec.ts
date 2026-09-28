import { Test } from '@nestjs/testing';

import { HistoryGoalsAction, TransactionType } from '@/common/enums';

import { HistoryGoalsListener } from './history-goals.listener';
import { HistoryGoalsService } from './history-goals.service';

describe('HistoryGoalsListener', () => {
  const insert = jest.fn().mockResolvedValue(undefined);
  let listener: HistoryGoalsListener;

  beforeEach(async () => {
    insert.mockClear();
    const moduleRef = await Test.createTestingModule({
      providers: [
        HistoryGoalsListener,
        { provide: HistoryGoalsService, useValue: { insert } },
      ],
    }).compile();
    listener = moduleRef.get(HistoryGoalsListener);
  });

  it('guarda el uuid de la meta al crearla', async () => {
    await listener.onCreated({
      userId: 7,
      goal: { id: 3, uuid: 'goal-uuid-1', name: 'Laptop' },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryGoalsAction.GOAL_CREATED,
        goalUuid: 'goal-uuid-1',
        goalName: 'Laptop',
      }),
    );
  });

  it('guarda los uuid de la meta y de la transaccion en un abono', async () => {
    await listener.onTransaction({
      userId: 7,
      transaction: {
        id: 11,
        uuid: 'tx-uuid-1',
        amount: '50',
        type: TransactionType.DEPOSIT,
      },
      goal: { id: 3, uuid: 'goal-uuid-1', name: 'Laptop' },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryGoalsAction.DEPOSIT,
        goalUuid: 'goal-uuid-1',
        transactionUuid: 'tx-uuid-1',
      }),
    );
  });

  it('guarda el uuid del snapshot al borrar una meta', async () => {
    await listener.onDeleted({
      userId: 7,
      goalId: 3,
      snapshot: { id: 3, uuid: 'goal-uuid-1', name: 'Laptop' },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryGoalsAction.GOAL_DELETED,
        goalUuid: 'goal-uuid-1',
      }),
    );
  });

  it('registra el ahorro previo con su propia accion', async () => {
    await listener.onTransaction({
      userId: 7,
      transaction: {
        id: 12,
        uuid: 'tx-uuid-prior',
        amount: '5000.00',
        type: TransactionType.PRIOR_SAVINGS,
      },
      goal: { id: 3, uuid: 'goal-uuid-1', name: 'Laptop' },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryGoalsAction.PRIOR_SAVINGS,
        transactionUuid: 'tx-uuid-prior',
        amount: '5000.00',
      }),
    );
  });
});
