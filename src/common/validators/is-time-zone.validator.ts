import { ValidationOptions, registerDecorator } from 'class-validator';

/** true si el runtime reconoce la zona (nombre IANA valido). */
export const isValidTimeZone = (value: unknown): boolean => {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

export const IsTimeZone =
  (options?: ValidationOptions) =>
  (target: object, propertyName: string): void => {
    registerDecorator({
      name: 'isTimeZone',
      target: target.constructor,
      propertyName,
      options: {
        message:
          'debe ser un nombre de zona horaria IANA valido, por ejemplo America/Guatemala',
        ...options,
      },
      validator: { validate: (value: unknown) => isValidTimeZone(value) },
    });
  };
