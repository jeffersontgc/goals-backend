import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';

import { AppModule } from '../src/app.module';

import { legalConsentFields } from './e2e.helpers';

describe('smoke flow', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = mod.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const gql =
    (token?: string) => (query: string, variables?: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post('/graphql')
        .set(token ? { Authorization: `Bearer ${token}` } : {})
        .send({ query, variables });

  it('register -> create goal -> deposit -> history + analytics reflect it', async () => {
    const email = `e2e_${Date.now()}@x.test`;

    const reg = await gql()(
      `mutation($i: RegisterInput!){
         register(input:$i){ accessToken user { uuid email } }
       }`,
      {
        i: {
          email,
          password: '12345678',
          firstName: 'E2E',
          ...legalConsentFields(app),
        },
      },
    );
    expect(reg.body.errors).toBeUndefined();
    const token = reg.body.data.register.accessToken as string;

    const create = await gql(token)(
      `mutation($i: CreateGoalInput!){
         createGoal(input:$i){ uuid name targetAmount currentAmount status }
       }`,
      { i: { name: 'Test goal', targetAmount: 500 } },
    );
    expect(create.body.errors).toBeUndefined();
    const goalUuid = create.body.data.createGoal.uuid as string;
    expect(goalUuid).toBeDefined();

    // Un abono sale del balance real: sin un ingreso RECIBIDO se bloquea.
    const income = await gql(token)(
      `mutation($i: CreateIncomeInput!){ createIncome(input:$i){ uuid } }`,
      {
        i: {
          name: 'Fondeo smoke',
          amount: 100,
          category: 'SALARY',
          activeFromMonth: '2020-01',
          activeToMonth: '2020-01',
        },
      },
    );
    expect(income.body.errors).toBeUndefined();
    const received = await gql(token)(
      `mutation($uuid: ID!){
         setIncomeMonthStatus(incomeUuid:$uuid, monthKey:"2020-01", status: RECEIVED){ status }
       }`,
      { uuid: income.body.data.createIncome.uuid },
    );
    expect(received.body.errors).toBeUndefined();

    const add = await gql(token)(
      `mutation($i: CreateGoalTransactionInput!){
         createGoalTransaction(input:$i){ uuid amount type }
       }`,
      {
        i: {
          goalUuid,
          amount: 100,
          type: 'DEPOSIT',
          idempotencyKey: randomUUID(),
        },
      },
    );
    expect(add.body.errors).toBeUndefined();
    expect(Number(add.body.data.createGoalTransaction.amount)).toBe(100);

    // El historial se escribe via un listener de eventos fire-and-forget
    // (@OnEvent, no emitAsync), asi que se sondea en vez de dormir un tiempo
    // fijo: bajo carga (varios e2e en paralelo) un sleep fijo es flaky.
    let nodes: Array<{ action: string }> = [];
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const hist = await gql(token)(
        `{ goalsHistory { nodes { action amount goalName } pageInfo { hasNextPage } } }`,
      );
      expect(hist.body.errors).toBeUndefined();
      nodes = hist.body.data.goalsHistory.nodes as Array<{ action: string }>;
      if (nodes.length >= 2) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(nodes.length).toBeGreaterThanOrEqual(2);
    const actions = nodes.map((n) => n.action);
    expect(actions).toContain('GOAL_CREATED');
    expect(actions).toContain('DEPOSIT');

    const ag = await gql(token)(
      `{ goalsAnalytics { totalDeposits netSavings goalsCreated } }`,
    );
    expect(ag.body.errors).toBeUndefined();
    expect(Number(ag.body.data.goalsAnalytics.totalDeposits)).toBe(100);
    expect(Number(ag.body.data.goalsAnalytics.netSavings)).toBe(100);
    expect(ag.body.data.goalsAnalytics.goalsCreated).toBe(1);
  }, 30000);
});
