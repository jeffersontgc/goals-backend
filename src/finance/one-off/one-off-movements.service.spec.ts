import {
  BadRequestException,
  ConflictException,
  HttpException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource, DeepPartial } from 'typeorm';

import {
  ExpenseCategory,
  IncomeCategory,
  OneOffMovementType,
} from '@/common/enums';
import {
  buildFakeDataSource,
  buildUniqueViolation,
} from '@/common/utils/fake-data-source.helper-spec';
import { User } from '@/core/users/entities/user.entity';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';
import { ExpenseMonthRepository } from '@/finance/expense-month/expense-month.repository';
import { IncomeMonthRepository } from '@/finance/income-month/income-month.repository';

import { CreateOneOffMovementInput } from './dto/create-one-off-movement.input';
import { OneOffMovement } from './entities/one-off-movement.entity';
import { OneOffMovementRepository } from './one-off-movement.repository';
import { OneOffMovementsService } from './one-off-movements.service';

// 2026-04-01 02:00 UTC = 2026-03-31 20:00 en Guatemala (UTC-6).
const NOW = new Date('2026-04-01T02:00:00Z');
const USER = { id: 7, timezone: 'America/Guatemala' } as User;

const codeOf = (err: unknown): string | undefined =>
  err instanceof HttpException
    ? (err.getResponse() as { code?: string }).code
    : undefined;

const expenseInput = (
  overrides: Partial<CreateOneOffMovementInput> = {},
): CreateOneOffMovementInput => ({
  type: OneOffMovementType.EXPENSE,
  name: 'Reparacion',
  amount: 200,
  date: '2026-03-31',
  expenseCategory: ExpenseCategory.HOUSING,
  ...overrides,
});

const KEY = '5b0b8d5e-3f0c-4a53-9c9e-4a3a0f7f9e11';

const buildService = async () => {
  const fake = buildFakeDataSource();
  const rows: OneOffMovement[] = [];
  let nextId = 1;
  const movements = {
    create: jest.fn((data: DeepPartial<OneOffMovement>) => ({ ...data })),
    save: jest.fn(async (movement: OneOffMovement) => {
      const saved = { ...movement, id: movement.id ?? nextId++ };
      const index = rows.findIndex((row) => row.id === saved.id);
      if (index >= 0) rows[index] = saved;
      else rows.push(saved);
      return { ...saved };
    }),
    findByIdempotencyKey: jest.fn(
      async (userId: number, key: string, _manager: unknown) => {
        const row = rows.find(
          (candidate) =>
            candidate.userId === userId && candidate.idempotencyKey === key,
        );
        return row ? { ...row } : null;
      },
    ),
    findByUuid: jest.fn(async (uuid: string) => {
      const row = rows.find((candidate) => candidate.uuid === uuid);
      return row ? { ...row } : null;
    }),
    softDelete: jest.fn(),
  };
  // Si el servicio tocara los estados del mes, estas llamadas lo delatarian.
  const incomeMonths = { saveStatus: jest.fn(), create: jest.fn() };
  const expenseMonths = { saveStatus: jest.fn(), create: jest.fn() };
  const events = { emit: jest.fn() };

  const moduleRef = await Test.createTestingModule({
    providers: [
      OneOffMovementsService,
      { provide: DataSource, useValue: fake.dataSource },
      { provide: OneOffMovementRepository, useValue: movements },
      { provide: IncomeMonthRepository, useValue: incomeMonths },
      { provide: ExpenseMonthRepository, useValue: expenseMonths },
      { provide: EventEmitter2, useValue: events },
    ],
  }).compile();

  return {
    service: moduleRef.get(OneOffMovementsService),
    rows,
    fake,
    movements,
    incomeMonths,
    expenseMonths,
    events,
  };
};

describe('OneOffMovementsService', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('fecha', () => {
    it('acepta hoy en la zona del usuario aunque en UTC ya sea manana', async () => {
      const { service, rows } = await buildService();

      await service.create(USER, expenseInput({ date: '2026-03-31' }));

      expect(rows).toHaveLength(1);
      expect(rows[0].date).toBe('2026-03-31');
    });

    it('rechaza una fecha futura con ONE_OFF_DATE_IN_FUTURE y no guarda nada', async () => {
      const { service, rows, events } = await buildService();

      const err = await service
        .create(USER, expenseInput({ date: '2026-04-01' }))
        .catch((caught: unknown) => caught);

      expect(err).toBeInstanceOf(BadRequestException);
      expect(codeOf(err)).toBe('ONE_OFF_DATE_IN_FUTURE');
      expect(rows).toHaveLength(0);
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('rechaza mover la fecha al futuro al editar', async () => {
      const { service, rows } = await buildService();
      const created = await service.create(USER, expenseInput());

      const err = await service
        .update(USER, created.uuid, { date: '2026-04-02' })
        .catch((caught: unknown) => caught);

      expect(codeOf(err)).toBe('ONE_OFF_DATE_IN_FUTURE');
      expect(rows[0].date).toBe('2026-03-31');
    });

    it('rechaza un dia que no existe en la validacion del input', async () => {
      const input = plainToInstance(
        CreateOneOffMovementInput,
        expenseInput({ date: '2026-02-30' }),
      );
      const errors = await validate(input);
      expect(errors.map((error) => error.property)).toContain('date');
    });
  });

  describe('categoria segun el tipo', () => {
    it.each([
      [
        'gasto con categoria de ingreso',
        {
          expenseCategory: undefined,
          incomeCategory: IncomeCategory.SALARY,
        },
      ],
      ['gasto sin categoria', { expenseCategory: undefined }],
      [
        'gasto con las dos categorias',
        { incomeCategory: IncomeCategory.SALARY },
      ],
      ['ingreso con categoria de gasto', { type: OneOffMovementType.INCOME }],
    ])('rechaza %s en la validacion del input', async (_label, change) => {
      const input = plainToInstance(
        CreateOneOffMovementInput,
        expenseInput(change as Partial<CreateOneOffMovementInput>),
      );
      const errors = await validate(input);
      expect(errors.map((error) => error.property)).toContain('type');
    });

    it('acepta un ingreso con su categoria', async () => {
      const input = plainToInstance(CreateOneOffMovementInput, {
        type: OneOffMovementType.INCOME,
        name: 'Regalo',
        amount: 50,
        date: '2026-03-01',
        incomeCategory: IncomeCategory.GIFTS,
      });
      expect(await validate(input)).toEqual([]);
    });

    it('el servicio tambien rechaza la categoria del otro tipo (defensa sin el pipe)', async () => {
      const { service, rows } = await buildService();

      const err = await service
        .create(
          USER,
          expenseInput({
            expenseCategory: undefined,
            incomeCategory: IncomeCategory.SALARY,
          }),
        )
        .catch((caught: unknown) => caught);

      expect(codeOf(err)).toBe('ONE_OFF_CATEGORY_MISMATCH');
      expect(rows).toHaveLength(0);
    });

    it('al editar un gasto no acepta una categoria de ingreso', async () => {
      const { service, rows } = await buildService();
      const created = await service.create(USER, expenseInput());

      const err = await service
        .update(USER, created.uuid, { incomeCategory: IncomeCategory.SALARY })
        .catch((caught: unknown) => caught);

      expect(codeOf(err)).toBe('ONE_OFF_CATEGORY_MISMATCH');
      expect(rows[0].category).toBe(ExpenseCategory.HOUSING);
    });
  });

  describe('sin duplicados', () => {
    it('crear, editar y borrar un puntual no toca los estados del mes', async () => {
      const { service, incomeMonths, expenseMonths, events } =
        await buildService();

      const created = await service.create(USER, expenseInput());
      await service.update(USER, created.uuid, { amount: 250 });
      await service.remove(USER, created.uuid);

      for (const repo of [incomeMonths, expenseMonths]) {
        expect(repo.create).not.toHaveBeenCalled();
        expect(repo.saveStatus).not.toHaveBeenCalled();
      }
      expect(events.emit.mock.calls.map(([name]) => name)).toEqual([
        FINANCE_EVENTS.ONE_OFF_CREATED,
        FINANCE_EVENTS.ONE_OFF_UPDATED,
        FINANCE_EVENTS.ONE_OFF_DELETED,
      ]);
    });

    it('guarda el monto en centavos exactos', async () => {
      const { service, rows } = await buildService();
      await service.create(USER, expenseInput({ amount: 0.1 + 0.2 }));
      expect(rows[0].amount).toBe('0.30');
    });
  });

  describe('idempotencia', () => {
    it('sin llave crea normalmente y no consulta por llave', async () => {
      const { service, rows, movements, events } = await buildService();

      const created = await service.create(USER, expenseInput());

      expect(movements.findByIdempotencyKey).not.toHaveBeenCalled();
      expect(rows).toHaveLength(1);
      expect(created.idempotencyKey).toBeNull();
      expect(events.emit).toHaveBeenCalledTimes(1);
    });

    it('con llave nueva guarda la llave, en la transaccion, y emite el alta una vez', async () => {
      const { service, rows, movements, events, fake } = await buildService();

      const created = await service.create(
        USER,
        expenseInput({ idempotencyKey: KEY }),
      );

      expect(created.idempotencyKey).toBe(KEY);
      expect(rows).toHaveLength(1);
      expect(movements.save).toHaveBeenCalledWith(
        expect.anything(),
        fake.manager,
      );
      expect(events.emit).toHaveBeenCalledTimes(1);
    });

    it('un reintento con la misma llave devuelve la misma fila, no inserta y no emite eventos', async () => {
      const { service, rows, movements, events } = await buildService();
      const first = await service.create(
        USER,
        expenseInput({ idempotencyKey: KEY }),
      );

      const retried = await service.create(
        USER,
        expenseInput({ idempotencyKey: KEY }),
      );

      expect(retried.uuid).toBe(first.uuid);
      expect(rows).toHaveLength(1);
      expect(movements.save).toHaveBeenCalledTimes(1);
      expect(events.emit).toHaveBeenCalledTimes(1);
    });

    it('la misma llave con otro contenido es Conflict y no inserta', async () => {
      const { service, rows } = await buildService();
      await service.create(USER, expenseInput({ idempotencyKey: KEY }));

      await expect(
        service.create(
          USER,
          expenseInput({ idempotencyKey: KEY, amount: 201 }),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(rows).toHaveLength(1);
    });

    it('carrera: si el insert choca con el indice unico (23505) relee y devuelve la ganadora, sin eventos', async () => {
      const { service, rows, movements, events } = await buildService();
      const winner = await service.create(
        USER,
        expenseInput({ idempotencyKey: KEY }),
      );
      events.emit.mockClear();
      // La primera lectura no la ve (la gemela aun no hacia commit); el insert
      // choca; la relectura si la ve.
      movements.findByIdempotencyKey.mockResolvedValueOnce(null);
      movements.save.mockRejectedValueOnce(
        buildUniqueViolation('uq_oom_user_idempotencyKey'),
      );

      const result = await service.create(
        USER,
        expenseInput({ idempotencyKey: KEY }),
      );

      expect(result.uuid).toBe(winner.uuid);
      expect(rows).toHaveLength(1);
      expect(events.emit).not.toHaveBeenCalled();
    });
  });
});
