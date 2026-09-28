import { ValidationOptions, registerDecorator } from 'class-validator';

import { OneOffMovementType } from '@/common/enums';

import {
  OneOffCategoryFields,
  pickCategoryForType,
} from '../one-off-category.helpers';

const MOVEMENT_TYPES = new Set<string>(Object.values(OneOffMovementType));

/**
 * Va sobre `type`: exige la categoria de ese tipo y rechaza la del otro. Un
 * gasto con incomeCategory, o sin expenseCategory, no pasa.
 */
export const HasCategoryForType =
  (options?: ValidationOptions) =>
  (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'hasCategoryForType',
      target: target.constructor,
      propertyName,
      options: {
        message:
          'un gasto lleva expenseCategory y un ingreso incomeCategory, no ambas',
        ...options,
      },
      validator: {
        validate: (value: unknown, args): boolean =>
          typeof value === 'string' &&
          MOVEMENT_TYPES.has(value) &&
          pickCategoryForType(
            value as OneOffMovementType,
            (args?.object ?? {}) as OneOffCategoryFields,
          ) !== null,
      },
    });
  };
