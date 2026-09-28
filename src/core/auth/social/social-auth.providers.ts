import { Provider } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet } from 'jose';

import {
  APPLE_JWKS,
  APPLE_JWKS_URL,
  FACEBOOK_JWKS,
  FACEBOOK_JWKS_URL,
  GOOGLE_OAUTH_CLIENT,
  MICROSOFT_JWKS,
  MICROSOFT_JWKS_URL,
  SOCIAL_TOKEN_VERIFIERS,
} from './social-auth.constants';
import { SocialTokenVerifier } from './social-token-verifier';
import { AppleTokenVerifier } from './verifiers/apple-token.verifier';
import { FacebookTokenVerifier } from './verifiers/facebook-token.verifier';
import { GoogleTokenVerifier } from './verifiers/google-token.verifier';
import { MicrosoftTokenVerifier } from './verifiers/microsoft-token.verifier';

/**
 * Los JWKS remotos se crean una vez (singleton) y cachean las claves; no se
 * descargan hasta el primer token de ese proveedor.
 */
const keyResolverProviders: Provider[] = [
  {
    provide: APPLE_JWKS,
    useFactory: () => createRemoteJWKSet(new URL(APPLE_JWKS_URL)),
  },
  {
    provide: MICROSOFT_JWKS,
    useFactory: () => createRemoteJWKSet(new URL(MICROSOFT_JWKS_URL)),
  },
  {
    provide: FACEBOOK_JWKS,
    useFactory: () => createRemoteJWKSet(new URL(FACEBOOK_JWKS_URL)),
  },
  { provide: GOOGLE_OAUTH_CLIENT, useFactory: () => new OAuth2Client() },
];

const verifierClasses = [
  GoogleTokenVerifier,
  AppleTokenVerifier,
  MicrosoftTokenVerifier,
  FacebookTokenVerifier,
];

export const socialAuthProviders: Provider[] = [
  ...keyResolverProviders,
  ...verifierClasses,
  {
    provide: SOCIAL_TOKEN_VERIFIERS,
    inject: verifierClasses,
    useFactory: (...verifiers: SocialTokenVerifier[]) => verifiers,
  },
];
