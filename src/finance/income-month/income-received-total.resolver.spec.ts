import { Test } from '@nestjs/testing';

import { User } from '@/core/users/entities/user.entity';
import { Income } from '@/finance/income/entities/income.entity';

import { IncomeMonthRepository } from './income-month.repository';
import { IncomeReceivedTotalLoader } from './income-received-total.loader';
import { IncomeReceivedTotalResolver } from './income-received-total.resolver';

const USER = { id: 7 } as User;

interface StatusRow {
  incomeId: number;
  status: 'received' | 'pending' | 'skipped';
  amountCents: number;
}

/**
 * El repo falso aplica la regla del SQL: solo filas RECEIVED de los ids
 * pedidos, sumadas por ingreso. La vigencia y el deletedAt se prueban contra la
 * BD en e2e.
 */
const buildResolver = async (statuses: StatusRow[]) => {
  const sumReceivedByIncomes = jest.fn(
    async (_userId: number, incomeIds: number[]) =>
      incomeIds
        .map((incomeId) => ({
          incomeId,
          cents: statuses
            .filter(
              (row) => row.incomeId === incomeId && row.status === 'received',
            )
            .reduce((acc, row) => acc + row.amountCents, 0),
        }))
        .filter((row) => row.cents > 0)
        .map((row) => ({
          incomeId: row.incomeId,
          total: (row.cents / 100).toFixed(2),
        })),
  );
  const moduleRef = await Test.createTestingModule({
    providers: [
      IncomeReceivedTotalResolver,
      IncomeReceivedTotalLoader,
      {
        provide: IncomeMonthRepository,
        useValue: { sumReceivedByIncomes },
      },
    ],
  }).compile();
  return {
    resolver: moduleRef.get(IncomeReceivedTotalResolver),
    sumReceivedByIncomes,
  };
};

const income = (id: number): Income => ({ id }) as Income;

describe('Income.receivedTotal', () => {
  it('suma todos los meses RECEIVED del ingreso y nada mas', async () => {
    const { resolver } = await buildResolver([
      { incomeId: 1, status: 'received', amountCents: 100000 },
      { incomeId: 1, status: 'received', amountCents: 120050 },
      { incomeId: 1, status: 'pending', amountCents: 100000 },
      { incomeId: 1, status: 'skipped', amountCents: 100000 },
      { incomeId: 2, status: 'received', amountCents: 99900 },
    ]);

    const total = await resolver.receivedTotal(income(1), USER, {});

    expect(total).toBe(2200.5);
  });

  it('un ingreso sin meses recibidos da 0', async () => {
    const { resolver } = await buildResolver([
      { incomeId: 1, status: 'pending', amountCents: 100000 },
    ]);
    expect(await resolver.receivedTotal(income(1), USER, {})).toBe(0);
  });

  it('una lista de ingresos de la misma peticion hace UNA sola consulta', async () => {
    const { resolver, sumReceivedByIncomes } = await buildResolver([
      { incomeId: 1, status: 'received', amountCents: 1000 },
      { incomeId: 2, status: 'received', amountCents: 2000 },
      { incomeId: 3, status: 'received', amountCents: 3000 },
    ]);
    const request = {};

    const totals = await Promise.all(
      [1, 2, 3].map((id) => resolver.receivedTotal(income(id), USER, request)),
    );

    expect(totals).toEqual([10, 20, 30]);
    expect(sumReceivedByIncomes).toHaveBeenCalledTimes(1);
    expect(sumReceivedByIncomes).toHaveBeenCalledWith(USER.id, [1, 2, 3]);
  });

  it('no reutiliza el lote entre peticiones ni despues de cerrarlo', async () => {
    const { resolver, sumReceivedByIncomes } = await buildResolver([
      { incomeId: 1, status: 'received', amountCents: 1000 },
    ]);
    const request = {};

    await resolver.receivedTotal(income(1), USER, request);
    await resolver.receivedTotal(income(1), USER, request);
    await resolver.receivedTotal(income(1), USER, {});

    expect(sumReceivedByIncomes).toHaveBeenCalledTimes(3);
  });
});
