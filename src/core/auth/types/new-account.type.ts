import { Currency } from '@/common/enums';
import {
  LegalConsentSource,
  LegalPlatform,
} from '@/core/legal/enums/legal.enums';

/** Datos para crear una cuenta por el camino de `register`. */
export interface NewAccount {
  email: string;
  passwordHash: string;
  hasPassword: boolean;
  firstName: string;
  lastName?: string;
  currency?: Currency;
  timezone?: string;
  /**
   * Origen de la evidencia legal que se escribe con la cuenta. El llamador ya
   * comprobo que el cliente acepto las versiones vigentes.
   */
  consentSource: LegalConsentSource;
  /** Plataforma desde la que se acepto, si la app la informo. */
  consentPlatform?: LegalPlatform;
}
