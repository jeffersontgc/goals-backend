import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';

describe('Integracion Metas + Finanzas (e2e)', () => {
  let app: INestApplication;
  let token: string;

  const gql = (query: string, variables?: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/graphql')
      .set('Authorization', `Bearer ${token}`)
      .send({ query, variables });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    // La MISMA configuracion que produccion.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    const email = `integracion-${Date.now()}@test.com`;
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({
        query: `
          mutation ($input: RegisterInput!) {
            register(input: $input) { accessToken user { uuid timezone } }
          }
        `,
        variables: {
          input: {
            email,
            password: 'password123',
            firstName: 'Integracion',
            timezone: 'America/Guatemala',
          },
        },
      });
    token = res.body.data.register.accessToken;
    expect(res.body.data.register.user.timezone).toBe('America/Guatemala');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('modulo Metas', () => {
    let goalUuid: string;

    it('crea una meta y registra un abono con el uuid de la meta', async () => {
      const created = await gql(
        `mutation ($input: CreateGoalInput!) { createGoal(input: $input) { uuid status completedAt } }`,
        { input: { name: 'Laptop', targetAmount: 100 } },
      );
      goalUuid = created.body.data.createGoal.uuid;
      expect(created.body.data.createGoal.status).toBe('PENDING');
      expect(created.body.data.createGoal.completedAt).toBeNull();

      const deposited = await gql(
        `mutation ($input: CreateGoalTransactionInput!) {
           createGoalTransaction(input: $input) { uuid goalUuid amount }
         }`,
        { input: { goalUuid, amount: 100, type: 'DEPOSIT' } },
      );
      expect(deposited.body.data.createGoalTransaction.goalUuid).toBe(goalUuid);

      // El historial se escribe via un listener de eventos fire-and-forget
      // (@OnEvent, no emitAsync): hay que darle un tick antes de leerlo.
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    it('marca la meta completada con completedAt', async () => {
      const res = await gql(
        `query ($uuid: ID!) { goal(uuid: $uuid) { status completedAt } }`,
        {
          uuid: goalUuid,
        },
      );
      expect(res.body.data.goal.status).toBe('COMPLETED');
      expect(res.body.data.goal.completedAt).not.toBeNull();
    });

    it('expone el historial con los uuid publicos y paginacion por cursor', async () => {
      const res = await gql(`
        query {
          goalsHistory(pagination: { first: 10 }) {
            pageInfo { hasNextPage endCursor }
            nodes { action goalName goalUuid transactionUuid }
          }
        }
      `);
      const actions = res.body.data.goalsHistory.nodes.map(
        (node: { action: string }) => node.action,
      );
      expect(actions).toContain('GOAL_CREATED');
      expect(actions).toContain('DEPOSIT');

      const deposit = res.body.data.goalsHistory.nodes.find(
        (node: { action: string }) => node.action === 'DEPOSIT',
      );
      expect(deposit.goalUuid).toBe(goalUuid);
      expect(deposit.transactionUuid).not.toBeNull();
    });
  });

  describe('modulo Finanzas', () => {
    let expenseUuid: string;

    it('crea un gasto vigente desde el mes indicado', async () => {
      const res = await gql(
        `mutation ($input: CreateFixedExpenseInput!) {
           createFixedExpense(input: $input) { uuid activeFrom activeTo }
         }`,
        {
          input: {
            name: 'Renta',
            amount: 500,
            category: 'HOUSING',
            activeFromMonth: '2026-03',
          },
        },
      );
      expenseUuid = res.body.data.createFixedExpense.uuid;
      expect(res.body.data.createFixedExpense.activeFrom).toBe('2026-03-01');
      expect(res.body.data.createFixedExpense.activeTo).toBeNull();
    });

    it('no lo incluye en meses anteriores a su vigencia', async () => {
      const res = await gql(
        `query { expenseMonthPlan(monthKey: "2026-02") { items { name } } }`,
      );
      expect(res.body.data.expenseMonthPlan.items).toEqual([]);
    });

    it('lo incluye en el mes de inicio y en los siguientes', async () => {
      const marzo = await gql(
        `query { expenseMonthPlan(monthKey: "2026-03") { items { name amount status } } }`,
      );
      expect(marzo.body.data.expenseMonthPlan.items).toEqual([
        { name: 'Renta', amount: 500, status: 'PENDING' },
      ]);

      const mayo = await gql(
        `query { expenseMonthPlan(monthKey: "2026-05") { items { name status } } }`,
      );
      expect(mayo.body.data.expenseMonthPlan.items).toHaveLength(1);
    });

    it('congela el monto del mes ya pagado cuando sube la plantilla', async () => {
      await gql(
        `mutation ($uuid: ID!) {
           setExpenseMonthStatus(expenseUuid: $uuid, monthKey: "2026-03", status: PAID) {
             amount status
           }
         }`,
        { uuid: expenseUuid },
      );

      await gql(
        `mutation ($uuid: ID!, $input: UpdateFixedExpenseInput!) {
           updateFixedExpense(uuid: $uuid, input: $input) { amount }
         }`,
        { uuid: expenseUuid, input: { amount: 550 } },
      );

      const marzo = await gql(
        `query { expenseMonthPlan(monthKey: "2026-03") { items { amount status } } }`,
      );
      expect(marzo.body.data.expenseMonthPlan.items[0].amount).toBe(500);

      const abril = await gql(
        `query { expenseMonthPlan(monthKey: "2026-04") { items { amount status } } }`,
      );
      expect(abril.body.data.expenseMonthPlan.items[0].amount).toBe(550);
    });

    it('al darlo de baja desaparece de los meses siguientes y se queda en los anteriores', async () => {
      await gql(
        `mutation ($uuid: ID!) { endFixedExpense(uuid: $uuid, activeToMonth: "2026-04") { activeTo } }`,
        { uuid: expenseUuid },
      );

      const mayo = await gql(
        `query { expenseMonthPlan(monthKey: "2026-05") { items { name } } }`,
      );
      expect(mayo.body.data.expenseMonthPlan.items).toEqual([]);

      const marzo = await gql(
        `query { expenseMonthPlan(monthKey: "2026-03") { items { name amount status } } }`,
      );
      expect(marzo.body.data.expenseMonthPlan.items).toEqual([
        { name: 'Renta', amount: 500, status: 'PAID' },
      ]);
    });

    it('rechaza fijar el estado de un mes fuera de la vigencia', async () => {
      const res = await gql(
        `mutation ($uuid: ID!) {
           setExpenseMonthStatus(expenseUuid: $uuid, monthKey: "2026-07", status: PAID) { status }
         }`,
        { uuid: expenseUuid },
      );
      expect(res.body.errors?.[0]?.message).toContain('no esta vigente');
    });

    it('las analiticas del mes coinciden con el plan', async () => {
      const res = await gql(`
        query {
          financeAnalytics(yearMonth: "2026-03") {
            totalExpensesPlanned totalExpensesPaid totalExpensesSkipped expensesByCategory
          }
        }
      `);
      const analytics = res.body.data.financeAnalytics;
      // Los campos son @Field(() => Float): por GraphQL salen como numero,
      // aunque la propiedad de la entidad sea string. No compares cadenas aqui.
      expect(analytics.totalExpensesPlanned).toBe(500);
      expect(analytics.totalExpensesPaid).toBe(500);
      expect(analytics.totalExpensesSkipped).toBe(0);
      expect(analytics.expensesByCategory).toEqual({ housing: 500 });
    });

    it('deja fuera de planned lo omitido', async () => {
      const gym = await gql(
        `mutation ($input: CreateFixedExpenseInput!) {
           createFixedExpense(input: $input) { uuid }
         }`,
        {
          input: {
            name: 'Gym',
            amount: 40,
            category: 'HEALTH',
            activeFromMonth: '2026-03',
          },
        },
      );
      await gql(
        `mutation ($uuid: ID!) {
           setExpenseMonthStatus(expenseUuid: $uuid, monthKey: "2026-03", status: SKIPPED) { status }
         }`,
        { uuid: gym.body.data.createFixedExpense.uuid },
      );

      const res = await gql(`
        query {
          financeAnalytics(yearMonth: "2026-03") {
            totalExpensesPlanned totalExpensesSkipped
          }
        }
      `);
      // Gym omitido no suma en planned; suma en skipped.
      expect(res.body.data.financeAnalytics.totalExpensesPlanned).toBe(500);
      expect(res.body.data.financeAnalytics.totalExpensesSkipped).toBe(40);
    });
  });

  describe('separacion de dominios', () => {
    it('el schema no mezcla los dos dominios en una sola operacion', async () => {
      const res = await request(app.getHttpServer())
        .post('/graphql')
        .set('Authorization', `Bearer ${token}`)
        .send({
          query: `
            query {
              __schema { queryType { fields { name } } }
            }
          `,
        });
      const names: string[] = res.body.data.__schema.queryType.fields.map(
        (field: { name: string }) => field.name,
      );

      // Nombres viejos, ambiguos entre dominios: no deben existir.
      expect(names).not.toContain('transactions');
      expect(names).not.toContain('historyGoals');
      expect(names).not.toContain('historyFinance');
      expect(names).not.toContain('monthExpenseStatuses');
      expect(names).not.toContain('monthIncomeStatuses');

      // Nombres nuevos, con dominio explicito.
      expect(names).toContain('goalTransactions');
      expect(names).toContain('goalsHistory');
      expect(names).toContain('financeHistory');
      expect(names).toContain('expenseMonthPlan');
      expect(names).toContain('incomeMonthPlan');
    });
  });
});
