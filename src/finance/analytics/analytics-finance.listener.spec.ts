import { OneOffMovementType } from '@/common/enums';

import { AnalyticsFinanceListener } from './analytics-finance.listener';
import { AnalyticsFinanceDelta } from './analytics-finance.repository';
import { AnalyticsFinanceService } from './analytics-finance.service';

/** Servicio falso que acumula el netCashFlow por mes (en centavos), como el UPSERT real. */
const buildListener = () => {
  const cashFlowCentsByMonth = new Map<string, number>();
  const upsertDelta = jest.fn(
    async (
      _userId: number,
      yearMonth: string,
      delta: AnalyticsFinanceDelta,
    ) => {
      const current = cashFlowCentsByMonth.get(yearMonth) ?? 0;
      cashFlowCentsByMonth.set(
        yearMonth,
        current + Math.round((delta.netCashFlow ?? 0) * 100),
      );
    },
  );
  const service = { upsertDelta } as unknown as AnalyticsFinanceService;
  return {
    listener: new AnalyticsFinanceListener(service),
    cashFlowCentsByMonth,
  };
};

describe('AnalyticsFinanceListener (puntuales)', () => {
  it.each([
    [OneOffMovementType.INCOME, 5010],
    [OneOffMovementType.EXPENSE, -5010],
  ])(
    'crear y borrar un %s deja el mes como estaba',
    async (type, expectedCents) => {
      const { listener, cashFlowCentsByMonth } = buildListener();
      const movement = { type, amount: '50.10', date: '2026-03-15' };

      await listener.onOneOffCreated({ userId: 7, movement });
      expect(cashFlowCentsByMonth.get('2026-03')).toBe(expectedCents);

      await listener.onOneOffDeleted({ userId: 7, snapshot: movement });
      expect(cashFlowCentsByMonth.get('2026-03')).toBe(0);
    },
  );

  it('crear, borrar y volver a crear cuenta una sola vez', async () => {
    const { listener, cashFlowCentsByMonth } = buildListener();
    const movement = {
      type: OneOffMovementType.INCOME,
      amount: '20.00',
      date: '2026-03-15',
    };

    await listener.onOneOffCreated({ userId: 7, movement });
    await listener.onOneOffDeleted({ userId: 7, snapshot: movement });
    await listener.onOneOffCreated({ userId: 7, movement });

    expect(cashFlowCentsByMonth.get('2026-03')).toBe(2000);
  });

  it('editar la fecha mueve el importe de mes sin duplicarlo', async () => {
    const { listener, cashFlowCentsByMonth } = buildListener();
    const before = {
      type: OneOffMovementType.EXPENSE,
      amount: '30.00',
      date: '2026-03-31',
    };
    const after = { ...before, amount: '35.00', date: '2026-04-01' };

    await listener.onOneOffCreated({ userId: 7, movement: before });
    await listener.onOneOffUpdated({ userId: 7, before, after });

    expect(cashFlowCentsByMonth.get('2026-03')).toBe(0);
    expect(cashFlowCentsByMonth.get('2026-04')).toBe(-3500);
  });
});
