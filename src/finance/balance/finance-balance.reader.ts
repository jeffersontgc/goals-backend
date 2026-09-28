import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { toCents } from '@/common/utils/money.util';
import { ExpenseMonthRepository } from '@/finance/expense-month/expense-month.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';
import { OneOffMovementRepository } from '@/finance/one-off/one-off-movement.repository';
import { OpeningBalanceRepository } from '@/finance/opening-balance/opening-balance.repository';

/** Dinero real de Finanzas, acumulado de todos los meses, en centavos. */
export interface FinanceRealTotals {
  /** Saldo inicial; 0 si aun no esta configurado. */
  openingCents: number;
  receivedCents: number;
  paidCents: number;
  oneOffIncomeCents: number;
  oneOffExpenseCents: number;
}

/**
 * Lectura que Finanzas expone para el balance disponible. Solo lee: el balance
 * se DERIVA de las fuentes (saldo inicial, estados del mes y puntuales), nunca
 * se copia a otra tabla. Cada fuente se cuenta una sola vez: un puntual no
 * tiene fila de estado del mes ni un ingreso recurrente tiene puntual.
 */
@Injectable()
export class FinanceBalanceReader {
  constructor(
    private readonly incomeMonths: IncomeMonthRepository,
    private readonly expenseMonths: ExpenseMonthRepository,
    private readonly openingBalances: OpeningBalanceRepository,
    private readonly oneOffMovements: OneOffMovementRepository,
  ) {}

  async getRealTotals(
    userId: number,
    manager?: EntityManager,
  ): Promise<FinanceRealTotals> {
    const [received, paid, opening, oneOff] = await Promise.all([
      this.incomeMonths.sumReceivedByUser(userId, manager),
      this.expenseMonths.sumPaidByUser(userId, manager),
      this.openingBalances.findAmountByUser(userId, manager),
      this.oneOffMovements.sumByUser(userId, manager),
    ]);
    return {
      openingCents: opening === null ? 0 : toCents(opening),
      receivedCents: toCents(received),
      paidCents: toCents(paid),
      oneOffIncomeCents: toCents(oneOff.incomes),
      oneOffExpenseCents: toCents(oneOff.expenses),
    };
  }
}
