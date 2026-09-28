import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';

import { AppModule } from '../src/app.module';

/** Llamada GraphQL autenticada como un usuario concreto. */
export type Gql = (
  query: string,
  variables?: Record<string, unknown>,
) => request.Test;

export interface GqlError {
  message: string;
  extensions?: { code?: string; available?: number };
}

/**
 * App e2e con la MISMA configuracion que produccion (ValidationPipe global).
 * Cada suite levanta la suya: asi tiene su propio contador del throttler.
 */
export const createE2eApp = async (): Promise<INestApplication> => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  return app;
};

/** Registra un usuario nuevo y devuelve su cliente GraphQL. */
export const registerGqlUser = async (
  app: INestApplication,
  timezone = 'America/Guatemala',
): Promise<Gql> => {
  const res = await request(app.getHttpServer())
    .post('/graphql')
    .send({
      query: `mutation ($input: RegisterInput!) { register(input: $input) { accessToken } }`,
      variables: {
        input: {
          email: `e2e-${randomUUID()}@test.com`,
          password: 'password123',
          firstName: 'E2E',
          timezone,
        },
      },
    });
  const accessToken: string = res.body.data.register.accessToken;
  return (query, variables) =>
    request(app.getHttpServer())
      .post('/graphql')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ query, variables });
};

/** Primer error de la respuesta, tipado. */
export const firstError = (res: request.Response): GqlError | undefined =>
  (res.body.errors as GqlError[] | undefined)?.[0];

export const CREATE_GOAL_TX = `mutation ($input: CreateGoalTransactionInput!) {
  createGoalTransaction(input: $input) { uuid goalUuid amount type }
}`;
