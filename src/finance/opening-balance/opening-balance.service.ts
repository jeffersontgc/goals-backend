import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';

import { centsToNumeric, fromCents, toCents } from '@/common/utils/money.util';
import { User } from '@/core/users/entities/user.entity';
import { FINANCE_EVENTS } from '@/finance/events/finance.events';

import { OpeningBalanceRepository } from './opening-balance.repository';

@Injectable()
export class OpeningBalanceService {
  constructor(
    private readonly openingBalances: OpeningBalanceRepository,
    private readonly events: EventEmitter2,
  ) {}

  /** null = aun no configurado: la app lo pide. */
  async get(user: User): Promise<number | null> {
    const amount = await this.openingBalances.findAmountByUser(user.id);
    return amount === null ? null : fromCents(toCents(amount));
  }

  /**
   * Fija (o corrige) el saldo inicial. No es un ingreso del mes: solo el
   * historial se entera, las analiticas no.
   */
  async set(user: User, amount: number): Promise<number> {
    const change = await this.openingBalances.upsert(
      user.id,
      centsToNumeric(toCents(amount)),
    );
    const after = fromCents(toCents(change.current));
    this.events.emit(FINANCE_EVENTS.OPENING_BALANCE_SET, {
      userId: user.id,
      before:
        change.previous === null ? null : fromCents(toCents(change.previous)),
      after,
    });
    return after;
  }

  /** Borrado de cuenta (lo orquesta src/account), en la transaccion del llamador. */
  deleteAllForUser(userId: number, manager: EntityManager): Promise<void> {
    return this.openingBalances.deleteAllByUser(userId, manager);
  }
}
