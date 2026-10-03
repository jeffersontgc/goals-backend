import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { DataSource, DeepPartial, EntityManager } from 'typeorm';

import {
  GoalStatus,
  OneOffMovementType,
  TransactionType,
} from '@/common/enums';
import { buildUniqueViolation } from '@/common/utils/fake-data-source.helper-spec';
import { User } from '@/core/users/entities/user.entity';
import { FinanceBalanceReader } from '@/finance/balance/finance-balance.reader';
import { ExpenseMonthRepository } from '@/finance/expense-month/expense-month.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';
import { OneOffMovementRepository } from '@/finance/one-off/one-off-movement.repository';
import { OpeningBalanceRepository } from '@/finance/opening-balance/opening-balance.repository';
import { GOALS_EVENTS } from '@/goals/events/goals.events';
import { CreateGoalInput } from '@/goals/goal/dto/create-goal.input';
import { Goal } from '@/goals/goal/entities/goal.entity';
import { GoalRepository } from '@/goals/goal/goal.repository';
import { GoalService } from '@/goals/goal/goal.service';
import { AddPriorSavingsInput } from '@/goals/transaction/dto/add-prior-savings.input';
import { CreateGoalTransactionInput } from '@/goals/transaction/dto/create-transaction.input';
import { Transaction } from '@/goals/transaction/entities/transaction.entity';
import { TransactionRepository } from '@/goals/transaction/transaction.repository';
import { TransactionsService } from '@/goals/transaction/transactions.service';

import { AvailableBalanceService } from './available-balance.service';
import { MoneyFlowRepository } from './money-flow.repository';
import { MoneyFlowService } from './money-flow.service';

/**
 * MoneyFlowService + AvailableBalanceService + TransactionsService +
 * GoalService + FinanceBalanceReader REALES; solo los repositorios son falsos,
 * sobre un almacen en memoria que aplica las MISMAS reglas que el SQL real.
 * `dataSource.transaction` restaura el almacen si el callback lanza, como
 * haria el ROLLBACK. El almacen NO implementa el indice unico parcial del
 * ahorro previo: lo que se prueba aqui es la regla del servicio.
 */

const USER = { id: 7, timezone: 'UTC' } as User;
const GOAL_UUID = '11111111-1111-4111-8111-111111111111';
const OTHER_GOAL_UUID = '22222222-2222-4222-8222-222222222222';

interface OneOffRow {
  type: OneOffMovementType;
  amountCents: number;
  deleted: boolean;
}

interface Store {
  goals: Goal[];
  transactions: Transaction[];
  receivedCents: number;
  paidCents: number;
  openingCents: number | null;
  oneOffs: OneOffRow[];
}

const cloneStore = (store: Store): Store => ({
  goals: store.goals.map((g) => ({ ...g })),
  transactions: store.transactions.map((t) => ({ ...t })),
  receivedCents: store.receivedCents,
  paidCents: store.paidCents,
  openingCents: store.openingCents,
  oneOffs: store.oneOffs.map((o) => ({ ...o })),
});

const makeGoal = (id: number, uuid: string, targetAmount = '1000'): Goal =>
  ({
    id,
    uuid,
    userId: USER.id,
    name: `Meta ${id}`,
    targetAmount,
    currentAmount: '0.00',
    status: GoalStatus.PENDING,
    completedAt: null,
    idempotencyKey: null,
  }) as Goal;

let keyCounter = 0;
const newKey = (): string => {
  keyCounter += 1;
  return `00000000-0000-4000-8000-${String(keyCounter).padStart(12, '0')}`;
};

const depositInput = (
  amount: number,
  overrides: Partial<CreateGoalTransactionInput> = {},
): CreateGoalTransactionInput => ({
  goalUuid: GOAL_UUID,
  amount,
  type: TransactionType.DEPOSIT,
  idempotencyKey: newKey(),
  ...overrides,
});

const withdrawalInput = (
  amount: number,
  overrides: Partial<CreateGoalTransactionInput> = {},
): CreateGoalTransactionInput =>
  depositInput(amount, { type: TransactionType.WITHDRAWAL, ...overrides });

const priorSavingsInput = (
  amount: number,
  overrides: Partial<AddPriorSavingsInput> = {},
): AddPriorSavingsInput => ({
  goalUuid: GOAL_UUID,
  amount,
  idempotencyKey: newKey(),
  ...overrides,
});

const centsToString = (cents: number): string => (cents / 100).toFixed(2);

const buildHarness = async (finance: {
  receivedCents: number;
  paidCents?: number;
  openingCents?: number | null;
}) => {
  const manager = { name: 'tx-manager' } as unknown as EntityManager;
  const managersSeen: unknown[] = [];
  const callOrder: string[] = [];
  const track = (operation: string, usedManager: unknown): void => {
    callOrder.push(operation);
    managersSeen.push(usedManager);
  };

  let store: Store = {
    goals: [makeGoal(1, GOAL_UUID), makeGoal(2, OTHER_GOAL_UUID)],
    transactions: [],
    receivedCents: finance.receivedCents,
    paidCents: finance.paidCents ?? 0,
    openingCents: finance.openingCents ?? null,
    oneOffs: [],
  };
  let nextTxId = 1;
  let nextGoalId = 100;

  const goalOf = (goalId: number): Goal =>
    store.goals.find((g) => g.id === goalId) as Goal;

  const goalRepo = {
    findByUuid: jest.fn(async (uuid: string, used?: EntityManager) => {
      track('goal.findByUuid', used);
      const goal = store.goals.find((g) => g.uuid === uuid && !g.deletedAt);
      return goal ? { ...goal } : null;
    }),
    findById: jest.fn(async (id: number, used: EntityManager) => {
      track('goal.findById', used);
      const goal = store.goals.find((g) => g.id === id && !g.deletedAt);
      return goal ? { ...goal } : null;
    }),
    // Misma regla que el SQL real: incluye las metas borradas.
    findByIdempotencyKey: jest.fn(
      async (userId: number, key: string, used: EntityManager) => {
        track('goal.findByIdempotencyKey', used);
        const goal = store.goals.find(
          (g) => g.userId === userId && g.idempotencyKey === key,
        );
        return goal ? { ...goal } : null;
      },
    ),
    create: jest.fn((data: DeepPartial<Goal>) => ({ ...data }) as Goal),
    save: jest.fn(async (goal: Goal, used?: EntityManager) => {
      track('goal.save', used);
      if (goal.id === undefined) {
        const created = {
          ...goal,
          id: nextGoalId++,
          currentAmount: '0.00',
          completedAt: null,
          createdAt: new Date('2026-09-15T12:00:00Z'),
        } as Goal;
        store.goals.push(created);
        return { ...created };
      }
      store.goals = store.goals.map((g) =>
        g.id === goal.id ? { ...goal } : g,
      );
      return goal;
    }),
    softDelete: jest.fn(async (id: number, used?: EntityManager) => {
      track('goal.softDelete', used);
      store.goals = store.goals.map((g) =>
        g.id === id ? { ...g, deletedAt: new Date() } : g,
      );
    }),
    // Misma regla que el SQL real: currentAmount de las metas borradas.
    sumCurrentAmountOfDeleted: jest.fn(
      async (userId: number, used?: EntityManager) => {
        track('goal.sumCurrentAmountOfDeleted', used);
        const cents = store.goals
          .filter((g) => g.userId === userId && g.deletedAt)
          .reduce(
            (acc, g) => acc + Math.round(Number(g.currentAmount) * 100),
            0,
          );
        return centsToString(cents);
      },
    ),
  };

  const withGoal = (tx: Transaction): Transaction => ({
    ...tx,
    goal: { ...goalOf(tx.goalId) },
  });

  const txRepo = {
    findByIdempotencyKey: jest.fn(
      async (userId: number, key: string, used: EntityManager) => {
        track('tx.findByIdempotencyKey', used);
        const tx = store.transactions.find(
          (t) => t.userId === userId && t.idempotencyKey === key,
        );
        return tx ? withGoal(tx) : null;
      },
    ),
    findActiveByUuidWithGoal: jest.fn(
      async (uuid: string, used: EntityManager) => {
        track('tx.findActiveByUuidWithGoal', used);
        const tx = store.transactions.find(
          (t) => t.uuid === uuid && !t.deletedAt,
        );
        return tx ? withGoal(tx) : null;
      },
    ),
    findActivePriorSavings: jest.fn(
      async (goalId: number, used: EntityManager) => {
        track('tx.findActivePriorSavings', used);
        const tx = store.transactions.find(
          (t) =>
            t.goalId === goalId &&
            t.type === TransactionType.PRIOR_SAVINGS &&
            !t.deletedAt,
        );
        return tx ? { ...tx } : null;
      },
    ),
    insert: jest.fn(
      async (data: DeepPartial<Transaction>, used: EntityManager) => {
        track('tx.insert', used);
        const tx = {
          ...(data as Transaction),
          id: nextTxId++,
          createdAt: new Date('2026-09-15T12:00:00Z'),
        };
        store.transactions.push(tx);
        return { ...tx };
      },
    ),
    softDelete: jest.fn(async (id: number, used: EntityManager) => {
      track('tx.softDelete', used);
      store.transactions = store.transactions.map((t) =>
        t.id === id ? { ...t, deletedAt: new Date() } : t,
      );
    }),
    // Misma regla que el SQL real: transacciones no borradas de TODAS las
    // metas (tambien las borradas); el ahorro previo no cuenta.
    sumSavedByUser: jest.fn(async (userId: number, used?: EntityManager) => {
      track('tx.sumSavedByUser', used);
      const live = store.transactions.filter(
        (t) => t.userId === userId && !t.deletedAt,
      );
      const sum = (type: TransactionType): string =>
        centsToString(
          live
            .filter((t) => t.type === type)
            .reduce(
              (acc, t) => acc + Math.abs(Math.round(Number(t.amount) * 100)),
              0,
            ),
        );
      return {
        deposits: sum(TransactionType.DEPOSIT),
        withdrawals: sum(TransactionType.WITHDRAWAL),
      };
    }),
    findByUserWithGoal: jest.fn(),
  };

  const incomeMonths = {
    sumReceivedByUser: jest.fn(
      async (_userId: number, used?: EntityManager) => {
        track('finance.sumReceived', used);
        return centsToString(store.receivedCents);
      },
    ),
  };
  const expenseMonths = {
    sumPaidByUser: jest.fn(async (_userId: number, used?: EntityManager) => {
      track('finance.sumPaid', used);
      return centsToString(store.paidCents);
    }),
  };
  const openingBalances = {
    findAmountByUser: jest.fn(async (_userId: number, used?: EntityManager) => {
      track('finance.opening', used);
      return store.openingCents === null
        ? null
        : centsToString(store.openingCents);
    }),
  };
  // Misma regla que el SQL real: solo los puntuales no borrados.
  const oneOffMovements = {
    sumByUser: jest.fn(async (_userId: number, used?: EntityManager) => {
      track('finance.oneOff', used);
      const sum = (type: OneOffMovementType): string =>
        centsToString(
          store.oneOffs
            .filter((o) => o.type === type && !o.deleted)
            .reduce((acc, o) => acc + o.amountCents, 0),
        );
      return {
        incomes: sum(OneOffMovementType.INCOME),
        expenses: sum(OneOffMovementType.EXPENSE),
      };
    }),
  };
  const locks = {
    lockUser: jest.fn(async (_userId: number, used: EntityManager) => {
      track('lock', used);
    }),
  };
  const dataSource = {
    manager: { name: 'read-manager' } as unknown as EntityManager,
    transaction: jest.fn(
      async <T>(work: (m: EntityManager) => Promise<T>): Promise<T> => {
        const snapshot = cloneStore(store);
        try {
          return await work(manager);
        } catch (err) {
          store = snapshot;
          throw err;
        }
      },
    ),
  };
  const events = { emit: jest.fn() };

  const moduleRef = await Test.createTestingModule({
    providers: [
      MoneyFlowService,
      AvailableBalanceService,
      TransactionsService,
      GoalService,
      FinanceBalanceReader,
      { provide: GoalRepository, useValue: goalRepo },
      { provide: TransactionRepository, useValue: txRepo },
      { provide: IncomeMonthRepository, useValue: incomeMonths },
      { provide: ExpenseMonthRepository, useValue: expenseMonths },
      { provide: OpeningBalanceRepository, useValue: openingBalances },
      { provide: OneOffMovementRepository, useValue: oneOffMovements },
      { provide: MoneyFlowRepository, useValue: locks },
      { provide: DataSource, useValue: dataSource },
      { provide: EventEmitter2, useValue: events },
    ],
  }).compile();

  const balanceService = moduleRef.get(AvailableBalanceService);

  return {
    service: moduleRef.get(MoneyFlowService),
    balance: () => balanceService.getAvailableBalance(USER.id),
    store: () => store,
    setFinance: (next: {
      receivedCents?: number;
      paidCents?: number;
      openingCents?: number | null;
    }) => {
      store.receivedCents = next.receivedCents ?? store.receivedCents;
      store.paidCents = next.paidCents ?? store.paidCents;
      if (next.openingCents !== undefined) {
        store.openingCents = next.openingCents;
      }
    },
    /** Un puntual tal como lo deja OneOffMovementsService; devuelve su indice. */
    addOneOff: (type: OneOffMovementType, amountCents: number): number => {
      store.oneOffs.push({ type, amountCents, deleted: false });
      return store.oneOffs.length - 1;
    },
    deleteOneOff: (index: number) => {
      store.oneOffs[index].deleted = true;
    },
    goal: (goalId = 1) => goalOf(goalId),
    txRepo,
    goalRepo,
    manager,
    managersSeen,
    callOrder,
    events,
  };
};

type Harness = Awaited<ReturnType<typeof buildHarness>>;

const eventCount = (harness: Harness, name: string): number =>
  harness.events.emit.mock.calls.filter(([event]) => event === name).length;

/** Codigo de dominio de una HttpException con codedError. */
const codeOf = (err: unknown): string | undefined =>
  err instanceof HttpException
    ? (err.getResponse() as { code?: string }).code
    : undefined;

const availableOf = (err: unknown): unknown =>
  err instanceof HttpException
    ? (err.getResponse() as { extensions?: { available?: unknown } }).extensions
        ?.available
    : undefined;

const captureError = async (work: Promise<unknown>): Promise<unknown> => {
  try {
    await work;
  } catch (err) {
    return err;
  }
  throw new Error('se esperaba que la operacion fallara');
};

/** Balance vacio con el desglose completo, para comparar con toEqual. */
const EMPTY_BALANCE = {
  balance: 0,
  openingBalance: 0,
  incomesReceived: 0,
  expensesPaid: 0,
  oneOffIncomes: 0,
  oneOffExpenses: 0,
  goalDeposits: 0,
  goalWithdrawals: 0,
  releasedFromDeletedGoals: 0,
};

describe('MoneyFlowService', () => {
  describe('balance disponible', () => {
    it('sin movimientos es 0', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      expect(await harness.balance()).toEqual(EMPTY_BALANCE);
    });

    it('solo cuenta lo que Finanzas reporta como recibido y pagado', async () => {
      // El repo de Finanzas ya excluye pendiente y saltado: aqui llega solo
      // recibido/pagado. El filtro por estado se prueba contra la BD en e2e.
      const harness = await buildHarness({
        receivedCents: 100010,
        paidCents: 30005,
      });
      expect(await harness.balance()).toMatchObject({
        balance: 700.05,
        incomesReceived: 1000.1,
        expensesPaid: 300.05,
      });
    });

    it('abonos restan, retiros suman y el resultado se desglosa', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      await harness.service.createGoalTransaction(USER, depositInput(400));
      await harness.service.createGoalTransaction(USER, withdrawalInput(150));

      expect(await harness.balance()).toEqual({
        ...EMPTY_BALANCE,
        balance: 750,
        incomesReceived: 1000,
        goalDeposits: 400,
        goalWithdrawals: 150,
      });
    });

    it('una meta borrada devuelve lo ahorrado al balance', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      await harness.service.createGoalTransaction(USER, depositInput(300));
      await harness.service.createGoalTransaction(
        USER,
        depositInput(200, { goalUuid: OTHER_GOAL_UUID }),
      );
      expect((await harness.balance()).balance).toBe(500);

      await harness.service.deleteGoal(USER, OTHER_GOAL_UUID);

      // Los abonos de la meta borrada siguen contando (-200) y lo que tenia
      // vuelve al balance (+200).
      expect(await harness.balance()).toMatchObject({
        balance: 700,
        goalDeposits: 500,
        releasedFromDeletedGoals: 200,
      });
    });

    it('puede ser negativo si se pago mas de lo recibido', async () => {
      const harness = await buildHarness({
        receivedCents: 10000,
        paidCents: 25000,
      });
      expect((await harness.balance()).balance).toBe(-150);
    });
  });

  describe('abonos', () => {
    it('un abono igual al balance exacto pasa y deja el balance en 0', async () => {
      const harness = await buildHarness({ receivedCents: 70000 });

      await harness.service.createGoalTransaction(USER, depositInput(700));

      expect((await harness.balance()).balance).toBe(0);
      expect(harness.goal().currentAmount).toBe('700.00');
    });

    it('un abono de balance + 0.01 falla con INSUFFICIENT_BALANCE y no escribe nada', async () => {
      const harness = await buildHarness({ receivedCents: 70000 });

      const err = await captureError(
        harness.service.createGoalTransaction(USER, depositInput(700.01)),
      );

      expect(codeOf(err)).toBe('INSUFFICIENT_BALANCE');
      expect(availableOf(err)).toBe(700);
      expect(harness.store().transactions).toHaveLength(0);
      expect(harness.goal().currentAmount).toBe('0.00');
      expect(harness.events.emit).not.toHaveBeenCalled();
    });

    it('un balance negativo bloquea cualquier abono', async () => {
      const harness = await buildHarness({
        receivedCents: 0,
        paidCents: 5000,
      });

      const err = await captureError(
        harness.service.createGoalTransaction(USER, depositInput(0.01)),
      );

      expect(codeOf(err)).toBe('INSUFFICIENT_BALANCE');
      expect(availableOf(err)).toBe(-50);
    });

    it('compara en centavos: 0.1 + 0.2 sobre un balance de 0.3 pasa', async () => {
      const harness = await buildHarness({ receivedCents: 30 });

      await harness.service.createGoalTransaction(USER, depositInput(0.1));
      await harness.service.createGoalTransaction(USER, depositInput(0.2));

      expect((await harness.balance()).balance).toBe(0);
    });
  });

  describe('idempotencia', () => {
    it('la misma llave dos veces crea una sola transaccion, suma la meta una vez y emite una vez', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      const input = depositInput(100);

      const first = await harness.service.createGoalTransaction(USER, input);
      const second = await harness.service.createGoalTransaction(USER, {
        ...input,
      });

      expect(second.uuid).toBe(first.uuid);
      expect(second.goalUuid).toBe(GOAL_UUID);
      expect(harness.store().transactions).toHaveLength(1);
      expect(harness.goal().currentAmount).toBe('100.00');
      expect((await harness.balance()).balance).toBe(900);
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_CREATED)).toBe(1);
    });

    it('un reintento de un abono ya borrado no lo revive', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      const input = depositInput(100);
      const created = await harness.service.createGoalTransaction(USER, input);
      await harness.service.deleteGoalTransaction(USER, created.uuid);

      const retried = await harness.service.createGoalTransaction(USER, {
        ...input,
      });

      expect(retried.uuid).toBe(created.uuid);
      expect(harness.store().transactions).toHaveLength(1);
      expect(harness.goal().currentAmount).toBe('0.00');
      expect((await harness.balance()).balance).toBe(1000);
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_CREATED)).toBe(1);
    });

    it.each([
      ['otro monto', { amount: 101 }],
      ['otra meta', { goalUuid: OTHER_GOAL_UUID }],
      ['otro tipo', { type: TransactionType.WITHDRAWAL }],
    ])(
      'la misma llave con %s es Conflict y no aplica nada',
      async (_label, change) => {
        const harness = await buildHarness({ receivedCents: 100000 });
        const input = depositInput(100);
        await harness.service.createGoalTransaction(USER, input);

        await expect(
          harness.service.createGoalTransaction(USER, { ...input, ...change }),
        ).rejects.toBeInstanceOf(ConflictException);

        expect(harness.store().transactions).toHaveLength(1);
        expect(harness.goal().currentAmount).toBe('100.00');
        expect(harness.goal(2).currentAmount).toBe('0.00');
        expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_CREATED)).toBe(1);
      },
    );
  });

  describe('retiros', () => {
    it('un retiro mayor que lo ahorrado falla con WITHDRAWAL_EXCEEDS_SAVED', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      await harness.service.createGoalTransaction(USER, depositInput(200));

      const err = await captureError(
        harness.service.createGoalTransaction(USER, withdrawalInput(200.01)),
      );

      expect(codeOf(err)).toBe('WITHDRAWAL_EXCEEDS_SAVED');
      expect(availableOf(err)).toBe(200);
      expect(harness.goal().currentAmount).toBe('200.00');
      expect(harness.store().transactions).toHaveLength(1);
      expect((await harness.balance()).balance).toBe(800);
    });

    it('un retiro igual a lo ahorrado pasa y deja la meta en 0', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      await harness.service.createGoalTransaction(USER, depositInput(200));

      await harness.service.createGoalTransaction(USER, withdrawalInput(200));

      expect(harness.goal().currentAmount).toBe('0.00');
      expect(harness.goal().status).toBe(GoalStatus.PENDING);
      expect((await harness.balance()).balance).toBe(1000);
    });

    it('un retiro no exige balance: saca dinero de la meta, no del balance', async () => {
      const harness = await buildHarness({ receivedCents: 20000 });
      await harness.service.createGoalTransaction(USER, depositInput(200));
      harness.setFinance({ receivedCents: 0 });

      await harness.service.createGoalTransaction(USER, withdrawalInput(50));

      expect((await harness.balance()).balance).toBe(-150);
    });
  });

  describe('borrados', () => {
    it('borrar un abono ya retirado falla con DEPOSIT_ALREADY_WITHDRAWN', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      const deposit = await harness.service.createGoalTransaction(
        USER,
        depositInput(100),
      );
      await harness.service.createGoalTransaction(USER, withdrawalInput(60));

      const err = await captureError(
        harness.service.deleteGoalTransaction(USER, deposit.uuid),
      );

      expect(codeOf(err)).toBe('DEPOSIT_ALREADY_WITHDRAWN');
      expect(availableOf(err)).toBe(40);
      expect(harness.goal().currentAmount).toBe('40.00');
      expect((await harness.balance()).balance).toBe(960);
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_DELETED)).toBe(0);
    });

    it('borrar un abono devuelve el dinero una vez; borrarlo otra vez es NotFound', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      const deposit = await harness.service.createGoalTransaction(
        USER,
        depositInput(100),
      );
      expect((await harness.balance()).balance).toBe(900);

      await harness.service.deleteGoalTransaction(USER, deposit.uuid);
      expect((await harness.balance()).balance).toBe(1000);
      expect(harness.goal().currentAmount).toBe('0.00');

      await expect(
        harness.service.deleteGoalTransaction(USER, deposit.uuid),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect((await harness.balance()).balance).toBe(1000);
      expect(harness.goal().currentAmount).toBe('0.00');
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_DELETED)).toBe(1);
    });

    it('borrar un retiro sin saldo suficiente falla con INSUFFICIENT_BALANCE', async () => {
      const harness = await buildHarness({ receivedCents: 10000 });
      await harness.service.createGoalTransaction(USER, depositInput(100));
      const withdrawal = await harness.service.createGoalTransaction(
        USER,
        withdrawalInput(50),
      );
      // Se gasta lo que volvio al balance: borrar el retiro lo volveria a sacar.
      harness.setFinance({ paidCents: 5000 });

      const err = await captureError(
        harness.service.deleteGoalTransaction(USER, withdrawal.uuid),
      );

      expect(codeOf(err)).toBe('INSUFFICIENT_BALANCE');
      expect(availableOf(err)).toBe(0);
      expect(harness.goal().currentAmount).toBe('50.00');
      expect(
        harness.store().transactions.filter((t) => !t.deletedAt),
      ).toHaveLength(2);
    });

    it('borrar un retiro con saldo lo vuelve a poner en la meta', async () => {
      const harness = await buildHarness({ receivedCents: 10000 });
      await harness.service.createGoalTransaction(USER, depositInput(100));
      const withdrawal = await harness.service.createGoalTransaction(
        USER,
        withdrawalInput(50),
      );

      await harness.service.deleteGoalTransaction(USER, withdrawal.uuid);

      expect(harness.goal().currentAmount).toBe('100.00');
      expect((await harness.balance()).balance).toBe(0);
    });
  });

  describe('transaccion y eventos', () => {
    it('toma el lock del usuario primero y usa el mismo EntityManager en todo', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });

      const created = await harness.service.createGoalTransaction(
        USER,
        depositInput(100),
      );
      expect(harness.callOrder[0]).toBe('lock');

      harness.callOrder.length = 0;
      await harness.service.deleteGoalTransaction(USER, created.uuid);
      expect(harness.callOrder[0]).toBe('lock');

      expect(harness.managersSeen.length).toBeGreaterThan(0);
      expect(
        harness.managersSeen.every((used) => used === harness.manager),
      ).toBe(true);
    });

    it('emite GOAL_COMPLETED una sola vez aunque se siga abonando', async () => {
      const harness = await buildHarness({ receivedCents: 200000 });

      await harness.service.createGoalTransaction(USER, depositInput(1000));
      await harness.service.createGoalTransaction(USER, depositInput(10));

      expect(eventCount(harness, GOALS_EVENTS.GOAL_COMPLETED)).toBe(1);
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_CREATED)).toBe(2);
    });
  });

  describe('formula del balance: saldo inicial y puntuales', () => {
    it('saldo inicial sin configurar cuenta como 0', async () => {
      const harness = await buildHarness({
        receivedCents: 10000,
        openingCents: null,
      });
      expect(await harness.balance()).toEqual({
        ...EMPTY_BALANCE,
        balance: 100,
        incomesReceived: 100,
      });
    });

    it('el saldo inicial suma al balance', async () => {
      const harness = await buildHarness({
        receivedCents: 0,
        openingCents: 100050,
      });
      expect(await harness.balance()).toEqual({
        ...EMPTY_BALANCE,
        balance: 1000.5,
        openingBalance: 1000.5,
      });
    });

    it('un ingreso puntual suma y no toca lo recibido recurrente', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      harness.addOneOff(OneOffMovementType.INCOME, 5000);
      expect(await harness.balance()).toEqual({
        ...EMPTY_BALANCE,
        balance: 50,
        oneOffIncomes: 50,
      });
    });

    it('un gasto puntual resta y no toca lo pagado recurrente', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      harness.addOneOff(OneOffMovementType.EXPENSE, 2000);
      expect(await harness.balance()).toEqual({
        ...EMPTY_BALANCE,
        balance: -20,
        oneOffExpenses: 20,
      });
    });

    it('un puntual borrado deja de contar', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const income = harness.addOneOff(OneOffMovementType.INCOME, 5000);
      const expense = harness.addOneOff(OneOffMovementType.EXPENSE, 2000);
      expect((await harness.balance()).balance).toBe(30);

      harness.deleteOneOff(income);
      expect(await harness.balance()).toMatchObject({
        balance: -20,
        oneOffIncomes: 0,
      });
      harness.deleteOneOff(expense);
      expect(await harness.balance()).toEqual(EMPTY_BALANCE);
    });

    it('todos los componentes combinados, en centavos', async () => {
      const harness = await buildHarness({
        openingCents: 100000,
        receivedCents: 50010,
        paidCents: 20005,
      });
      harness.addOneOff(OneOffMovementType.INCOME, 1020);
      harness.addOneOff(OneOffMovementType.EXPENSE, 3030);
      await harness.service.createGoalTransaction(USER, depositInput(400));
      await harness.service.createGoalTransaction(USER, withdrawalInput(100));
      await harness.service.createGoalTransaction(
        USER,
        depositInput(250, { goalUuid: OTHER_GOAL_UUID }),
      );
      await harness.service.deleteGoal(USER, OTHER_GOAL_UUID);

      // 1000 + 500.10 - 200.05 + 10.20 - 30.30 - 650 + 100 + 250
      expect(await harness.balance()).toEqual({
        balance: 979.95,
        openingBalance: 1000,
        incomesReceived: 500.1,
        expensesPaid: 200.05,
        oneOffIncomes: 10.2,
        oneOffExpenses: 30.3,
        goalDeposits: 650,
        goalWithdrawals: 100,
        releasedFromDeletedGoals: 250,
      });
    });

    it('un abono puede usar el saldo inicial y los puntuales', async () => {
      const harness = await buildHarness({
        receivedCents: 0,
        openingCents: 100000,
      });
      harness.addOneOff(OneOffMovementType.EXPENSE, 20000);
      harness.addOneOff(OneOffMovementType.INCOME, 5000);

      await harness.service.createGoalTransaction(USER, depositInput(850));
      expect((await harness.balance()).balance).toBe(0);

      const err = await captureError(
        harness.service.createGoalTransaction(USER, depositInput(0.01)),
      );
      expect(codeOf(err)).toBe('INSUFFICIENT_BALANCE');
    });
  });

  describe('ahorro previo', () => {
    it('no cambia el balance: entra a la meta sin pasar por el', async () => {
      const harness = await buildHarness({ receivedCents: 0 });

      await harness.service.addPriorSavings(USER, priorSavingsInput(5000));

      expect(harness.goal().currentAmount).toBe('5000.00');
      expect(harness.goal().status).toBe(GoalStatus.COMPLETED);
      expect(await harness.balance()).toEqual(EMPTY_BALANCE);
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_CREATED)).toBe(1);
      expect(eventCount(harness, GOALS_EVENTS.GOAL_COMPLETED)).toBe(1);
    });

    it('al crear la meta entra en la misma transaccion y no toca el balance', async () => {
      const harness = await buildHarness({ receivedCents: 0 });

      const goal = await harness.service.createGoal(USER, {
        name: 'Viaje',
        targetAmount: 10000,
        priorSavings: 5000,
      });

      expect(harness.callOrder[0]).toBe('lock');
      expect(
        harness.managersSeen.every((used) => used === harness.manager),
      ).toBe(true);
      expect(goal.currentAmount).toBe('5000.00');
      expect(goal.status).toBe(GoalStatus.IN_PROGRESS);
      expect(harness.goal(goal.id).currentAmount).toBe('5000.00');
      const rows = harness
        .store()
        .transactions.filter((t) => t.goalId === goal.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].type).toBe(TransactionType.PRIOR_SAVINGS);
      expect(await harness.balance()).toEqual(EMPTY_BALANCE);
      expect(eventCount(harness, GOALS_EVENTS.GOAL_CREATED)).toBe(1);
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_CREATED)).toBe(1);
    });

    it('si el ahorro previo falla, la meta tampoco se crea', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      harness.txRepo.insert.mockRejectedValueOnce(new Error('insert fallo'));
      const goalsBefore = harness.store().goals.length;

      await expect(
        harness.service.createGoal(USER, {
          name: 'Viaje',
          targetAmount: 10000,
          priorSavings: 5000,
        }),
      ).rejects.toThrow('insert fallo');

      expect(harness.store().goals).toHaveLength(goalsBefore);
      expect(harness.store().transactions).toHaveLength(0);
      expect(harness.events.emit).not.toHaveBeenCalled();
    });

    it('un segundo ahorro previo vigente es PRIOR_SAVINGS_ALREADY_SET y no aplica nada', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      await harness.service.addPriorSavings(USER, priorSavingsInput(300));

      const err = await captureError(
        harness.service.addPriorSavings(USER, priorSavingsInput(200)),
      );

      expect(err).toBeInstanceOf(ConflictException);
      expect(codeOf(err)).toBe('PRIOR_SAVINGS_ALREADY_SET');
      expect(harness.store().transactions).toHaveLength(1);
      expect(harness.goal().currentAmount).toBe('300.00');
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_CREATED)).toBe(1);
    });

    it('la misma llave dos veces es idempotente: una fila, meta sumada una vez, un evento', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const input = priorSavingsInput(300);

      const first = await harness.service.addPriorSavings(USER, input);
      const second = await harness.service.addPriorSavings(USER, { ...input });

      expect(second.uuid).toBe(first.uuid);
      expect(harness.store().transactions).toHaveLength(1);
      expect(harness.goal().currentAmount).toBe('300.00');
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_CREATED)).toBe(1);
    });

    it('la misma llave con otro monto es Conflict', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const input = priorSavingsInput(300);
      await harness.service.addPriorSavings(USER, input);

      await expect(
        harness.service.addPriorSavings(USER, { ...input, amount: 301 }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(harness.goal().currentAmount).toBe('300.00');
    });

    it('la llave de un abono no sirve para un ahorro previo', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      const deposit = depositInput(100);
      await harness.service.createGoalTransaction(USER, deposit);

      await expect(
        harness.service.addPriorSavings(
          USER,
          priorSavingsInput(100, { idempotencyKey: deposit.idempotencyKey }),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(harness.goal().currentAmount).toBe('100.00');
    });

    it('borrarlo lo saca de la meta sin tocar el balance, y despues se puede volver a agregar', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const prior = await harness.service.addPriorSavings(
        USER,
        priorSavingsInput(300),
      );

      await harness.service.deleteGoalTransaction(USER, prior.uuid);
      expect(harness.goal().currentAmount).toBe('0.00');
      expect(await harness.balance()).toEqual(EMPTY_BALANCE);

      await harness.service.addPriorSavings(USER, priorSavingsInput(450));
      expect(harness.goal().currentAmount).toBe('450.00');
      expect(
        harness.store().transactions.filter((t) => !t.deletedAt),
      ).toHaveLength(1);
      expect(await harness.balance()).toEqual(EMPTY_BALANCE);
    });

    it('borrarlo cuando ya se retiro es DEPOSIT_ALREADY_WITHDRAWN', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const prior = await harness.service.addPriorSavings(
        USER,
        priorSavingsInput(300),
      );
      await harness.service.createGoalTransaction(USER, withdrawalInput(100));

      const err = await captureError(
        harness.service.deleteGoalTransaction(USER, prior.uuid),
      );

      expect(codeOf(err)).toBe('DEPOSIT_ALREADY_WITHDRAWN');
      expect(availableOf(err)).toBe(200);
      expect(harness.goal().currentAmount).toBe('200.00');
      expect((await harness.balance()).balance).toBe(100);
    });

    it('un retiro posterior si suma al balance (tope = lo que hay en la meta)', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      await harness.service.addPriorSavings(USER, priorSavingsInput(300));

      await harness.service.createGoalTransaction(USER, withdrawalInput(300));

      expect(harness.goal().currentAmount).toBe('0.00');
      expect(await harness.balance()).toMatchObject({
        balance: 300,
        goalWithdrawals: 300,
        goalDeposits: 0,
      });
    });

    it('createGoalTransaction no acepta PRIOR_SAVINGS (solo desde su propia operacion)', async () => {
      const harness = await buildHarness({ receivedCents: 0 });

      await expect(
        harness.service.createGoalTransaction(
          USER,
          depositInput(100, { type: TransactionType.PRIOR_SAVINGS }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(harness.store().transactions).toHaveLength(0);
      expect(harness.goal().currentAmount).toBe('0.00');
    });
  });

  describe('createGoal idempotente', () => {
    const GOAL_KEY = '5b0b8d5e-3f0c-4a53-9c9e-4a3a0f7f9e11';
    const goalInput = (
      overrides: Partial<CreateGoalInput> = {},
    ): CreateGoalInput => ({
      name: 'Viaje',
      targetAmount: 10000,
      priorSavings: 5000,
      idempotencyKey: GOAL_KEY,
      ...overrides,
    });
    const goalsCreatedBy = (harness: Harness): Goal[] =>
      harness.store().goals.filter((g) => g.idempotencyKey === GOAL_KEY);

    it('sin llave crea normalmente y no consulta por llave', async () => {
      const harness = await buildHarness({ receivedCents: 0 });

      const goal = await harness.service.createGoal(
        USER,
        goalInput({ idempotencyKey: undefined }),
      );

      expect(harness.goalRepo.findByIdempotencyKey).not.toHaveBeenCalled();
      expect(goal.idempotencyKey).toBeNull();
      expect(eventCount(harness, GOALS_EVENTS.GOAL_CREATED)).toBe(1);
    });

    it('un reintento con la misma llave devuelve la misma meta: ni segunda meta, ni segundo ahorro previo, ni eventos repetidos', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const first = await harness.service.createGoal(USER, goalInput());
      harness.events.emit.mockClear();
      harness.goalRepo.save.mockClear();
      harness.txRepo.insert.mockClear();

      const retried = await harness.service.createGoal(USER, goalInput());

      expect(retried.uuid).toBe(first.uuid);
      expect(goalsCreatedBy(harness)).toHaveLength(1);
      expect(
        harness
          .store()
          .transactions.filter((t) => t.type === TransactionType.PRIOR_SAVINGS),
      ).toHaveLength(1);
      expect(harness.goalRepo.save).not.toHaveBeenCalled();
      expect(harness.txRepo.insert).not.toHaveBeenCalled();
      expect(harness.events.emit).not.toHaveBeenCalled();
      // Chequeo y escritura en la misma transaccion, con el lock primero.
      expect(harness.callOrder[0]).toBe('lock');
    });

    it('la misma llave con otro contenido es Conflict y no crea nada', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      await harness.service.createGoal(USER, goalInput());
      harness.events.emit.mockClear();

      await expect(
        harness.service.createGoal(USER, goalInput({ targetAmount: 20000 })),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(goalsCreatedBy(harness)).toHaveLength(1);
      expect(harness.events.emit).not.toHaveBeenCalled();
    });

    it('un reintento tardio de una meta ya borrada no la revive ni crea otra', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const first = await harness.service.createGoal(USER, goalInput());
      await harness.service.deleteGoal(USER, first.uuid);
      harness.events.emit.mockClear();

      const retried = await harness.service.createGoal(USER, goalInput());

      expect(retried.uuid).toBe(first.uuid);
      expect(goalsCreatedBy(harness)).toHaveLength(1);
      expect(harness.events.emit).not.toHaveBeenCalled();
    });

    it('carrera: si el insert choca con el indice unico (23505) deshace todo, relee y devuelve la ganadora', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const winner = await harness.service.createGoal(USER, goalInput());
      harness.events.emit.mockClear();
      // La peticion gemela aun no hacia commit cuando esta chequeo la llave.
      harness.goalRepo.findByIdempotencyKey.mockResolvedValueOnce(null);
      harness.goalRepo.save.mockRejectedValueOnce(
        buildUniqueViolation('uq_goals_user_idempotencyKey'),
      );
      const transactionsBefore = harness.store().transactions.length;

      const result = await harness.service.createGoal(USER, goalInput());

      expect(result.uuid).toBe(winner.uuid);
      expect(goalsCreatedBy(harness)).toHaveLength(1);
      expect(harness.store().transactions).toHaveLength(transactionsBefore);
      expect(harness.events.emit).not.toHaveBeenCalled();
    });
  });

  describe('meta borrada: libera lo que tenia', () => {
    it('con solo abonos, el balance queda igual que antes de crearla', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      const before = (await harness.balance()).balance;
      const goal = await harness.service.createGoal(USER, {
        name: 'Temporal',
        targetAmount: 1000,
      });
      await harness.service.createGoalTransaction(
        USER,
        depositInput(300, { goalUuid: goal.uuid }),
      );
      await harness.service.createGoalTransaction(
        USER,
        depositInput(200, { goalUuid: goal.uuid }),
      );
      expect((await harness.balance()).balance).toBe(before - 500);

      await harness.service.deleteGoal(USER, goal.uuid);

      expect(await harness.balance()).toMatchObject({
        balance: before,
        goalDeposits: 500,
        releasedFromDeletedGoals: 500,
      });
    });

    it('ahorro previo 5000 + retiro 2000 + borrar: el balance sube 5000', async () => {
      const harness = await buildHarness({ receivedCents: 0 });
      const start = (await harness.balance()).balance;
      const goal = await harness.service.createGoal(USER, {
        name: 'Carro',
        targetAmount: 20000,
        priorSavings: 5000,
      });
      expect((await harness.balance()).balance).toBe(start);

      await harness.service.createGoalTransaction(
        USER,
        withdrawalInput(2000, { goalUuid: goal.uuid }),
      );
      expect((await harness.balance()).balance).toBe(start + 2000);

      await harness.service.deleteGoal(USER, goal.uuid);

      expect(await harness.balance()).toMatchObject({
        balance: start + 5000,
        goalWithdrawals: 2000,
        releasedFromDeletedGoals: 3000,
      });
    });

    it('los movimientos de una meta borrada quedan congelados: borrarlos es NotFound y no mueve dinero', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      const deposit = await harness.service.createGoalTransaction(
        USER,
        depositInput(300),
      );
      const withdrawal = await harness.service.createGoalTransaction(
        USER,
        withdrawalInput(100),
      );
      await harness.service.deleteGoal(USER, GOAL_UUID);
      const released = await harness.balance();
      expect(released.balance).toBe(1000);

      for (const tx of [deposit, withdrawal]) {
        await expect(
          harness.service.deleteGoalTransaction(USER, tx.uuid),
        ).rejects.toBeInstanceOf(NotFoundException);
      }

      expect(await harness.balance()).toEqual(released);
      expect(
        harness.store().transactions.filter((t) => !t.deletedAt),
      ).toHaveLength(2);
      expect(eventCount(harness, GOALS_EVENTS.TRANSACTION_DELETED)).toBe(0);
    });

    it('una meta borrada no admite abonos, retiros ni ahorro previo', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      await harness.service.createGoalTransaction(USER, depositInput(300));
      await harness.service.deleteGoal(USER, GOAL_UUID);
      const released = await harness.balance();

      for (const attempt of [
        harness.service.createGoalTransaction(USER, depositInput(10)),
        harness.service.createGoalTransaction(USER, withdrawalInput(10)),
        harness.service.addPriorSavings(USER, priorSavingsInput(10)),
      ]) {
        await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
      }
      expect(await harness.balance()).toEqual(released);
    });

    it('borrar la meta toma el lock primero, usa el mismo manager y emite GOAL_DELETED una vez', async () => {
      const harness = await buildHarness({ receivedCents: 100000 });
      harness.callOrder.length = 0;
      harness.managersSeen.length = 0;

      await harness.service.deleteGoal(USER, GOAL_UUID);

      expect(harness.callOrder[0]).toBe('lock');
      expect(
        harness.managersSeen.every((used) => used === harness.manager),
      ).toBe(true);
      expect(eventCount(harness, GOALS_EVENTS.GOAL_DELETED)).toBe(1);
      await expect(
        harness.service.deleteGoal(USER, GOAL_UUID),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(eventCount(harness, GOALS_EVENTS.GOAL_DELETED)).toBe(1);
    });
  });
});
