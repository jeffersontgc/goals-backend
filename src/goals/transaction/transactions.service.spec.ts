import { Test } from '@nestjs/testing';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';

import { GoalStatus, TransactionType } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

import { Transaction } from './entities/transaction.entity';
import { TransactionRepository } from './transaction.repository';
import { TransactionsService } from './transactions.service';

const user = { id: 7 } as User;

const goalRow = {
  id: 3,
  uuid: 'goal-uuid-1',
  userId: 7,
  currentAmount: '0',
  targetAmount: '100',
  status: GoalStatus.PENDING,
  completedAt: null,
  name: 'Laptop',
};

describe('TransactionsService', () => {
  const savedTx = {
    id: 11,
    uuid: 'tx-uuid-1',
    userId: 7,
    goalId: 3,
    amount: '50',
    type: TransactionType.DEPOSIT,
  } as Transaction;

  const buildService = async (
    overrides: {
      findByUserWithGoal?: jest.Mock;
    } = {},
  ) => {
    const goalRepo = {
      findOne: jest.fn().mockResolvedValue({ ...goalRow }),
      save: jest.fn().mockImplementation((g: unknown) => Promise.resolve(g)),
    };
    const txRepo = {
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockResolvedValue({ ...savedTx }),
    };
    const dataSource = {
      transaction: jest
        .fn()
        .mockImplementation((cb: (m: unknown) => Promise<unknown>) =>
          cb({
            getRepository: (entity: unknown) =>
              (entity as { name?: string }).name === 'Goal' ? goalRepo : txRepo,
          }),
        ),
    };

    const transactions = {
      findByUuid: jest.fn().mockResolvedValue(null),
      findByUserWithGoal:
        overrides.findByUserWithGoal ?? jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
      softDelete: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: TransactionRepository, useValue: transactions },
        { provide: DataSource, useValue: dataSource },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    return {
      service: moduleRef.get(TransactionsService),
      goalRepo,
      transactions,
    };
  };

  it('devuelve el uuid de la meta en la transaccion creada', async () => {
    const { service } = await buildService();

    const result = await service.add(user, {
      goalUuid: 'goal-uuid-1',
      amount: 50,
      type: TransactionType.DEPOSIT,
    });

    expect(result.goalUuid).toBe('goal-uuid-1');
  });

  it('rellena goalUuid al listar todas las transacciones', async () => {
    const findByUserWithGoal = jest
      .fn()
      .mockResolvedValue([{ ...savedTx, goal: { uuid: 'goal-uuid-9' } }]);
    const { service } = await buildService({ findByUserWithGoal });

    const rows = await service.list(user);

    expect(rows).toHaveLength(1);
    expect(rows[0].goalUuid).toBe('goal-uuid-9');
  });

  it('fija completedAt cuando el abono completa la meta', async () => {
    const { service, goalRepo } = await buildService();
    goalRepo.findOne.mockResolvedValue({ ...goalRow, currentAmount: '60' });

    await service.add(user, {
      goalUuid: 'goal-uuid-1',
      amount: 40,
      type: TransactionType.DEPOSIT,
    });

    const saved = goalRepo.save.mock.calls[0][0] as {
      status: GoalStatus;
      completedAt: Date | null;
    };
    expect(saved.status).toBe(GoalStatus.COMPLETED);
    expect(saved.completedAt).toBeInstanceOf(Date);
  });

  it('limpia completedAt cuando un retiro saca la meta de completada', async () => {
    const { service, goalRepo } = await buildService();
    goalRepo.findOne.mockResolvedValue({
      ...goalRow,
      currentAmount: '100',
      status: GoalStatus.COMPLETED,
      completedAt: new Date('2026-01-01T00:00:00Z'),
    });

    await service.add(user, {
      goalUuid: 'goal-uuid-1',
      amount: 30,
      type: TransactionType.WITHDRAWAL,
    });

    const saved = goalRepo.save.mock.calls[0][0] as {
      status: GoalStatus;
      completedAt: Date | null;
    };
    expect(saved.status).toBe(GoalStatus.IN_PROGRESS);
    expect(saved.completedAt).toBeNull();
  });

  it('no mueve completedAt si la meta ya estaba completada y sigue estandolo', async () => {
    const original = new Date('2026-01-01T00:00:00Z');
    const { service, goalRepo } = await buildService();
    goalRepo.findOne.mockResolvedValue({
      ...goalRow,
      currentAmount: '100',
      status: GoalStatus.COMPLETED,
      completedAt: original,
    });

    await service.add(user, {
      goalUuid: 'goal-uuid-1',
      amount: 10,
      type: TransactionType.DEPOSIT,
    });

    const saved = goalRepo.save.mock.calls[0][0] as {
      completedAt: Date | null;
    };
    expect(saved.completedAt).toBe(original);
  });
});
