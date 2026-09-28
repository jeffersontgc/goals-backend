import { Field, Float, ObjectType } from '@nestjs/graphql';

import {
  ExpenseCategory,
  IncomeCategory,
  MovementSource,
} from '@/common/enums';

/**
 * El desglose por categoria se GUARDA como un mapa {clave: importe} en una
 * columna jsonb, pero no se EXPONE asi: un mapa abierto es opaco para el cliente
 * (llega como `any`, sin autocompletado ni comprobacion) y filtra el valor crudo
 * de la base en minuscula, mientras el resto del API habla en enums.
 *
 * Exponerlo como lista de pares tipados arregla las dos cosas: el cliente recibe
 * el enum, igual que en cualquier otro campo de categoria del schema.
 *
 * Recurrentes y puntuales se mezclan en la misma lista, una entrada por
 * (categoria, origen): `source` dice de donde sale cada importe.
 */
@ObjectType()
export class ExpenseCategoryAmount {
  @Field(() => ExpenseCategory)
  category!: ExpenseCategory;

  @Field(() => Float)
  amount!: number;

  @Field(() => MovementSource)
  source!: MovementSource;
}

@ObjectType()
export class IncomeCategoryAmount {
  @Field(() => IncomeCategory)
  category!: IncomeCategory;

  @Field(() => Float)
  amount!: number;

  @Field(() => MovementSource)
  source!: MovementSource;
}

/**
 * Prefijo de la clave de un puntual en el mapa guardado. Lo recurrente conserva
 * la clave de siempre (la categoria sola), asi un snapshot viejo se sigue
 * leyendo como recurrente.
 */
const ONE_OFF_KEY_PREFIX = `${MovementSource.ONE_OFF}:`;

/** Clave del mapa guardado para una categoria y su origen. */
export const categoryKey = (
  source: MovementSource,
  category: string,
): string =>
  source === MovementSource.ONE_OFF
    ? `${ONE_OFF_KEY_PREFIX}${category}`
    : category;

const parseCategoryKey = (
  key: string,
): { source: MovementSource; category: string } =>
  key.startsWith(ONE_OFF_KEY_PREFIX)
    ? {
        source: MovementSource.ONE_OFF,
        category: key.slice(ONE_OFF_KEY_PREFIX.length),
      }
    : { source: MovementSource.RECURRING, category: key };

/**
 * Convierte el mapa guardado en la lista tipada. Descarta claves que ya no
 * pertenezcan al enum: un snapshot viejo puede tener una categoria retirada, y
 * mas vale omitirla que tumbar la consulta entera al serializar.
 *
 * Orden por importe descendente, que es como se pintan: mayor gasto primero. El
 * desempate por nombre y origen lo hace determinista, para que dos llamadas
 * iguales no devuelvan la grafica en distinto orden.
 */
export const toCategoryAmounts = <T extends string>(
  byCategory: Record<string, number> | null | undefined,
  allowed: readonly T[],
): { category: T; amount: number; source: MovementSource }[] => {
  const valid = new Set<string>(allowed);
  return Object.entries(byCategory ?? {})
    .map(([key, amount]) => ({ ...parseCategoryKey(key), amount }))
    .filter(({ category }) => valid.has(category))
    .map(({ category, amount, source }) => ({
      category: category as T,
      amount,
      source,
    }))
    .sort(
      (a, b) =>
        b.amount - a.amount ||
        a.category.localeCompare(b.category) ||
        a.source.localeCompare(b.source),
    );
};
