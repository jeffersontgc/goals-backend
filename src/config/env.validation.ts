import * as Joi from 'joi';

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

  EXPO_PUSH_URL: Joi.string()
    .uri()
    .default('https://exp.host/--/api/v2/push/send'),
});
