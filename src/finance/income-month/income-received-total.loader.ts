import { Injectable } from '@nestjs/common';

import { toCents } from '@/common/utils/money.util';

import { IncomeMonthRepository } from './income-month.repository';

interface PendingBatch {
  incomeIds: Set<number>;
  totalsCents: Promise<Map<number, number>>;
}

/**
 * Agrupa en UNA consulta los `receivedTotal` que pide una misma peticion
 * GraphQL (una lista de ingresos resuelve el campo una vez por fila: sin esto
 * seria N+1). Es un DataLoader minimo, por peticion y SIN cache: el lote se
 * cierra en el siguiente ciclo del event loop y se descarta, asi una segunda
 * mutacion en el mismo documento no lee un total viejo.
 *
 * El lote se indexa por el objeto `req`: dos peticiones concurrentes nunca
 * comparten lote, aunque el servicio sea singleton.
 */
@Injectable()
export class IncomeReceivedTotalLoader {
  private readonly batches = new WeakMap<object, PendingBatch>();

  constructor(private readonly incomeMonths: IncomeMonthRepository) {}

  /** Total recibido del ingreso, en centavos. */
  async loadCents(
    requestKey: object,
    userId: number,
    incomeId: number,
  ): Promise<number> {
    const batch = this.batchFor(requestKey, userId);
    batch.incomeIds.add(incomeId);
    const totals = await batch.totalsCents;
    return totals.get(incomeId) ?? 0;
  }

  private batchFor(requestKey: object, userId: number): PendingBatch {
    const pending = this.batches.get(requestKey);
    if (pending) return pending;

    const incomeIds = new Set<number>();
    const totalsCents = new Promise<Map<number, number>>((resolve, reject) => {
      setImmediate(() => {
        this.batches.delete(requestKey);
        this.incomeMonths
          .sumReceivedByIncomes(userId, [...incomeIds])
          .then((rows) =>
            resolve(
              new Map(
                rows.map((row) => [Number(row.incomeId), toCents(row.total)]),
              ),
            ),
          )
          .catch(reject);
      });
    });
    const batch = { incomeIds, totalsCents };
    this.batches.set(requestKey, batch);
    return batch;
  }
}
