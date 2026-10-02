import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PushNotificationsService } from '../src/push-notifications/push-notifications.service';
import { REMINDER_CLOCK } from '../src/reminders/reminder-clock';

/** Llamada GraphQL autenticada como un usuario concreto. */
export type Gql = (
  query: string,
  variables?: Record<string, unknown>,
) => request.Test;

export interface GqlError {
  message: string;
  extensions?: { code?: string; available?: number };
}

/** Lo que devuelve un registro e2e: el cliente y lo necesario para probar sesiones. */
export interface E2eUser {
  gql: Gql;
  email: string;
  uuid: string;
  accessToken: string;
  refreshToken: string;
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

/**
 * App e2e para recordatorios: reloj controlable y envio de push falso que
 * responde lo que diga `sendWithOutcome` (y registra cada llamada).
 */
export const createRemindersE2eApp = async (
  clock: () => Date,
  sendWithOutcome: jest.Mock,
): Promise<INestApplication> => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(REMINDER_CLOCK)
    .useValue(clock)
    .compile();
  const app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  // Solo se reemplaza el envio: el resto del servicio (p. ej. el borrado de
  // cuenta) sigue siendo el real.
  jest
    .spyOn(app.get(PushNotificationsService), 'sendWithOutcome')
    .mockImplementation(sendWithOutcome);
  return app;
};

/**
 * Campos de aceptacion legal que manda la app al registrarse: las versiones
 * vigentes de la config de esa app. Todo `register` (y el alta social) los
 * necesita.
 */
export const legalConsentFields = (
  app: INestApplication,
): { acceptedTermsVersion: string; acceptedPrivacyVersion: string } => {
  const config = app.get(ConfigService);
  return {
    acceptedTermsVersion: config.get<string>('LEGAL_TERMS_VERSION') as string,
    acceptedPrivacyVersion: config.get<string>(
      'LEGAL_PRIVACY_VERSION',
    ) as string,
  };
};

/** Cliente GraphQL con el access token dado. */
export const gqlAs =
  (app: INestApplication, accessToken: string): Gql =>
  (query, variables) =>
    request(app.getHttpServer())
      .post('/graphql')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ query, variables });

/**
 * Registra un usuario nuevo (aceptando lo legal vigente desde Android, como la
 * app) y devuelve su sesion.
 */
export const registerE2eUser = async (
  app: INestApplication,
  timezone = 'America/Guatemala',
  currency?: string,
): Promise<E2eUser> => {
  const email = `e2e-${randomUUID()}@test.com`;
  const res = await request(app.getHttpServer())
    .post('/graphql')
    .send({
      query: `mutation ($input: RegisterInput!) {
        register(input: $input) { accessToken refreshToken user { uuid } }
      }`,
      variables: {
        input: {
          email,
          password: 'password123',
          firstName: 'E2E',
          timezone,
          ...(currency ? { currency } : {}),
          ...legalConsentFields(app),
          platform: 'ANDROID',
        },
      },
    });
  const { accessToken, refreshToken, user } = res.body.data.register as {
    accessToken: string;
    refreshToken: string;
    user: { uuid: string };
  };
  return {
    gql: gqlAs(app, accessToken),
    email,
    uuid: user.uuid,
    accessToken,
    refreshToken,
  };
};

/** Registra un usuario nuevo y devuelve su cliente GraphQL. */
export const registerGqlUser = async (
  app: INestApplication,
  timezone = 'America/Guatemala',
): Promise<Gql> => (await registerE2eUser(app, timezone)).gql;

/** Primer error de la respuesta, tipado. */
export const firstError = (res: request.Response): GqlError | undefined =>
  (res.body.errors as GqlError[] | undefined)?.[0];

export const CREATE_GOAL_TX = `mutation ($input: CreateGoalTransactionInput!) {
  createGoalTransaction(input: $input) { uuid goalUuid amount type }
}`;
