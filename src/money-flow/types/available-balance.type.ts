import { Field, Float, ObjectType } from '@nestjs/graphql';

/**
 * Dinero real disponible, acumulado de todos los meses. El desglose suma
 * exactamente `balance`:
 *
 *   openingBalance + incomesReceived - expensesPaid
 *   + oneOffIncomes - oneOffExpenses
 *   - goalDeposits + goalWithdrawals + releasedFromDeletedGoals
 */
@ObjectType()
export class AvailableBalance {
  /** Puede ser negativo (p. ej. se desmarco un ingreso). */
  @Field(() => Float)
  balance!: number;

  /** Saldo inicial; 0 si aun no esta configurado. */
  @Field(() => Float)
  openingBalance!: number;

  @Field(() => Float)
  incomesReceived!: number;

  @Field(() => Float)
  expensesPaid!: number;

  /** Ingresos puntuales no borrados. */
  @Field(() => Float)
  oneOffIncomes!: number;

  /** Gastos puntuales no borrados. */
  @Field(() => Float)
  oneOffExpenses!: number;

  /**
   * Abonos no borrados de TODAS las metas, incluidas las borradas, en positivo.
   * El ahorro previo no cuenta: nunca paso por el balance.
   */
  @Field(() => Float)
  goalDeposits!: number;

  /** Retiros no borrados de TODAS las metas, incluidas las borradas, en positivo. */
  @Field(() => Float)
  goalWithdrawals!: number;

  /** Lo que tenian las metas borradas al borrarse: vuelve al balance. */
  @Field(() => Float)
  releasedFromDeletedGoals!: number;
}
