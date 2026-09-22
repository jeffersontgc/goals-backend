import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import {
  currentMonthKey,
  previousMonthKey,
} from '@/common/utils/month-window.util';

import { AnalyticsGoalsRepository } from './analytics-goals.repository';

@Injectable()
export class GoalsAnalyticsReconcileService {
  private readonly logger = new Logger(GoalsAnalyticsReconcileService.name);

  constructor(private readonly repo: AnalyticsGoalsRepository) {}

  @Cron('0 5 1 * *', { timeZone: 'UTC' })
  async monthly(): Promise<void> {
    const ym = previousMonthKey(currentMonthKey('UTC'));
    this.logger.log(`reconciliando analiticas de Metas para ${ym}`);
    try {
      await this.rebuild(ym);
    } catch (err) {
      // Un cron que relanza tumba el proceso: se loguea y se traga.
      this.logger.error(`fallo la reconciliacion de ${ym}`, err as Error);
    }
  }

  async rebuild(yearMonth: string): Promise<void> {
    await this.rebuildGoals(yearMonth);
  }

  private async rebuildGoals(yearMonth: string): Promise<void> {
    await this.repo.rebuildTransactionTotals(yearMonth);
    await this.repo.rebuildGoalCounts(yearMonth);
  }
}
