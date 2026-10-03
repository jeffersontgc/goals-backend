import { BadRequestException, ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { ExpenseCategory } from '@/common/enums';
import {
  buildFakeDataSource,
  buildUniqueViolation,
} from '@/common/utils/fake-data-source.helper-spec';
import { User } from '@/core/users/entities/user.entity';

import { FixedExpenseRepository } from './fixed-expense.repository';
import { FixedExpensesService } from './fixed-expenses.service';

const user = { id: 7, timezone: 'America/Guatemala' } as User;

describe('FixedExpensesService', () => {
  let service: FixedExpensesService;
  let events: { emit: jest.Mock };
  let fake: ReturnType<typeof buildFakeDataSource>;
  let repo: {
    findByUuid: jest.Mock;
    findByIdempotencyKey: jest.Mock;
    findAllByUser: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    softDelete: jest.Mock;
  };

  beforeEach(async () => {
    fake = buildFakeDataSource();
    events = { emit: jest.fn() };
    repo = {
      findByUuid: jest.fn().mockResolvedValue(null),
      findByIdempotencyKey: jest.fn().mockResolvedValue(null),
      findAllByUser: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
      softDelete: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FixedExpensesService,
        { provide: DataSource, useValue: fake.dataSource },
        { provide: FixedExpenseRepository, useValue: repo },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();

    service = moduleRef.get(FixedExpensesService);
  });

  const baseInput = {
    name: 'Renta',
    amount: 500,
    category: ExpenseCategory.HOUSING,
    notifyEnabled: false,
  };

  describe('create', () => {
    it('usa el primer dia del mes indicado como activeFrom', async () => {
      const created = await service.create(user, {
        ...baseInput,
        activeFromMonth: '2026-03',
      });

      expect(created.activeFrom).toBe('2026-03-01');
      expect(created.activeTo).toBeNull();
    });

    it('usa el mes actual del usuario cuando no se indica ninguno', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-04-01T02:00:00Z'));

      const created = await service.create(user, { ...baseInput });

      // 02:00Z del 1 de abril sigue siendo marzo en America/Guatemala
      expect(created.activeFrom).toBe('2026-03-01');

      jest.useRealTimers();
    });

    it('rechaza un mes con formato invalido', async () => {
      await expect(
        service.create(user, { ...baseInput, activeFromMonth: '2026-13' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('idempotencia', () => {
    const KEY = '5b0b8d5e-3f0c-4a53-9c9e-4a3a0f7f9e11';
    const existingRow = {
      id: 5,
      uuid: 'existente',
      userId: 7,
      name: 'Renta',
      amount: '500.00',
      dueDay: null,
      category: ExpenseCategory.HOUSING,
      notes: null,
      notifyEnabled: false,
      activeFrom: '2026-03-01',
      activeTo: null,
      idempotencyKey: KEY,
    };

    it('sin llave crea normalmente, sin consultar y con la llave en null', async () => {
      const created = await service.create(user, { ...baseInput });

      expect(repo.findByIdempotencyKey).not.toHaveBeenCalled();
      expect(repo.save).toHaveBeenCalledTimes(1);
      expect(created.idempotencyKey).toBeNull();
      expect(events.emit).toHaveBeenCalledTimes(1);
    });

    it('con llave nueva guarda la llave y emite el alta una vez', async () => {
      const created = await service.create(user, {
        ...baseInput,
        idempotencyKey: KEY,
      });

      expect(created.idempotencyKey).toBe(KEY);
      expect(repo.findByIdempotencyKey).toHaveBeenCalledWith(
        user.id,
        KEY,
        fake.manager,
      );
      expect(repo.save).toHaveBeenCalledTimes(1);
      expect(repo.save).toHaveBeenCalledWith(expect.anything(), fake.manager);
      expect(events.emit).toHaveBeenCalledTimes(1);
    });

    it('un reintento con la misma llave devuelve la misma fila, no inserta y no emite eventos', async () => {
      repo.findByIdempotencyKey.mockResolvedValue(existingRow);

      const retried = await service.create(user, {
        ...baseInput,
        idempotencyKey: KEY,
      });

      expect(retried).toBe(existingRow);
      expect(repo.save).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('la misma llave con otro contenido es Conflict y no inserta', async () => {
      repo.findByIdempotencyKey.mockResolvedValue(existingRow);

      await expect(
        service.create(user, {
          ...baseInput,
          amount: baseInput.amount + 1,
          idempotencyKey: KEY,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repo.save).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('carrera: si el insert choca con el indice unico (23505) relee y devuelve la ganadora, sin eventos', async () => {
      repo.findByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existingRow);
      repo.save.mockRejectedValueOnce(
        buildUniqueViolation('uq_fe_user_idempotencyKey'),
      );

      const result = await service.create(user, {
        ...baseInput,
        idempotencyKey: KEY,
      });

      expect(result).toBe(existingRow);
      expect(events.emit).not.toHaveBeenCalled();
    });
  });

  describe('end', () => {
    it('fija activeTo al ultimo dia del mes indicado', async () => {
      repo.findByUuid.mockResolvedValue({
        id: 1,
        uuid: 'exp-1',
        userId: 7,
        activeFrom: '2026-03-01',
        activeTo: null,
      });

      const ended = await service.end(user, 'exp-1', '2026-06');

      expect(ended.activeTo).toBe('2026-06-30');
    });

    it('reactiva el gasto cuando se pasa null', async () => {
      repo.findByUuid.mockResolvedValue({
        id: 1,
        uuid: 'exp-1',
        userId: 7,
        activeFrom: '2026-03-01',
        activeTo: '2026-06-30',
      });

      const reactivated = await service.end(user, 'exp-1', null);

      expect(reactivated.activeTo).toBeNull();
    });

    it('rechaza una baja anterior al mes de inicio', async () => {
      repo.findByUuid.mockResolvedValue({
        id: 1,
        uuid: 'exp-1',
        userId: 7,
        activeFrom: '2026-03-01',
        activeTo: null,
      });

      await expect(
        service.end(user, 'exp-1', '2026-01'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('list', () => {
    it('excluye por defecto los gastos ya dados de baja', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-04-15T12:00:00Z'));

      await service.list(user, false);

      expect(repo.findAllByUser).toHaveBeenCalledWith(7, '2026-04-01');

      jest.useRealTimers();
    });

    it('los incluye cuando se pide includeEnded', async () => {
      await service.list(user, true);

      expect(repo.findAllByUser).toHaveBeenCalledWith(7, null);
    });
  });
});
