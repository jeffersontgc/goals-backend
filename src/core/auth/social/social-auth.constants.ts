/** Inyecta la lista de verificadores; `SocialLoginService` la indexa por proveedor. */
export const SOCIAL_TOKEN_VERIFIERS = Symbol('SOCIAL_TOKEN_VERIFIERS');

/** Resolutores de claves (JWKS), uno por proveedor y creados una sola vez. */
export const APPLE_JWKS = Symbol('APPLE_JWKS');
export const MICROSOFT_JWKS = Symbol('MICROSOFT_JWKS');
export const FACEBOOK_JWKS = Symbol('FACEBOOK_JWKS');
export const GOOGLE_OAUTH_CLIENT = Symbol('GOOGLE_OAUTH_CLIENT');

export const JWT_ALGORITHMS = ['RS256'];

export const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';
export const APPLE_ISSUER = 'https://appleid.apple.com';

/**
 * Tenant fijo de las cuentas Microsoft personales (MSA). Aceptar solo este
 * emisor deja fuera a los tenants de organizacion, donde el claim `email` es
 * editable por el administrador del tenant (ataque nOAuth).
 */
export const MICROSOFT_CONSUMERS_TENANT_ID =
  '9188040d-6c67-4c5b-b112-36a2a5c5c1ad';
export const MICROSOFT_JWKS_URL =
  'https://login.microsoftonline.com/consumers/discovery/v2.0/keys';
export const MICROSOFT_ISSUER = `https://login.microsoftonline.com/${MICROSOFT_CONSUMERS_TENANT_ID}/v2.0`;

export const FACEBOOK_JWKS_URL =
  'https://limited.facebook.com/.well-known/oauth/openid/jwks/';
export const FACEBOOK_ISSUER = 'https://www.facebook.com';
export const FACEBOOK_GRAPH_URL = 'https://graph.facebook.com/v21.0';
export const FACEBOOK_GRAPH_TIMEOUT_MS = 5000;

/** Emisores que usa Google en sus id_token. */
export const GOOGLE_ISSUERS = [
  'accounts.google.com',
  'https://accounts.google.com',
];
