import { registerEnumType } from '@nestjs/graphql';

/** Documento legal aceptado. Se guarda tal cual en `legal_consents.document`. */
export enum LegalDocument {
  TERMS = 'TERMS',
  PRIVACY = 'PRIVACY',
}

/** Desde donde se acepto. Nulo si la app no lo informa. */
export enum LegalPlatform {
  IOS = 'ios',
  ANDROID = 'android',
  WEB = 'web',
}
registerEnumType(LegalPlatform, { name: 'LegalPlatform' });

/** Momento del alta o de la nueva aceptacion que dejo la evidencia. */
export enum LegalConsentSource {
  REGISTER = 'REGISTER',
  SOCIAL_SIGNUP = 'SOCIAL_SIGNUP',
  RECONSENT = 'RECONSENT',
}
