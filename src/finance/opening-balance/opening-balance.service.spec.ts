import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { User } from '@/core/users/entities/user.entity';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { SetOpeningBalanceArgs } from './dto/set-opening-balance.args';
import { OpeningBalanceRepository } from './opening-balance.repository';
import { OpeningBalanceService } from './opening-balance.service';

const USER = { id: 7 } as User;

/** Repo falso con la misma semantica que el upsert real: devuelve el anterior. */
const buildService = async () => {
  let stored: string | null = null;
  const repo = {
    findAmountByUser: jest.fn(async () => stored),
    upsert: jest.fn(async (_userId: number, amount: string) => {
      const previous = stored;
      stored = amount;
      return { previous, current: amount };
    }),
  };
  const events = { emit: jest.fn() };
  const moduleRef = await Test.createTestingModule({
    providers: [
      OpeningBalanceService,
      { provide: OpeningBalanceRepository, useValue: repo },
      { provide: EventEmitter2, useValue: events },
    ],
  }).compile();
  return { service: moduleRef.get(OpeningBalanceService), repo, events };
};

describe('OpeningBalanceService', () => {
  it('sin configurar devuelve null para que la app lo pida', async () => {
    const { service } = await buildService();
    expect(await service.get(USER)).toBeNull();
  });

  it('fijar y corregir: guarda en centavos y el historial recibe antes y despues', async () => {
    const { service, repo, events } = await buildService();

    expect(await service.set(USER, 1000)).toBe(1000);
    expect(await service.set(USER, 0.1 + 0.2)).toBe(0.3);

    expect(repo.upsert).toHaveBeenLastCalledWith(USER.id, '0.30');
    expect(await service.get(USER)).toBe(0.3);
    expect(events.emit.mock.calls).toEqual([
      [
        FINANCE_EVENTS.OPENING_BALANCE_SET,
        { userId: USER.id, before: null, after: 1000 },
      ],
      [
        FINANCE_EVENTS.OPENING_BALANCE_SET,
        { userId: USER.id, before: 1000, after: 0.3 },
      ],
    ]);
  });

  it('rechaza un monto negativo en la validacion', async () => {
    const negative = plainToInstance(SetOpeningBalanceArgs, { amount: -1 });
    const zero = plainToInstance(SetOpeningBalanceArgs, { amount: 0 });
    expect(await validate(negative)).toHaveLength(1);
    expect(await validate(zero)).toEqual([]);
  });
});
