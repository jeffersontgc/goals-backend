import {
  ExpenseCategory,
  IncomeCategory,
  OneOffMovementType,
} from '@/common/enums';

const EXPENSE_CATEGORIES = new Set<string>(Object.values(ExpenseCategory));
const INCOME_CATEGORIES = new Set<string>(Object.values(IncomeCategory));

/** Las dos formas en que llega la categoria de un movimiento puntual. */
export interface OneOffCategoryFields {
  expenseCategory?: ExpenseCategory | null;
  incomeCategory?: IncomeCategory | null;
}

/** true si `category` es una categoria valida del tipo del movimiento. */
export const isCategoryForType = (
  type: OneOffMovementType,
  category: string,
): boolean =>
  type === OneOffMovementType.EXPENSE
    ? EXPENSE_CATEGORIES.has(category)
    : INCOME_CATEGORIES.has(category);

/**
 * La categoria que corresponde al tipo, o null si falta, si viene la del otro
 * tipo o si no pertenece al enum. Un gasto lleva expenseCategory y NO
 * incomeCategory, y al reves.
 */
export const pickCategoryForType = (
  type: OneOffMovementType,
  fields: OneOffCategoryFields,
): string | null => {
  const [own, other] =
    type === OneOffMovementType.EXPENSE
      ? [fields.expenseCategory, fields.incomeCategory]
      : [fields.incomeCategory, fields.expenseCategory];
  if (other !== undefined && other !== null) return null;
  if (own === undefined || own === null) return null;
  return isCategoryForType(type, own) ? own : null;
};
