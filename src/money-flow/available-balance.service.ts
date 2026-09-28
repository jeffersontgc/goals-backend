import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { fromCents } from '@/common/utils/money.util';
import { FinanceBalanceReader } from '@/finance/balance/finance-balance.reader';
import { TransactionsService } from '@/goals/transaction/transactions.service';

import { AvailableBalance } from './types/available-balance.type';

/** Desglose del balance en centavos enteros. */
export interface BalanceBreakdown {
  balanceCents: number;
  openingCents: number;
  receivedCents: number;
  paidCents: number;
  oneOffIncomeCents: number;
  oneOffExpenseCents: number;
  depositsCents: number;
  withdrawalsCents: number;
  releasedCents: number;
}

/**
 * Balance disponible =
 *     saldo inicial (0 si no esta configurado)
 *   + ingresos RECIBIDOS - gastos PAGADOS
 *   + ingresos puntuales - gastos puntuales
 *   - abonos + retiros            (de TODAS las metas, incluidas las borradas)
 *   + currentAmount de las metas BORRADAS (lo que tenian vuelve al balance)
 *
 * El ahorro previo no entra: nunca paso por el balance. Una meta borrada con
 * solo abonos suma -abonos + abonos = 0; con ahorro previo P y retiro R suma
 * +R + (P - R) = +P.
 *
 * Se deriva en vivo de las fuentes de verdad de cada dominio: no existe ninguna
 * fila espejo que pueda duplicarse.
 */
@Injectable()
export class AvailableBalanceService {
  constructor(
    private readonly finance: FinanceBalanceReader,
    private readonly transactions: TransactionsService,
  ) {}

  async getBreakdown(
    userId: number,
    manager?: EntityManager,
  ): Promise<BalanceBreakdown> {
    const finance = await this.finance.getRealTotals(userId, manager);
    const goals = await this.transactions.getSavedTotals(userId, manager);
    return {
      balanceCents:
        finance.openingCents +
        finance.receivedCents -
        finance.paidCents +
        finance.oneOffIncomeCents -
        finance.oneOffExpenseCents -
        goals.depositsCents +
        goals.withdrawalsCents +
        goals.releasedCents,
      ...finance,
      ...goals,
    };
  }

  async getAvailableBalance(userId: number): Promise<AvailableBalance> {
    const breakdown = await this.getBreakdown(userId);
    return {
      balance: fromCents(breakdown.balanceCents),
      openingBalance: fromCents(breakdown.openingCents),
      incomesReceived: fromCents(breakdown.receivedCents),
      expensesPaid: fromCents(breakdown.paidCents),
      oneOffIncomes: fromCents(breakdown.oneOffIncomeCents),
      oneOffExpenses: fromCents(breakdown.oneOffExpenseCents),
      goalDeposits: fromCents(breakdown.depositsCents),
      goalWithdrawals: fromCents(breakdown.withdrawalsCents),
      releasedFromDeletedGoals: fromCents(breakdown.releasedCents),
    };
  }
}
