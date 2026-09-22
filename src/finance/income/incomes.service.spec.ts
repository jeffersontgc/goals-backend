import { BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';

import { IncomeCategory } from '@/common/enums';
import { User } from '@/core/users/entities/user.entity';

import { IncomeRepository } from './income.repository';
import { IncomesService } from './incomes.service';

const user = { id: 7, timezone: 'America/Guatemala' } as User;

describe('IncomesService', () => {
  let service: IncomesService;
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
        IncomesService,
        { provide: IncomeRepository, useValue: repo },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    service = moduleRef.get(IncomesService);
  });

  const baseInput = {
    name: 'Sueldo',
    amount: 1200,
    category: IncomeCategory.SALARY,
    notifyEnabled: false,
  };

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

    expect(created.activeFrom).toBe('2026-03-01');

    jest.useRealTimers();
  });

  it('rechaza un mes con formato invalido', async () => {
    await expect(
      service.create(user, { ...baseInput, activeFromMonth: 'abc' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('fija activeTo al ultimo dia del mes indicado', async () => {
    repo.findByUuid.mockResolvedValue({
      id: 1,
      uuid: 'inc-1',
      userId: 7,
      activeFrom: '2026-03-01',
      activeTo: null,
    });

    const ended = await service.end(user, 'inc-1', '2026-06');

    expect(ended.activeTo).toBe('2026-06-30');
  });

  it('reactiva el ingreso cuando se pasa null', async () => {
    repo.findByUuid.mockResolvedValue({
      id: 1,
      uuid: 'inc-1',
      userId: 7,
      activeFrom: '2026-03-01',
      activeTo: '2026-06-30',
    });

    const reactivated = await service.end(user, 'inc-1', null);

    expect(reactivated.activeTo).toBeNull();
  });

  it('rechaza una baja anterior al mes de inicio', async () => {
    repo.findByUuid.mockResolvedValue({
      id: 1,
      uuid: 'inc-1',
      userId: 7,
      activeFrom: '2026-03-01',
      activeTo: null,
    });

    await expect(service.end(user, 'inc-1', '2026-01')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
