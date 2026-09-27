import { Field, Float, ObjectType } from '@nestjs/graphql';

import { ExpenseCategory, IncomeCategory } from '@/common/enums';

/**
 * El desglose por categoria se GUARDA como un mapa {categoria: importe} en una
 * columna jsonb, pero no se EXPONE asi: un mapa abierto es opaco para el cliente
 * (llega como `any`, sin autocompletado ni comprobacion) y filtra el valor crudo
 * de la base en minuscula, mientras el resto del API habla en enums.
 *
 * Exponerlo como lista de pares tipados arregla las dos cosas: el cliente recibe
 * el enum, igual que en cualquier otro campo de categoria del schema.
 */
@ObjectType()
export class ExpenseCategoryAmount {
  @Field(() => ExpenseCategory)
  category!: ExpenseCategory;

  @Field(() => Float)
  amount!: number;
}

@ObjectType()
export class IncomeCategoryAmount {
  @Field(() => IncomeCategory)
  category!: IncomeCategory;

  @Field(() => Float)
  amount!: number;
}

/**
 * Convierte el mapa guardado en la lista tipada. Descarta claves que ya no
 * pertenezcan al enum: un snapshot viejo puede tener una categoria retirada, y
 * mas vale omitirla que tumbar la consulta entera al serializar.
 *
 * Orden por importe descendente, que es como se pintan: mayor gasto primero. El
 * desempate por nombre lo hace determinista, para que dos llamadas iguales no
 * devuelvan la grafica en distinto orden.
 */
export const toCategoryAmounts = <T extends string>(
  byCategory: Record<string, number> | null | undefined,
  allowed: readonly T[],
): { category: T; amount: number }[] => {
  const valid = new Set<string>(allowed);
  return Object.entries(byCategory ?? {})
    .filter(([category]) => valid.has(category))
    .map(([category, amount]) => ({ category: category as T, amount }))
    .sort(
      (a, b) => b.amount - a.amount || a.category.localeCompare(b.category),
    );
};
