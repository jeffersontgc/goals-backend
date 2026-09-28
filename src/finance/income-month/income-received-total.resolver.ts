import {
  Context,
  Float,
  Parent,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';

import { fromCents } from '@/common/utils/money.util';
import { CurrentUser } from '@/core/auth/decorators/user.decorators';
import { User } from '@/core/users/entities/user.entity';
import { Income } from '@/finance/income/entities/income.entity';

import { IncomeReceivedTotalLoader } from './income-received-total.loader';

/**
 * Vive aqui y no en IncomesResolver porque necesita los estados del mes, y
 * este modulo ya importa IncomesModule (al reves seria un ciclo).
 */
@Resolver(() => Income)
export class IncomeReceivedTotalResolver {
  constructor(private readonly loader: IncomeReceivedTotalLoader) {}

  /**
   * Suma de todos los meses RECIBIDOS del ingreso (sin columna): lo que el
   * balance pierde si se borra. La app lo usa para avisar antes de borrar.
   */
  @ResolveField(() => Float)
  async receivedTotal(
    @Parent() income: Income,
    @CurrentUser() user: User,
    @Context('req') req: object,
  ): Promise<number> {
    return fromCents(await this.loader.loadCents(req, user.id, income.id));
  }
}
