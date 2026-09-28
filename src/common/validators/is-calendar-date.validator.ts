import { ValidationOptions, registerDecorator } from 'class-validator';

import { isDateKey } from '@/common/utils/month-window.util';

/** Dia real del calendario con forma YYYY-MM-DD (rechaza 2026-02-30). */
export const IsCalendarDate =
  (options?: ValidationOptions) =>
  (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'isCalendarDate',
      target: target.constructor,
      propertyName,
      options: {
        message: `${propertyName} debe ser un dia real con formato YYYY-MM-DD`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isDateKey(value),
      },
    });
  };
