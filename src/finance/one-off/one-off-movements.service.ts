import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { codedError } from '@/common/errors/coded-error';
import { OneOffMovementType } from '@/common/enums';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { centsToNumeric, toCents } from '@/common/utils/money.util';
import { currentDateKey, isMonthKey } from '@/common/utils/month-window.util';
import { patchNullable, patchRequired } from '@/common/utils/patch.util';
import { User } from '@/core/users/entities/user.entity';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { CreateOneOffMovementInput } from './dto/create-one-off-movement.input';
import { UpdateOneOffMovementInput } from './dto/update-one-off-movement.input';
import { OneOffMovement } from './entities/one-off-movement.entity';
import { pickCategoryForType } from './one-off-category.helpers';
import { ONE_OFF_ERROR_CODES } from './one-off.errors';
import { OneOffMovementRepository } from './one-off-movement.repository';

/**
 * Ingresos y gastos puntuales. Son su propia fuente de verdad: no crean ni
 * tocan filas de month_income_status / month_expense_status, y el balance los
 * suma aparte. Asi un puntual no puede contarse dos veces.
 */
@Injectable()
export class OneOffMovementsService {
  constructor(
    private readonly movements: OneOffMovementRepository,
    private readonly events: EventEmitter2,
  ) {}

  list(user: User, monthKey: string): Promise<OneOffMovement[]> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException('monthKey debe tener formato YYYY-MM');
    }
    return this.movements.findByUserInMonth(user.id, monthKey);
  }

  async findOne(user: User, uuid: string): Promise<OneOffMovement> {
    const movement = await this.movements.findByUuid(uuid);
    if (!movement) throw new NotFoundException();
    if (movement.userId !== user.id) throw new ForbiddenException();
    return movement;
  }

  async create(
    user: User,
    input: CreateOneOffMovementInput,
  ): Promise<OneOffMovement> {
    assertNotFuture(user, input.date);
    const category = pickCategoryForType(input.type, input);
    if (category === null) throw categoryMismatch(input.type);

    const movement = await this.movements.save(
      this.movements.create({
        uuid: uuidv4(),
        userId: user.id,
        type: input.type,
        name: input.name,
        amount: centsToNumeric(toCents(input.amount)),
        date: input.date,
        category,
        notes: input.notes ?? null,
      }),
    );
    this.events.emit(FINANCE_EVENTS.ONE_OFF_CREATED, {
      userId: user.id,
      movement,
    });
    return movement;
  }

  async update(
    user: User,
    uuid: string,
    input: UpdateOneOffMovementInput,
  ): Promise<OneOffMovement> {
    const current = await this.findOne(user, uuid);
    const before = { ...current };

    const date = patchRequired(input.date, current.date);
    assertNotFuture(user, date);

    const after = await this.movements.save(
      Object.assign(current, {
        name: patchRequired(input.name, current.name),
        amount:
          input.amount === undefined || input.amount === null
            ? current.amount
            : centsToNumeric(toCents(input.amount)),
        date,
        category: patchCategory(current, input),
        notes: patchNullable(input.notes, current.notes) ?? null,
      }),
    );
    this.events.emit(FINANCE_EVENTS.ONE_OFF_UPDATED, {
      userId: user.id,
      before,
      after,
    });
    return after;
  }

  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const snapshot = await this.findOne(user, uuid);
    await this.movements.softDelete(snapshot.id);
    this.events.emit(FINANCE_EVENTS.ONE_OFF_DELETED, {
      userId: user.id,
      snapshot,
    });
    return ok(uuid);
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.movements.deleteAllByUser(userId, manager);
  }
}

/** Una fecha posterior a hoy (en la zona del usuario) no es dinero real aun. */
const assertNotFuture = (user: User, date: string): void => {
  const today = currentDateKey(user.timezone);
  if (date > today) {
    throw new BadRequestException(
      codedError(
        ONE_OFF_ERROR_CODES.DATE_IN_FUTURE,
        'La fecha de un movimiento puntual no puede ser futura',
      ),
    );
  }
};

const categoryMismatch = (type: OneOffMovementType): BadRequestException =>
  new BadRequestException(
    codedError(
      ONE_OFF_ERROR_CODES.CATEGORY_MISMATCH,
      type === OneOffMovementType.EXPENSE
        ? 'Un gasto puntual lleva expenseCategory'
        : 'Un ingreso puntual lleva incomeCategory',
    ),
  );

/** Categoria tras el patch: sin categoria nueva se conserva la guardada. */
const patchCategory = (
  current: OneOffMovement,
  input: UpdateOneOffMovementInput,
): string => {
  const hasExpense =
    input.expenseCategory !== undefined && input.expenseCategory !== null;
  const hasIncome =
    input.incomeCategory !== undefined && input.incomeCategory !== null;
  if (!hasExpense && !hasIncome) return current.category;

  const category = pickCategoryForType(current.type, input);
  if (category === null) throw categoryMismatch(current.type);
  return category;
};
