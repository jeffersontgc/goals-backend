import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import {
  currentMonthKey,
  previousMonthKey,
} from '@/common/utils/month-window.util';
import { UsersService } from '@/core/users/users.service';

import { AnalyticsFinanceRepository } from './analytics-finance.repository';
import { AnalyticsFinanceService } from './analytics-finance.service';

@Injectable()
export class FinanceAnalyticsReconcileService {
  private readonly logger = new Logger(FinanceAnalyticsReconcileService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly repo: AnalyticsFinanceRepository,
    private readonly svc: AnalyticsFinanceService,
  ) {}

  /** Diez minutos despues del de Metas, para no competir por la base. */
  @Cron('0 10 1 * *', { timeZone: 'UTC' })
  async monthly(): Promise<void> {
    const ym = previousMonthKey(currentMonthKey('UTC'));
    this.logger.log(`reconciliando analiticas de Finanzas para ${ym}`);
    try {
      await this.rebuild(ym);
    } catch (err) {
      this.logger.error(`fallo la reconciliacion de ${ym}`, err as Error);
    }
  }

  async rebuild(yearMonth: string): Promise<void> {
    // Un snapshot por usuario que tuvo actividad en el mes. forMonth ya sabe
    // calcular todo; aqui solo se persiste para que la lectura del historico no
    // tenga que recalcular meses viejos.
    const users = await this.usersService.findAllActiveWithTimezone();

    for (const user of users) {
      const row = await this.svc.forMonth(user as never, yearMonth);
      await this.repo.upsertSnapshot(user.id, yearMonth, {
        totalExpensesPlanned: row.totalExpensesPlanned,
        totalExpensesPaid: row.totalExpensesPaid,
        totalExpensesSkipped: row.totalExpensesSkipped,
        totalIncomesPlanned: row.totalIncomesPlanned,
        totalIncomesReceived: row.totalIncomesReceived,
        netCashFlow: row.netCashFlow,
        expensesByCategory: row.expensesByCategory,
        incomesByCategory: row.incomesByCategory,
      });
    }
  }
}
