import { TransactionType } from '@/common/enums';

import { AnalyticsGoalsListener } from './analytics-goals.listener';
import { AnalyticsGoalsDelta } from './analytics-goals.repository';
import { AnalyticsGoalsService } from './analytics-goals.service';

type Totals = Required<
  Pick<AnalyticsGoalsDelta, 'totalDeposits' | 'totalWithdrawals' | 'netSavings'>
>;

/** Servicio falso que acumula los deltas por mes, como el UPSERT real. */
const buildListener = () => {
  const totalsByMonth = new Map<string, Totals>();
  const upsertDelta = jest.fn(
    async (_userId: number, yearMonth: string, delta: AnalyticsGoalsDelta) => {
      const current = totalsByMonth.get(yearMonth) ?? {
        totalDeposits: 0,
        totalWithdrawals: 0,
        netSavings: 0,
      };
      totalsByMonth.set(yearMonth, {
        totalDeposits: current.totalDeposits + (delta.totalDeposits ?? 0),
        totalWithdrawals:
          current.totalWithdrawals + (delta.totalWithdrawals ?? 0),
        netSavings: current.netSavings + (delta.netSavings ?? 0),
      });
    },
  );
  const service = { upsertDelta } as unknown as AnalyticsGoalsService;
  return { listener: new AnalyticsGoalsListener(service), totalsByMonth };
};

const ZERO: Totals = { totalDeposits: 0, totalWithdrawals: 0, netSavings: 0 };

describe('AnalyticsGoalsListener', () => {
  it('crear y borrar un abono deja los totales como estaban', async () => {
    const { listener, totalsByMonth } = buildListener();
    const transaction = {
      amount: '100.00',
      type: TransactionType.DEPOSIT,
      createdAt: new Date('2026-09-10T12:00:00Z'),
    };

    await listener.onTransaction({ userId: 7, transaction });
    expect(totalsByMonth.get('2026-09')).toEqual({
      totalDeposits: 100,
      totalWithdrawals: 0,
      netSavings: 100,
    });

    await listener.onTransactionDeleted({ userId: 7, snapshot: transaction });
    expect(totalsByMonth.get('2026-09')).toEqual(ZERO);
  });

  it('crear y borrar un retiro (monto firmado negativo) deja los totales como estaban', async () => {
    const { listener, totalsByMonth } = buildListener();
    const transaction = {
      amount: '-40.00',
      type: TransactionType.WITHDRAWAL,
      createdAt: new Date('2026-09-10T12:00:00Z'),
    };

    await listener.onTransaction({ userId: 7, transaction });
    await listener.onTransactionDeleted({ userId: 7, snapshot: transaction });

    expect(totalsByMonth.get('2026-09')).toEqual(ZERO);
  });

  it('revierte en el mes en que se CREO la transaccion, no en el actual', async () => {
    const { listener, totalsByMonth } = buildListener();
    const transaction = {
      amount: '100.00',
      type: TransactionType.DEPOSIT,
      createdAt: new Date('2026-01-31T23:00:00Z'),
    };

    await listener.onTransaction({ userId: 7, transaction });
    await listener.onTransactionDeleted({ userId: 7, snapshot: transaction });

    expect([...totalsByMonth.keys()]).toEqual(['2026-01']);
    expect(totalsByMonth.get('2026-01')).toEqual(ZERO);
  });

  it('el ahorro previo no cuenta como abono del mes, ni al crearlo ni al borrarlo', async () => {
    const { listener, totalsByMonth } = buildListener();
    const transaction = {
      amount: '5000.00',
      type: TransactionType.PRIOR_SAVINGS,
      createdAt: new Date('2026-09-10T12:00:00Z'),
    };

    await listener.onTransaction({ userId: 7, transaction });
    await listener.onTransactionDeleted({ userId: 7, snapshot: transaction });

    expect(totalsByMonth.get('2026-09') ?? ZERO).toEqual(ZERO);
  });
});
