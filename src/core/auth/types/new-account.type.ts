import { Currency } from '@/common/enums';

/** Datos para crear una cuenta por el camino de `register`. */
export interface NewAccount {
  email: string;
  passwordHash: string;
  hasPassword: boolean;
  firstName: string;
  lastName?: string;
  currency?: Currency;
  timezone?: string;
}
