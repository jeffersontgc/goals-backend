import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { ExpenseMonthStatus } from '@/common/enums';
import { isActiveInMonth, isMonthKey } from '@/common/utils/month-window.util';
import { User } from '@/core/users/entities/user.entity';
import { FixedExpenseRepository } from '@/finance/fixed-expense/fixed-expense.repository';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import {
  ExpenseMonthRepository,
  ExpenseMonthPlanRow,
} from './expense-month.repository';
import {
  ExpenseMonthPlan,
  ExpenseMonthPlanItem,
} from './types/expense-month-plan.type';

@Injectable()
export class MonthExpenseStatusService {
  constructor(
    private readonly months: ExpenseMonthRepository,
    private readonly expenses: FixedExpenseRepository,
    private readonly events: EventEmitter2,
  ) {}

  async plan(user: User, monthKey: string): Promise<ExpenseMonthPlan> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException('monthKey debe tener formato YYYY-MM');
    }
    const rows = await this.months.findPlan(user.id, monthKey);
    return { monthKey, items: rows.map(toPlanItem) };
  }

  async set(
    user: User,
    expenseUuid: string,
    monthKey: string,
    next: ExpenseMonthStatus,
  ): Promise<ExpenseMonthPlanItem> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException('monthKey debe tener formato YYYY-MM');
    }

    const expense = await this.expenses.findByUuid(expenseUuid);
    if (!expense) throw new NotFoundException();
    if (expense.userId !== user.id) throw new ForbiddenException();

    if (!isActiveInMonth(expense.activeFrom, expense.activeTo, monthKey)) {
      throw new BadRequestException(`el gasto no esta vigente en ${monthKey}`);
    }

    let row = await this.months.findStatusRow(expense.id, monthKey);
    const prev = row?.status ?? ExpenseMonthStatus.PENDING;

    if (!row) {
      // Primera vez que se toca este mes: se congela el monto vigente. A partir
      // de aqui, editar la plantilla no reescribe lo que paso en este mes.
      row = this.months.create({
        uuid: uuidv4(),
        userId: user.id,
        expenseId: expense.id,
        monthKey,
        status: next,
        amount: expense.amount,
        paidAt: next === ExpenseMonthStatus.PAID ? new Date() : null,
      });
    } else {
      row.status = next;
      row.paidAt = next === ExpenseMonthStatus.PAID ? new Date() : null;
      // row.amount NO se toca: es el monto del momento en que se registro.
    }
    const saved = await this.months.saveStatus(row);

    this.events.emit(FINANCE_EVENTS.EXPENSE_STATUS_CHANGED, {
      userId: user.id,
      expenseId: expense.id,
      expenseUuid: expense.uuid,
      monthKey,
      prev,
      next,
      name: expense.name,
      amount: Number(saved.amount),
    });

    return {
      expenseUuid: expense.uuid,
      name: expense.name,
      amount: Number(saved.amount),
      dueDay: expense.dueDay ?? null,
      category: expense.category,
      notes: expense.notes ?? null,
      notifyEnabled: expense.notifyEnabled,
      status: saved.status,
      paidAt: saved.paidAt,
    };
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.months.deleteAllByUser(userId, manager);
  }
}

const toPlanItem = (row: ExpenseMonthPlanRow): ExpenseMonthPlanItem => ({
  expenseUuid: row.expenseUuid,
  name: row.name,
  // numeric de Postgres llega como string
  amount: Number(row.amount),
  dueDay: row.dueDay,
  category: row.category,
  notes: row.notes,
  notifyEnabled: row.notifyEnabled,
  status: row.status,
  paidAt: row.paidAt,
});
