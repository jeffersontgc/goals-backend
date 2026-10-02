import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { LinkedReminderSource } from './reminder.enums';
import { RemindersRepository } from './reminders.repository';

interface ExpenseDeletedPayload {
  userId: number;
  expenseId: number;
  snapshot: unknown;
}

interface IncomeDeletedPayload {
  userId: number;
  incomeId: number;
  snapshot: unknown;
}

/**
 * Al borrar un gasto o ingreso se quita su recordatorio ligado (borrado
 * logico). Los avisos ya enviados quedan como historial; el borrado de cuenta
 * los elimina. Finance no conoce reminders: llega por evento.
 */
@Injectable()
export class RemindersListener {
  private readonly logger = new Logger(RemindersListener.name);

  constructor(private readonly reminders: RemindersRepository) {}

  @OnEvent(FINANCE_EVENTS.EXPENSE_DELETED)
  async onExpenseDeleted(payload: ExpenseDeletedPayload): Promise<void> {
    try {
      await this.reminders.deleteLinkedBySource(
        LinkedReminderSource.EXPENSE,
        payload.expenseId,
      );
    } catch (error) {
      this.logger.error(
        `no se pudo quitar el recordatorio del gasto ${payload.expenseId} (usuario ${payload.userId})`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  @OnEvent(FINANCE_EVENTS.INCOME_DELETED)
  async onIncomeDeleted(payload: IncomeDeletedPayload): Promise<void> {
    try {
      await this.reminders.deleteLinkedBySource(
        LinkedReminderSource.INCOME,
        payload.incomeId,
      );
    } catch (error) {
      this.logger.error(
        `no se pudo quitar el recordatorio del ingreso ${payload.incomeId} (usuario ${payload.userId})`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
