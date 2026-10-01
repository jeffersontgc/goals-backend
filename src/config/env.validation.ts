import * as Joi from 'joi';

import {
  DEFAULT_LEGAL_VERSION,
  LEGAL_VERSION_PATTERN,
} from '@/core/legal/legal.constants';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  APP_PORT: Joi.number().integer().min(1).max(65535).default(3000),

  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().integer().default(5432),
  DB_USER: Joi.string().required(),
  DB_PASS: Joi.string().allow('').required(),
  DB_NAME: Joi.string().required(),
  DB_SCHEMA: Joi.string().default('public'),

  JWT_ACCESS_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_TTL: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_TTL: Joi.string().default('30d'),
  BCRYPT_ROUNDS: Joi.number().integer().min(4).max(15).default(10),

  GRAPHQL_PLAYGROUND: Joi.boolean()
    .truthy('true')
    .falsy('false')
    .default(false),
  GRAPHQL_INTROSPECTION: Joi.boolean()
    .truthy('true')
    .falsy('false')
    .default(false),

  CORS_ORIGINS: Joi.string().default(''),

  THROTTLE_TTL: Joi.number().integer().default(60),
  THROTTLE_LIMIT: Joi.number().integer().default(100),

  // Versiones vigentes de terminos y privacidad (fecha YYYY-MM-DD). Cambiarlas
  // pide una nueva aceptacion a todos los usuarios (legalStatus.needsReconsent).
  LEGAL_TERMS_VERSION: Joi.string()
    .pattern(LEGAL_VERSION_PATTERN)
    .default(DEFAULT_LEGAL_VERSION),
  LEGAL_PRIVACY_VERSION: Joi.string()
    .pattern(LEGAL_VERSION_PATTERN)
    .default(DEFAULT_LEGAL_VERSION),

  EXPO_PUSH_URL: Joi.string()
    .uri()
    .default('https://exp.host/--/api/v2/push/send'),

  // Login social. Todos opcionales: un proveedor sin configurar queda
  // deshabilitado y socialLogin responde Unauthorized.
  GOOGLE_CLIENT_IDS: Joi.string().allow('').default(''), // lista separada por comas
  APPLE_BUNDLE_ID: Joi.string().allow('').default(''),
  MICROSOFT_CLIENT_ID: Joi.string().allow('').default(''),
  FACEBOOK_APP_ID: Joi.string().allow('').default(''),
  FACEBOOK_APP_SECRET: Joi.string().allow('').default(''),
});
