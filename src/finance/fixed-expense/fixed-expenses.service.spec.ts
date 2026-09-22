import { BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';

import { ExpenseCategory } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

import { FixedExpenseRepository } from './fixed-expense.repository';
import { FixedExpensesService } from './fixed-expenses.service';

const user = { id: 7, timezone: 'America/Guatemala' } as User;

describe('FixedExpensesService', () => {
  let service: FixedExpensesService;
  let repo: {
    findByUuid: jest.Mock;
    findAllByUser: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    softDelete: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      findByUuid: jest.fn().mockResolvedValue(null),
      findAllByUser: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
      softDelete: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FixedExpensesService,
        { provide: FixedExpenseRepository, useValue: repo },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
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
