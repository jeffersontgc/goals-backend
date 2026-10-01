import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import {
  currentMonthKey,
  isMonthKey,
  monthEnd,
  monthStart,
} from '@/common/utils/month-window.util';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { User } from '@/core/users/entities/user.entity';
import { patchNullable, patchRequired } from '@/common/utils/patch.util';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { CreateFixedExpenseInput } from './dto/create-fixed-expense.input';
import { UpdateFixedExpenseInput } from './dto/update-fixed-expense.input';
import { FixedExpense } from './entities/fixed-expense.entity';
import { FixedExpenseRepository } from './fixed-expense.repository';

@Injectable()
export class FixedExpensesService {
  constructor(
    private readonly expenses: FixedExpenseRepository,
    private readonly events: EventEmitter2,
  ) {}

  list(user: User, includeEnded: boolean): Promise<FixedExpense[]> {
    // Un gasto dado de baja en un mes ya pasado no se muestra en la lista de
    // gestion, pero sigue apareciendo en los meses donde estuvo vigente.
    return this.expenses.findAllByUser(
      user.id,
      includeEnded ? null : monthStart(currentMonthKey(user.timezone)),
    );
  }

  async findOne(user: User, uuid: string): Promise<FixedExpense> {
    const e = await this.expenses.findByUuid(uuid);
    if (!e) throw new NotFoundException();
    if (e.userId !== user.id) throw new ForbiddenException();
    return e;
  }

  async create(
    user: User,
    input: CreateFixedExpenseInput,
  ): Promise<FixedExpense> {
    const monthKey = input.activeFromMonth ?? currentMonthKey(user.timezone);
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException(
        'activeFromMonth debe tener formato YYYY-MM',
      );
    }

    // Mismo criterio que `end`, a proposito: si las dos rutas que fijan la
    // vigencia validaran distinto, se podria crear por aqui algo que la baja
    // considera invalido.
    let activeTo: string | null = null;
    if (input.activeToMonth !== undefined && input.activeToMonth !== null) {
      if (!isMonthKey(input.activeToMonth)) {
        throw new BadRequestException(
          'activeToMonth debe tener formato YYYY-MM',
        );
      }
      activeTo = monthEnd(input.activeToMonth);
      if (activeTo < monthStart(monthKey)) {
        throw new BadRequestException(
          'activeToMonth no puede ser anterior al mes en que empieza el gasto',
        );
      }
    }

    const expense = await this.expenses.save(
      this.expenses.create({
        uuid: uuidv4(),
        userId: user.id,
        name: input.name,
        amount: String(input.amount),
        dueDay: input.dueDay,
        category: input.category,
        notes: input.notes,
        notifyEnabled: input.notifyEnabled,
        activeFrom: monthStart(monthKey),
        activeTo,
      }),
    );
    this.events.emit(FINANCE_EVENTS.EXPENSE_CREATED, {
      userId: user.id,
      expense,
    });
    return expense;
  }

  async update(
    user: User,
    uuid: string,
    input: UpdateFixedExpenseInput,
  ): Promise<FixedExpense> {
    const before = await this.findOne(user, uuid);
    const after = await this.expenses.save(
      Object.assign(before, {
        name: patchRequired(input.name, before.name),
        amount: String(patchRequired(input.amount, Number(before.amount))),
        category: patchRequired(input.category, before.category),
        notifyEnabled: patchRequired(input.notifyEnabled, before.notifyEnabled),
        // Nulables: el usuario puede vaciarlos a proposito.
        dueDay: patchNullable(input.dueDay, before.dueDay),
        notes: patchNullable(input.notes, before.notes),
      }),
    );
    this.events.emit(FINANCE_EVENTS.EXPENSE_UPDATED, {
      userId: user.id,
      expenseId: before.id,
      before,
      after,
    });
    return after;
  }

  /**
   * Da de baja el gasto al final del mes indicado, o lo reactiva si el mes es
   * null. Es el unico camino que toca la vigencia: `update` no la acepta.
   */
  async end(
    user: User,
    uuid: string,
    activeToMonth: string | null,
  ): Promise<FixedExpense> {
    const expense = await this.findOne(user, uuid);
    const before = { ...expense };

    if (activeToMonth === null) {
      expense.activeTo = null;
    } else {
      if (!isMonthKey(activeToMonth)) {
        throw new BadRequestException(
          'activeToMonth debe tener formato YYYY-MM',
        );
      }
      const activeTo = monthEnd(activeToMonth);
      if (activeTo < expense.activeFrom) {
        throw new BadRequestException(
          'activeToMonth no puede ser anterior al mes en que empieza el gasto',
        );
      }
      expense.activeTo = activeTo;
    }

    const after = await this.expenses.save(expense);
    this.events.emit(FINANCE_EVENTS.EXPENSE_UPDATED, {
      userId: user.id,
      expenseId: after.id,
      before,
      after,
      // Sin esto el historial registraba la baja como una edicion mas.
      lifecycle: activeToMonth === null ? 'reactivated' : 'ended',
    });
    return after;
  }

  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const snapshot = await this.findOne(user, uuid);
    await this.expenses.softDelete(snapshot.id);
    this.events.emit(FINANCE_EVENTS.EXPENSE_DELETED, {
      userId: user.id,
      expenseId: snapshot.id,
      snapshot,
    });
    return ok(uuid);
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.expenses.deleteAllByUser(userId, manager);
  }
}
