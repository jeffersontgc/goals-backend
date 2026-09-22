import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { v4 as uuidv4 } from 'uuid';

import {
  currentMonthKey,
  isMonthKey,
  monthEnd,
  monthStart,
} from '@/common/utils/month-window.util';
import { SuccessResponse, ok } from '@/common/types/success-response.type';
import { User } from '@/core/users/entities/user.entity';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { CreateIncomeInput } from './dto/create-income.input';
import { UpdateIncomeInput } from './dto/update-income.input';
import { Income } from './entities/income.entity';
import { IncomeRepository } from './income.repository';

@Injectable()
export class IncomesService {
  constructor(
    private readonly incomes: IncomeRepository,
    private readonly events: EventEmitter2,
  ) {}

  list(user: User, includeEnded: boolean): Promise<Income[]> {
    return this.incomes.findAllByUser(
      user.id,
      includeEnded ? null : monthStart(currentMonthKey(user.timezone)),
    );
  }

  async findOne(user: User, uuid: string): Promise<Income> {
    const e = await this.incomes.findByUuid(uuid);
    if (!e) throw new NotFoundException();
    if (e.userId !== user.id) throw new ForbiddenException();
    return e;
  }

  async create(user: User, input: CreateIncomeInput): Promise<Income> {
    const monthKey = input.activeFromMonth ?? currentMonthKey(user.timezone);
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException(
        'activeFromMonth debe tener formato YYYY-MM',
      );
    }

    const income = await this.incomes.save(
      this.incomes.create({
        uuid: uuidv4(),
        userId: user.id,
        name: input.name,
        amount: String(input.amount),
        receiveDay: input.receiveDay,
        category: input.category,
        notes: input.notes,
        notifyEnabled: input.notifyEnabled,
        activeFrom: monthStart(monthKey),
        activeTo: null,
      }),
    );
    this.events.emit(FINANCE_EVENTS.INCOME_CREATED, {
      userId: user.id,
      income,
    });
    return income;
  }

  async update(
    user: User,
    uuid: string,
    input: UpdateIncomeInput,
  ): Promise<Income> {
    const before = await this.findOne(user, uuid);
    const after = await this.incomes.save(
      Object.assign(before, {
        name: input.name ?? before.name,
        amount:
          input.amount !== undefined ? String(input.amount) : before.amount,
        receiveDay: input.receiveDay ?? before.receiveDay,
        category: input.category ?? before.category,
        notes: input.notes ?? before.notes,
        notifyEnabled: input.notifyEnabled ?? before.notifyEnabled,
      }),
    );
    this.events.emit(FINANCE_EVENTS.INCOME_UPDATED, {
      userId: user.id,
      incomeId: before.id,
      before,
      after,
    });
    return after;
  }

  /**
   * Da de baja el ingreso al final del mes indicado, o lo reactiva si el mes es
   * null. Es el unico camino que toca la vigencia: `update` no la acepta.
   */
  async end(
    user: User,
    uuid: string,
    activeToMonth: string | null,
  ): Promise<Income> {
    const income = await this.findOne(user, uuid);
    const before = { ...income };

    if (activeToMonth === null) {
      income.activeTo = null;
    } else {
      if (!isMonthKey(activeToMonth)) {
        throw new BadRequestException(
          'activeToMonth debe tener formato YYYY-MM',
        );
      }
      const activeTo = monthEnd(activeToMonth);
      if (activeTo < income.activeFrom) {
        throw new BadRequestException(
          'activeToMonth no puede ser anterior al mes en que empieza el ingreso',
        );
      }
      income.activeTo = activeTo;
    }

    const after = await this.incomes.save(income);
    this.events.emit(FINANCE_EVENTS.INCOME_UPDATED, {
      userId: user.id,
      incomeId: after.id,
      before,
      after,
    });
    return after;
  }

  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const snapshot = await this.findOne(user, uuid);
    await this.incomes.softDelete(snapshot.id);
    this.events.emit(FINANCE_EVENTS.INCOME_DELETED, {
      userId: user.id,
      incomeId: snapshot.id,
      snapshot,
    });
    return ok(uuid);
  }
}
