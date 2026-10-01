import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { IncomeMonthStatus } from '@/common/enums';
import { isActiveInMonth, isMonthKey } from '@/common/utils/month-window.util';
import { User } from '@/core/users/entities/user.entity';
import { IncomeRepository } from '@/finance/income/income.repository';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import {
  IncomeMonthRepository,
  IncomeMonthPlanRow,
} from './income-month.repository';
import {
  IncomeMonthPlan,
  IncomeMonthPlanItem,
} from './types/income-month-plan.type';

@Injectable()
export class MonthIncomeStatusService {
  constructor(
    private readonly months: IncomeMonthRepository,
    private readonly incomes: IncomeRepository,
    private readonly events: EventEmitter2,
  ) {}

  async plan(user: User, monthKey: string): Promise<IncomeMonthPlan> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException('monthKey debe tener formato YYYY-MM');
    }
    const rows = await this.months.findPlan(user.id, monthKey);
    return { monthKey, items: rows.map(toPlanItem) };
  }

  async set(
    user: User,
    incomeUuid: string,
    monthKey: string,
    next: IncomeMonthStatus,
  ): Promise<IncomeMonthPlanItem> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException('monthKey debe tener formato YYYY-MM');
    }

    const income = await this.incomes.findByUuid(incomeUuid);
    if (!income) throw new NotFoundException();
    if (income.userId !== user.id) throw new ForbiddenException();

    if (!isActiveInMonth(income.activeFrom, income.activeTo, monthKey)) {
      throw new BadRequestException(
        `el ingreso no esta vigente en ${monthKey}`,
      );
    }

    let row = await this.months.findStatusRow(income.id, monthKey);
    const prev = row?.status ?? IncomeMonthStatus.PENDING;

    if (!row) {
      row = this.months.create({
        uuid: uuidv4(),
        userId: user.id,
        incomeId: income.id,
        monthKey,
        status: next,
        amount: income.amount,
        receivedAt: next === IncomeMonthStatus.RECEIVED ? new Date() : null,
      });
    } else {
      row.status = next;
      row.receivedAt = next === IncomeMonthStatus.RECEIVED ? new Date() : null;
      // row.amount NO se toca.
    }
    const saved = await this.months.saveStatus(row);

    this.events.emit(FINANCE_EVENTS.INCOME_STATUS_CHANGED, {
      userId: user.id,
      incomeId: income.id,
      incomeUuid: income.uuid,
      monthKey,
      prev,
      next,
      name: income.name,
      amount: Number(saved.amount),
    });

    return {
      incomeUuid: income.uuid,
      name: income.name,
      amount: Number(saved.amount),
      receiveDay: income.receiveDay ?? null,
      category: income.category,
      notes: income.notes ?? null,
      notifyEnabled: income.notifyEnabled,
      status: saved.status,
      receivedAt: saved.receivedAt,
    };
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.months.deleteAllByUser(userId, manager);
  }
}

const toPlanItem = (row: IncomeMonthPlanRow): IncomeMonthPlanItem => ({
  incomeUuid: row.incomeUuid,
  name: row.name,
  // numeric de Postgres llega como string
  amount: Number(row.amount),
  receiveDay: row.receiveDay,
  category: row.category,
  notes: row.notes,
  notifyEnabled: row.notifyEnabled,
  status: row.status,
  receivedAt: row.receivedAt,
});
