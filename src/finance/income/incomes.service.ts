import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import {
  createOnce,
  keyReusedConflict,
} from '@/common/utils/idempotent-create.util';
import { toCents } from '@/common/utils/money.util';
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

import { CreateIncomeInput } from './dto/create-income.input';
import { UpdateIncomeInput } from './dto/update-income.input';
import { Income } from './entities/income.entity';
import { IncomeRepository } from './income.repository';

/** Indice unico (userId, idempotencyKey) de `incomes`. */
const INCOME_IDEMPOTENCY_INDEX = 'uq_inc_user_idempotencyKey';

/**
 * Conflict si la llave vuelve con otro contenido. `activeFrom` solo se compara
 * si el cliente lo mando: su valor por defecto depende del dia en que se
 * reintente y no identifica el intento.
 */
const assertSameIncomeRequest = (
  existing: Income,
  input: CreateIncomeInput,
  activeTo: string | null,
): void => {
  const isSame =
    existing.name === input.name &&
    toCents(existing.amount) === toCents(input.amount) &&
    (existing.receiveDay ?? null) === (input.receiveDay ?? null) &&
    existing.category === input.category &&
    (existing.notes ?? null) === (input.notes ?? null) &&
    existing.notifyEnabled === input.notifyEnabled &&
    (existing.activeTo ?? null) === activeTo &&
    (input.activeFromMonth === undefined ||
      input.activeFromMonth === null ||
      existing.activeFrom === monthStart(input.activeFromMonth));
  if (!isSame) throw keyReusedConflict();
};

@Injectable()
export class IncomesService {
  private readonly logger = new Logger(IncomesService.name);

  constructor(
    private readonly dataSource: DataSource,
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
          'activeToMonth no puede ser anterior al mes en que empieza el ingreso',
        );
      }
    }

    const { entity: income, replayed } = await createOnce<Income>({
      dataSource: this.dataSource,
      idempotencyKey: input.idempotencyKey,
      indexName: INCOME_IDEMPOTENCY_INDEX,
      findExisting: (key, manager) =>
        this.incomes.findByIdempotencyKey(user.id, key, manager),
      assertSamePayload: (existing) =>
        assertSameIncomeRequest(existing, input, activeTo),
      write: (manager) =>
        this.incomes.save(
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
            activeTo,
            idempotencyKey: input.idempotencyKey ?? null,
          }),
          manager,
        ),
    });
    if (replayed) {
      // Reintento del mismo intento: se devuelve lo ya creado, sin volver a
      // emitir eventos (analiticas, historial, recordatorios).
      this.logger.log(
        `reintento idempotente de Income ${income.uuid} (usuario ${user.id})`,
      );
      return income;
    }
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
        name: patchRequired(input.name, before.name),
        amount: String(patchRequired(input.amount, Number(before.amount))),
        category: patchRequired(input.category, before.category),
        notifyEnabled: patchRequired(input.notifyEnabled, before.notifyEnabled),
        // Nulables: el usuario puede vaciarlos a proposito.
        receiveDay: patchNullable(input.receiveDay, before.receiveDay),
        notes: patchNullable(input.notes, before.notes),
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
      // Sin esto el historial registraba la baja como una edicion mas.
      lifecycle: activeToMonth === null ? 'reactivated' : 'ended',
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

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.incomes.deleteAllByUser(userId, manager);
  }
}
