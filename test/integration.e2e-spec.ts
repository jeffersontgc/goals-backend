import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';

import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module';
import { AuthProvider } from '../src/core/auth/enums/auth-provider.enum';
import { SocialTokenVerifier } from '../src/core/auth/social/social-token-verifier';
import { GoogleTokenVerifier } from '../src/core/auth/social/verifiers/google-token.verifier';
import { RemindersScheduler } from '../src/reminders/reminders.scheduler';

import {
  CREATE_GOAL_TX,
  createE2eApp,
  createRemindersE2eApp,
  E2eUser,
  firstError,
  Gql as E2eGql,
  legalConsentFields,
  registerE2eUser,
  registerGqlUser,
} from './e2e.helpers';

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
            ...legalConsentFields(app),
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

    // Los abonos salen del balance real (ingresos recibidos - gastos pagados):
    // sin fondeo se bloquean. El ingreso vive solo en 2020-01 para no alterar
    // los planes y analiticas de los meses que prueban los tests de Finanzas.
    beforeAll(async () => {
      const income = await gql(
        `mutation ($input: CreateIncomeInput!) { createIncome(input: $input) { uuid } }`,
        {
          input: {
            name: 'Fondeo Metas',
            amount: 1000,
            category: 'SALARY',
            activeFromMonth: '2020-01',
            activeToMonth: '2020-01',
          },
        },
      );
      const received = await gql(
        `mutation ($uuid: ID!) {
           setIncomeMonthStatus(incomeUuid: $uuid, monthKey: "2020-01", status: RECEIVED) { status }
         }`,
        { uuid: income.body.data.createIncome.uuid },
      );
      expect(received.body.errors).toBeUndefined();
    });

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
        {
          input: {
            goalUuid,
            amount: 100,
            type: 'DEPOSIT',
            idempotencyKey: randomUUID(),
          },
        },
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

    // Regresion: targetDate es un dia del calendario, no un instante. Se
    // declaraba como DateTime sobre una propiedad Date y el servicio hacia
    // `new Date(input.targetDate)`, que interpreta la fecha como medianoche UTC.
    // Al escribirla en una columna `date` desde una zona detras de UTC, retrocedia
    // un dia; y al serializarla, DateTime no sabia con un string y devolvia null
    // con un error PARCIAL, asi que la meta llegaba entera pero sin fecha.
    //
    // Sin el fix, cualquiera de los tres expect falla.
    it('conserva targetDate exacto, sin desplazarlo de dia', async () => {
      const created = await gql(
        `mutation ($input: CreateGoalInput!) {
           createGoal(input: $input) { uuid }
         }`,
        {
          input: {
            name: 'Meta con fecha',
            targetAmount: 100,
            targetDate: '2026-12-31',
          },
        },
      );
      expect(created.body.errors).toBeUndefined();
      const uuid = created.body.data.createGoal.uuid;

      const leida = await gql(`query { goals { uuid targetDate } }`);
      expect(leida.body.errors).toBeUndefined();
      const meta = leida.body.data.goals.find(
        (g: { uuid: string }) => g.uuid === uuid,
      );
      expect(meta.targetDate).toBe('2026-12-31');

      // Cruzar el limite de mes es donde el desplazamiento se nota mas.
      const actualizada = await gql(
        `mutation ($uuid: ID!, $input: UpdateGoalInput!) {
           updateGoal(uuid: $uuid, input: $input) { targetDate }
         }`,
        { uuid, input: { targetDate: '2026-03-01' } },
      );
      expect(actualizada.body.data.updateGoal.targetDate).toBe('2026-03-01');
    });

    // Regresion: una actualizacion parcial tiene TRES casos, no dos. El merge
    // usaba `input.x ?? before.x`, que confunde "borra este campo" (null) con
    // "no lo toques" (undefined). Efecto visible: el usuario quitaba la fecha
    // objetivo, la app confirmaba "actualizado" y la fecha seguia ahi.
    //
    // Sin el fix, el primer expect falla.
    it('permite vaciar un campo opcional, y distingue no enviarlo', async () => {
      const creada = await gql(
        `mutation ($input: CreateGoalInput!) {
           createGoal(input: $input) { uuid }
         }`,
        {
          input: {
            name: 'Meta vaciable',
            targetAmount: 100,
            targetDate: '2026-11-30',
            category: 'TECH',
          },
        },
      );
      const uuid = creada.body.data.createGoal.uuid;

      // null explicito -> BORRA
      const vaciada = await gql(
        `mutation ($uuid: ID!, $input: UpdateGoalInput!) {
           updateGoal(uuid: $uuid, input: $input) { targetDate category }
         }`,
        { uuid, input: { targetDate: null } },
      );
      expect(vaciada.body.data.updateGoal.targetDate).toBeNull();
      // Lo que no se envia NO se toca.
      expect(vaciada.body.data.updateGoal.category).toBe('TECH');

      // Y un campo obligatorio no se puede corromper con null: se ignora.
      const intacta = await gql(
        `mutation ($uuid: ID!, $input: UpdateGoalInput!) {
           updateGoal(uuid: $uuid, input: $input) { name targetAmount }
         }`,
        { uuid, input: { name: null } },
      );
      expect(intacta.body.data.updateGoal.name).toBe('Meta vaciable');
      expect(intacta.body.data.updateGoal.targetAmount).toBe(100);
    });

    // Regresion: borrar un movimiento no deshacia su efecto. La meta seguia
    // contando dinero que ya no existia y se quedaba COMPLETED con cero
    // movimientos. La aritmetica del saldo estaba duplicada en `add` y el
    // borrado simplemente no la aplicaba; ahora la comparten.
    //
    // Sin el fix, los dos ultimos expect fallan.
    it('deshace el efecto de un movimiento al borrarlo', async () => {
      const creada = await gql(
        `mutation ($input: CreateGoalInput!) {
           createGoal(input: $input) { uuid }
         }`,
        { input: { name: 'Meta borrable', targetAmount: 100 } },
      );
      const uuid = creada.body.data.createGoal.uuid;

      const abono = await gql(
        `mutation ($input: CreateGoalTransactionInput!) {
           createGoalTransaction(input: $input) { uuid }
         }`,
        {
          input: {
            goalUuid: uuid,
            amount: 100,
            type: 'DEPOSIT',
            idempotencyKey: randomUUID(),
          },
        },
      );
      const txUuid = abono.body.data.createGoalTransaction.uuid;

      const completada = await gql(
        `query { goals { uuid currentAmount status } }`,
      );
      const antes = completada.body.data.goals.find(
        (g: { uuid: string }) => g.uuid === uuid,
      );
      expect(antes.currentAmount).toBe(100);
      expect(antes.status).toBe('COMPLETED');

      await gql(
        `mutation ($uuid: ID!) { deleteGoalTransaction(uuid: $uuid) { status } }`,
        { uuid: txUuid },
      );

      const tras = await gql(`query { goals { uuid currentAmount status } }`);
      const despues = tras.body.data.goals.find(
        (g: { uuid: string }) => g.uuid === uuid,
      );
      expect(despues.currentAmount).toBe(0);
      expect(despues.status).toBe('PENDING');
    });

    it('rechaza un targetDate que no sea un dia completo', async () => {
      const res = await gql(
        `mutation ($input: CreateGoalInput!) {
           createGoal(input: $input) { uuid }
         }`,
        {
          input: {
            name: 'Con hora',
            targetAmount: 100,
            targetDate: '2026-12-31T00:00:00Z',
          },
        },
      );
      expect(res.body.errors?.[0]?.extensions?.code).toBe('BAD_REQUEST');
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
            totalExpensesPlanned totalExpensesPaid totalExpensesSkipped
            expensesByCategory { category amount }
          }
        }
      `);
      const analytics = res.body.data.financeAnalytics;
      // Los campos son @Field(() => Float): por GraphQL salen como numero,
      // aunque la propiedad de la entidad sea string. No compares cadenas aqui.
      expect(analytics.totalExpensesPlanned).toBe(500);
      expect(analytics.totalExpensesPaid).toBe(500);
      expect(analytics.totalExpensesSkipped).toBe(0);
      // El desglose se guarda como mapa {categoria: importe} pero se expone como
      // lista tipada, con la categoria en el enum y no en el valor crudo de la
      // base. Ordenado por importe descendente.
      expect(analytics.expensesByCategory).toEqual([
        { category: 'HOUSING', amount: 500 },
      ]);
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
    // Un gasto que ya sabes cuando termina (una cuota a doce meses) se deja
    // puesto con su mes final y se apaga solo. Antes habia que acordarse de
    // darlo de baja el mes correcto.
    //
    // Va al FINAL del bloque a proposito: crea un gasto vigente durante varios
    // meses y los tests anteriores comprueban el contenido exacto de esos
    // planes, asi que ponerlo antes los rompe.
    it('acepta un mes final al crear y deja de aplicar despues', async () => {
      const creado = await gql(
        `mutation ($input: CreateFixedExpenseInput!) {
           createFixedExpense(input: $input) { activeFrom activeTo }
         }`,
        {
          input: {
            name: 'Cuota a doce meses',
            amount: 2500,
            category: 'DEBTS',
            activeFromMonth: '2028-08',
            activeToMonth: '2029-07',
          },
        },
      );
      expect(creado.body.errors).toBeUndefined();
      expect(creado.body.data.createFixedExpense.activeFrom).toBe('2028-08-01');
      // El mes final se guarda como el ULTIMO dia de ese mes, no el primero.
      expect(creado.body.data.createFixedExpense.activeTo).toBe('2029-07-31');

      const ultimo = await gql(
        `query { expenseMonthPlan(monthKey: "2029-07") { items { name } } }`,
      );
      expect(
        ultimo.body.data.expenseMonthPlan.items.map(
          (i: { name: string }) => i.name,
        ),
      ).toContain('Cuota a doce meses');

      const siguiente = await gql(
        `query { expenseMonthPlan(monthKey: "2029-08") { items { name } } }`,
      );
      expect(
        siguiente.body.data.expenseMonthPlan.items.map(
          (i: { name: string }) => i.name,
        ),
      ).not.toContain('Cuota a doce meses');
    });

    it('rechaza un mes final anterior al mes de inicio', async () => {
      const res = await gql(
        `mutation ($input: CreateFixedExpenseInput!) {
           createFixedExpense(input: $input) { uuid }
         }`,
        {
          input: {
            name: 'Al reves',
            amount: 10,
            category: 'OTHER',
            activeFromMonth: '2026-05',
            activeToMonth: '2026-01',
          },
        },
      );
      expect(res.body.errors?.[0]?.extensions?.code).toBe('BAD_REQUEST');
    });
    // El backend calculaba los ingresos omitidos y los descartaba: la pantalla de
    // analiticas podia mostrar la cifra en gastos y no en ingresos.
    //
    // Ojo con la semantica, que es la misma en los dos lados: `planned` EXCLUYE lo
    // omitido, asi que pendiente = planned - recibido. Restar tambien lo omitido
    // lo descontaria dos veces.
    it('expone los ingresos omitidos, fuera de planned', async () => {
      const creado = await gql(
        `mutation ($input: CreateIncomeInput!) {
           createIncome(input: $input) { uuid }
         }`,
        {
          input: {
            name: 'Extra omitible',
            amount: 300,
            category: 'FREELANCE',
            activeFromMonth: '2027-05',
          },
        },
      );
      const uuid = creado.body.data.createIncome.uuid;

      await gql(
        `mutation ($uuid: ID!) {
           setIncomeMonthStatus(
             incomeUuid: $uuid
             monthKey: "2027-05"
             status: SKIPPED
           ) { status }
         }`,
        { uuid },
      );

      const res = await gql(`
        query {
          financeAnalytics(yearMonth: "2027-05") {
            totalIncomesPlanned
            totalIncomesSkipped
          }
        }
      `);
      expect(res.body.errors).toBeUndefined();
      expect(res.body.data.financeAnalytics.totalIncomesSkipped).toBe(300);
      expect(res.body.data.financeAnalytics.totalIncomesPlanned).toBe(0);
    });
    // Regresion: dar de baja y reactivar llegaban al historial como una edicion
    // mas ("editaste"), justo la distincion que el formulario explica al usuario.
    // Sin el fix, la baja sale como EXPENSE_UPDATED y sin mes.
    it('distingue en el historial editar, dar de baja y reactivar', async () => {
      const creado = await gql(
        `mutation ($input: CreateFixedExpenseInput!) {
           createFixedExpense(input: $input) { uuid }
         }`,
        {
          input: {
            name: 'Ciclo de vida',
            amount: 90,
            category: 'OTHER',
            activeFromMonth: '2030-01',
          },
        },
      );
      const uuid = creado.body.data.createFixedExpense.uuid;

      await gql(
        `mutation ($uuid: ID!) {
           endFixedExpense(uuid: $uuid, activeToMonth: "2030-06") { uuid }
         }`,
        { uuid },
      );
      await gql(
        `mutation ($uuid: ID!) {
           endFixedExpense(uuid: $uuid, activeToMonth: null) { uuid }
         }`,
        { uuid },
      );
      // El historial se escribe por un listener fire-and-forget.
      await new Promise((resolve) => setTimeout(resolve, 150));

      const res = await gql(
        `query ($filter: HistoryFinanceFilter) {
           financeHistory(filter: $filter) { nodes { action monthKey } }
         }`,
        { filter: { entityUuid: uuid } },
      );
      const acciones = res.body.data.financeHistory.nodes;
      const baja = acciones.find(
        (n: { action: string }) => n.action === 'EXPENSE_ENDED',
      );
      expect(baja).toBeDefined();
      // La baja lleva el ultimo mes en que aplica: sin el, no dice desde cuando.
      expect(baja.monthKey).toBe('2030-06');
      expect(acciones.map((n: { action: string }) => n.action)).toContain(
        'EXPENSE_REACTIVATED',
      );
      expect(acciones.map((n: { action: string }) => n.action)).not.toContain(
        'EXPENSE_UPDATED',
      );
    });
    // Regresion: la paginacion del historial perdia entradas. Postgres guardaba
    // occurredAt con microsegundos y el cursor se codifica desde un Date de JS,
    // que solo tiene milisegundos. La comparacion `<` descartaba toda entrada del
    // mismo milisegundo con microsegundos menores: la pagina 1 decia
    // hasNextPage: true y la 2 llegaba vacia.
    //
    // Se fuerza el caso con SQL porque no depende de la suerte: dos entradas en
    // el mismo milisegundo, con distinto microsegundo.
    it('no pierde entradas del historial al paginar en el mismo milisegundo', async () => {
      const creados = await gql(`
        mutation {
          a: createFixedExpense(input: { name: "Mismo ms A", amount: 1, category: OTHER, activeFromMonth: "2031-01" }) { uuid }
          b: createFixedExpense(input: { name: "Mismo ms B", amount: 1, category: OTHER, activeFromMonth: "2031-01" }) { uuid }
        }
      `);
      expect(creados.body.errors).toBeUndefined();
      await new Promise((resolve) => setTimeout(resolve, 150));

      const ds = app.get(DataSource);
      // Acotado a los gastos recien creados por su uuid: sin esto, la consulta
      // recogia tambien las filas de ejecuciones anteriores del mismo test.
      const filas: { id: number; entityName: string }[] = await ds.query(
        `SELECT h.id, h."entityName" FROM history_finance h
           JOIN fixed_expenses f ON f.id = h."entityId"
          WHERE f.uuid IN ($1, $2) AND h.action = 'expense_created'
          ORDER BY h.id`,
        [creados.body.data.a.uuid, creados.body.data.b.uuid],
      );
      expect(filas).toHaveLength(2);
      await ds.query(
        `UPDATE history_finance SET "occurredAt" = '2031-01-01 10:00:00.123200+00' WHERE id = $1`,
        [filas[0].id],
      );
      await ds.query(
        `UPDATE history_finance SET "occurredAt" = '2031-01-01 10:00:00.123456+00' WHERE id = $1`,
        [filas[1].id],
      );

      const filtro = {
        from: '2031-01-01T00:00:00Z',
        to: '2031-01-02T00:00:00Z',
      };
      const vistos: string[] = [];
      let after: string | undefined;
      for (let pagina = 0; pagina < 5; pagina++) {
        const res = await gql(
          `query ($filter: HistoryFinanceFilter, $pagination: CursorPaginationInput) {
             financeHistory(filter: $filter, pagination: $pagination) {
               pageInfo { hasNextPage endCursor }
               nodes { entityName }
             }
           }`,
          { filter: filtro, pagination: { first: 1, after } },
        );
        const { nodes, pageInfo } = res.body.data.financeHistory;
        vistos.push(...nodes.map((n: { entityName: string }) => n.entityName));
        if (!pageInfo.hasNextPage) break;
        after = pageInfo.endCursor;
      }
      expect(vistos.sort()).toEqual(['Mismo ms A', 'Mismo ms B']);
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

// Al final a proposito: levanta su propia app (con el verificador de Google
// sustituido) despues de que la suite de arriba cerro la suya.
describe('Login social (e2e)', () => {
  let app: INestApplication;
  const socialEmail = `social-${Date.now()}@test.com`;
  const newPassword = 'password-social-123';

  const post = (
    query: string,
    variables?: Record<string, unknown>,
    accessToken?: string,
  ) =>
    request(app.getHttpServer())
      .post('/graphql')
      .set(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      .send({ query, variables });

  const socialLogin = () =>
    post(
      `mutation ($input: SocialLoginInput!) {
         socialLogin(input: $input) {
           accessToken
           user { uuid email hasPassword firstName timezone }
         }
       }`,
      {
        input: {
          provider: 'GOOGLE',
          token: 'fake-google-id-token',
          timezone: 'America/Guatemala',
          ...legalConsentFields(app),
        },
      },
    );

  // Sustituye solo la verificacion con Google: el resto (alta, tokens, BD) es real.
  const fakeGoogleVerifier: SocialTokenVerifier = {
    provider: AuthProvider.GOOGLE,
    isEnabled: () => true,
    verify: async () => ({
      email: socialEmail.toUpperCase(),
      firstName: 'Social',
      lastName: 'Google',
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleTokenVerifier)
      .useValue(fakeGoogleVerifier)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  let userUuid: string;
  let accessToken: string;

  it('la primera llamada crea la cuenta y la segunda entra al mismo usuario', async () => {
    const created = await socialLogin();
    expect(created.body.errors).toBeUndefined();
    const createdUser = created.body.data.socialLogin.user;
    expect(createdUser.email).toBe(socialEmail);
    expect(createdUser.hasPassword).toBe(false);
    expect(createdUser.firstName).toBe('Social');
    expect(createdUser.timezone).toBe('America/Guatemala');
    userUuid = createdUser.uuid;

    // Mismo camino que register: la config por defecto existe.
    const config = await post(
      `query { myConfig { uuid } }`,
      undefined,
      created.body.data.socialLogin.accessToken,
    );
    expect(config.body.errors).toBeUndefined();
    expect(config.body.data.myConfig.uuid).toBeDefined();

    const again = await socialLogin();
    expect(again.body.errors).toBeUndefined();
    expect(again.body.data.socialLogin.user.uuid).toBe(userUuid);
    accessToken = again.body.data.socialLogin.accessToken;
  });

  it('crea la contrasena sin la actual y despues entra con login normal', async () => {
    const changed = await post(
      `mutation ($input: ChangePasswordInput!) {
         changePassword(input: $input) { status }
       }`,
      { input: { newPassword } },
      accessToken,
    );
    expect(changed.body.errors).toBeUndefined();
    expect(changed.body.data.changePassword.status).toBe('ok');

    const loggedIn = await post(
      `mutation ($input: LoginInput!) {
         login(input: $input) { accessToken user { uuid hasPassword } }
       }`,
      { input: { email: socialEmail, password: newPassword } },
    );
    expect(loggedIn.body.errors).toBeUndefined();
    expect(loggedIn.body.data.login.user.uuid).toBe(userUuid);
    expect(loggedIn.body.data.login.user.hasPassword).toBe(true);
  });
});

// Al final a proposito: levanta su propia app (y con ella su propio contador
// del throttler) despues de que las suites de arriba cerraron las suyas. Cada
// test registra un usuario nuevo para empezar con balance 0.
describe('Balance disponible Metas <-> Finanzas (e2e)', () => {
  let app: INestApplication;

  type Gql = (
    query: string,
    variables?: Record<string, unknown>,
  ) => request.Test;

  interface GqlError {
    message: string;
    extensions?: { code?: string; available?: number };
  }

  interface BalanceView {
    balance: number;
    incomesReceived: number;
    expensesPaid: number;
    goalDeposits: number;
    goalWithdrawals: number;
  }

  interface GoalsAnalyticsView {
    yearMonth: string;
    totalDeposits: number;
    netSavings: number;
  }

  const BALANCE_QUERY = `query {
    availableBalance { balance incomesReceived expensesPaid goalDeposits goalWithdrawals }
  }`;

  const CREATE_TX = `mutation ($input: CreateGoalTransactionInput!) {
    createGoalTransaction(input: $input) { uuid goalUuid amount type }
  }`;

  const DELETE_TX = `mutation ($uuid: ID!) { deleteGoalTransaction(uuid: $uuid) { status } }`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const registerUser = async (): Promise<Gql> => {
    const res = await request(app.getHttpServer())
      .post('/graphql')
      .send({
        query: `mutation ($input: RegisterInput!) { register(input: $input) { accessToken } }`,
        variables: {
          input: {
            email: `balance-${randomUUID()}@test.com`,
            password: 'password123',
            firstName: 'Balance',
            ...legalConsentFields(app),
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

  const createIncome = async (
    gql: Gql,
    amount: number,
    monthKey: string,
  ): Promise<string> => {
    const res = await gql(
      `mutation ($input: CreateIncomeInput!) { createIncome(input: $input) { uuid } }`,
      {
        input: {
          name: `Ingreso ${monthKey}`,
          amount,
          category: 'SALARY',
          activeFromMonth: monthKey,
        },
      },
    );
    expect(res.body.errors).toBeUndefined();
    return res.body.data.createIncome.uuid;
  };

  const setIncomeStatus = async (
    gql: Gql,
    incomeUuid: string,
    monthKey: string,
    status: 'RECEIVED' | 'PENDING' | 'SKIPPED',
  ): Promise<void> => {
    const res = await gql(
      `mutation ($uuid: ID!, $monthKey: String!, $status: IncomeMonthStatus!) {
         setIncomeMonthStatus(incomeUuid: $uuid, monthKey: $monthKey, status: $status) { status }
       }`,
      { uuid: incomeUuid, monthKey, status },
    );
    expect(res.body.errors).toBeUndefined();
  };

  const createExpense = async (
    gql: Gql,
    amount: number,
    monthKey: string,
  ): Promise<string> => {
    const res = await gql(
      `mutation ($input: CreateFixedExpenseInput!) { createFixedExpense(input: $input) { uuid } }`,
      {
        input: {
          name: `Gasto ${monthKey}`,
          amount,
          category: 'HOUSING',
          activeFromMonth: monthKey,
        },
      },
    );
    expect(res.body.errors).toBeUndefined();
    return res.body.data.createFixedExpense.uuid;
  };

  const setExpenseStatus = async (
    gql: Gql,
    expenseUuid: string,
    monthKey: string,
    status: 'PAID' | 'PENDING' | 'SKIPPED',
  ): Promise<void> => {
    const res = await gql(
      `mutation ($uuid: ID!, $monthKey: String!, $status: ExpenseMonthStatus!) {
         setExpenseMonthStatus(expenseUuid: $uuid, monthKey: $monthKey, status: $status) { status }
       }`,
      { uuid: expenseUuid, monthKey, status },
    );
    expect(res.body.errors).toBeUndefined();
  };

  const createGoal = async (gql: Gql, targetAmount = 5000): Promise<string> => {
    const res = await gql(
      `mutation ($input: CreateGoalInput!) { createGoal(input: $input) { uuid } }`,
      { input: { name: 'Meta balance', targetAmount } },
    );
    expect(res.body.errors).toBeUndefined();
    return res.body.data.createGoal.uuid;
  };

  const sendTransaction = (
    gql: Gql,
    goalUuid: string,
    amount: number,
    type: 'DEPOSIT' | 'WITHDRAWAL',
    idempotencyKey: string = randomUUID(),
  ) => gql(CREATE_TX, { input: { goalUuid, amount, type, idempotencyKey } });

  const balanceOf = async (gql: Gql): Promise<BalanceView> => {
    const res = await gql(BALANCE_QUERY);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.availableBalance;
  };

  const goalAmountOf = async (gql: Gql, goalUuid: string): Promise<number> => {
    const res = await gql(
      `query ($uuid: ID!) { goal(uuid: $uuid) { currentAmount } }`,
      { uuid: goalUuid },
    );
    return res.body.data.goal.currentAmount;
  };

  /** Filas vivas en la tabla, sin pasar por la API: lo que cuenta de verdad. */
  const liveTransactionRows = async (goalUuid: string): Promise<number> => {
    const rows: { count: string }[] = await app.get(DataSource).query(
      `SELECT COUNT(*) AS count FROM transactions t
         JOIN goals g ON g.id = t."goalId"
        WHERE g.uuid = $1 AND t."deletedAt" IS NULL`,
      [goalUuid],
    );
    return Number(rows[0].count);
  };

  it('flujo completo: ingreso, gasto, abono, bloqueo, retiro y borrado', async () => {
    const gql = await registerUser();
    const goalUuid = await createGoal(gql);

    const income = await createIncome(gql, 1000, '2026-01');
    await setIncomeStatus(gql, income, '2026-01', 'RECEIVED');
    const expense = await createExpense(gql, 300, '2026-01');
    await setExpenseStatus(gql, expense, '2026-01', 'PAID');
    expect(await balanceOf(gql)).toEqual({
      balance: 700,
      incomesReceived: 1000,
      expensesPaid: 300,
      goalDeposits: 0,
      goalWithdrawals: 0,
    });

    const deposit = await sendTransaction(gql, goalUuid, 700, 'DEPOSIT');
    expect(deposit.body.errors).toBeUndefined();
    expect((await balanceOf(gql)).balance).toBe(0);

    const blocked = await sendTransaction(gql, goalUuid, 1, 'DEPOSIT');
    const error = blocked.body.errors?.[0] as GqlError;
    expect(error.extensions?.code).toBe('INSUFFICIENT_BALANCE');
    expect(error.extensions?.available).toBe(0);

    const withdrawal = await sendTransaction(gql, goalUuid, 200, 'WITHDRAWAL');
    expect(withdrawal.body.errors).toBeUndefined();
    expect((await balanceOf(gql)).balance).toBe(200);
    expect(await goalAmountOf(gql, goalUuid)).toBe(500);

    const removed = await gql(DELETE_TX, {
      uuid: withdrawal.body.data.createGoalTransaction.uuid,
    });
    expect(removed.body.errors).toBeUndefined();
    expect(await balanceOf(gql)).toEqual({
      balance: 0,
      incomesReceived: 1000,
      expensesPaid: 300,
      goalDeposits: 700,
      goalWithdrawals: 0,
    });
    expect(await goalAmountOf(gql, goalUuid)).toBe(700);
    expect(await liveTransactionRows(goalUuid)).toBe(1);
  });

  it('concurrencia: con balance 100, de dos abonos de 100 en paralelo pasa exactamente uno', async () => {
    const gql = await registerUser();
    const goalUuid = await createGoal(gql);
    const income = await createIncome(gql, 100, '2026-02');
    await setIncomeStatus(gql, income, '2026-02', 'RECEIVED');

    const responses = await Promise.all([
      sendTransaction(gql, goalUuid, 100, 'DEPOSIT'),
      sendTransaction(gql, goalUuid, 100, 'DEPOSIT'),
    ]);

    const succeeded = responses.filter((res) => !res.body.errors);
    const failed = responses.filter((res) => res.body.errors);
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect((failed[0].body.errors[0] as GqlError).extensions?.code).toBe(
      'INSUFFICIENT_BALANCE',
    );
    expect(await liveTransactionRows(goalUuid)).toBe(1);
    expect(await goalAmountOf(gql, goalUuid)).toBe(100);
    expect((await balanceOf(gql)).balance).toBe(0);
  });

  it('reintento: el mismo abono con la misma llave enviado dos veces en paralelo crea una transaccion', async () => {
    const gql = await registerUser();
    const goalUuid = await createGoal(gql);
    const income = await createIncome(gql, 500, '2026-02');
    await setIncomeStatus(gql, income, '2026-02', 'RECEIVED');
    const idempotencyKey = randomUUID();

    const responses = await Promise.all([
      sendTransaction(gql, goalUuid, 150, 'DEPOSIT', idempotencyKey),
      sendTransaction(gql, goalUuid, 150, 'DEPOSIT', idempotencyKey),
    ]);

    for (const res of responses) {
      expect(res.body.errors).toBeUndefined();
    }
    const [first, second] = responses.map(
      (res) => res.body.data.createGoalTransaction.uuid,
    );
    expect(second).toBe(first);
    expect(await liveTransactionRows(goalUuid)).toBe(1);
    expect(await goalAmountOf(gql, goalUuid)).toBe(150);
    expect((await balanceOf(gql)).balance).toBe(350);
  });

  it('balance con cada combinacion de estados contra la BD real', async () => {
    const gql = await registerUser();

    // Ingresos: recibido cuenta; pendiente y saltado no.
    const salary = await createIncome(gql, 1000, '2025-01');
    await setIncomeStatus(gql, salary, '2025-01', 'RECEIVED');
    await setIncomeStatus(gql, salary, '2025-02', 'RECEIVED');
    await setIncomeStatus(gql, salary, '2025-03', 'SKIPPED');
    await setIncomeStatus(gql, salary, '2025-04', 'RECEIVED');
    await setIncomeStatus(gql, salary, '2025-04', 'PENDING');
    // Gastos: pagado cuenta; pendiente y saltado no.
    const rent = await createExpense(gql, 300, '2025-01');
    await setExpenseStatus(gql, rent, '2025-01', 'PAID');
    await setExpenseStatus(gql, rent, '2025-02', 'SKIPPED');
    await setExpenseStatus(gql, rent, '2025-03', 'PAID');
    await setExpenseStatus(gql, rent, '2025-03', 'PENDING');
    expect(await balanceOf(gql)).toMatchObject({
      balance: 1700,
      incomesReceived: 2000,
      expensesPaid: 300,
    });

    // Abonos restan y retiros suman.
    const goalA = await createGoal(gql);
    await sendTransaction(gql, goalA, 500, 'DEPOSIT');
    await sendTransaction(gql, goalA, 120, 'WITHDRAWAL');
    expect(await balanceOf(gql)).toEqual({
      balance: 1320,
      incomesReceived: 2000,
      expensesPaid: 300,
      goalDeposits: 500,
      goalWithdrawals: 120,
    });

    // Meta borrada: lo ahorrado en ella vuelve al balance. Sus abonos siguen
    // contando (-200) y lo que tenia se libera (+200).
    const goalB = await createGoal(gql);
    await sendTransaction(gql, goalB, 200, 'DEPOSIT');
    expect((await balanceOf(gql)).balance).toBe(1120);
    const deletedGoal = await gql(
      `mutation ($uuid: ID!) { deleteGoal(uuid: $uuid) { status } }`,
      { uuid: goalB },
    );
    expect(deletedGoal.body.errors).toBeUndefined();
    expect(await balanceOf(gql)).toMatchObject({
      balance: 1320,
      goalDeposits: 700,
    });

    // Ingreso borrado: sus meses recibidos dejan de contar.
    const bonus = await createIncome(gql, 50, '2025-05');
    await setIncomeStatus(gql, bonus, '2025-05', 'RECEIVED');
    expect((await balanceOf(gql)).balance).toBe(1370);
    const deletedIncome = await gql(
      `mutation ($uuid: ID!) { deleteIncome(uuid: $uuid) { status } }`,
      { uuid: bonus },
    );
    expect(deletedIncome.body.errors).toBeUndefined();
    expect((await balanceOf(gql)).balance).toBe(1320);

    // Un mes recibido que queda fuera de la vigencia al dar de baja el
    // ingreso deja de contar: el plan ya no lo muestra.
    const ended = await gql(
      `mutation ($uuid: ID!) { endIncome(uuid: $uuid, activeToMonth: "2025-01") { activeTo } }`,
      { uuid: salary },
    );
    expect(ended.body.errors).toBeUndefined();
    expect(await balanceOf(gql)).toMatchObject({
      balance: 320,
      incomesReceived: 1000,
    });
  });

  it('crear y borrar un abono deja las analiticas del mes como estaban, tambien al reconstruirlas', async () => {
    const gql = await registerUser();
    const goalUuid = await createGoal(gql);
    const income = await createIncome(gql, 100, '2026-03');
    await setIncomeStatus(gql, income, '2026-03', 'RECEIVED');

    const readTotals = async (): Promise<GoalsAnalyticsView | null> => {
      const res = await gql(
        `query { goalsAnalytics { yearMonth totalDeposits netSavings } }`,
      );
      return res.body.data.goalsAnalytics;
    };
    // Los listeners son fire-and-forget: se sondea hasta ver el valor.
    const waitForDeposits = async (
      expected: number,
    ): Promise<GoalsAnalyticsView | null> => {
      let totals = await readTotals();
      for (let attempt = 0; attempt < 20; attempt += 1) {
        if (totals?.totalDeposits === expected) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
        totals = await readTotals();
      }
      return totals;
    };

    const created = await sendTransaction(gql, goalUuid, 80, 'DEPOSIT');
    expect(created.body.errors).toBeUndefined();
    expect(await waitForDeposits(80)).toMatchObject({
      totalDeposits: 80,
      netSavings: 80,
    });

    const removed = await gql(DELETE_TX, {
      uuid: created.body.data.createGoalTransaction.uuid,
    });
    expect(removed.body.errors).toBeUndefined();
    const totals = await waitForDeposits(0);
    expect(totals).toMatchObject({ totalDeposits: 0, netSavings: 0 });

    // La reconstruccion desde la tabla no debe contar la transaccion borrada.
    const rebuilt = await gql(
      `mutation ($ym: String!) { rebuildGoalsAnalytics(yearMonth: $ym) { status } }`,
      { ym: totals?.yearMonth },
    );
    expect(rebuilt.body.errors).toBeUndefined();
    expect(await readTotals()).toMatchObject({
      totalDeposits: 0,
      netSavings: 0,
    });
  });
});

// Al final a proposito, cada una con su propia app (y su propio contador del
// throttler): saldo inicial, movimientos puntuales y receivedTotal.
describe('Saldo inicial y movimientos puntuales (e2e)', () => {
  let app: INestApplication;

  const FULL_BALANCE = `query {
    availableBalance {
      balance openingBalance incomesReceived expensesPaid oneOffIncomes
      oneOffExpenses goalDeposits goalWithdrawals releasedFromDeletedGoals
    }
  }`;

  const CREATE_ONE_OFF = `mutation ($input: CreateOneOffMovementInput!) {
    createOneOffMovement(input: $input) { uuid type amount date expenseCategory incomeCategory }
  }`;

  const balanceOf = async (gql: E2eGql): Promise<Record<string, number>> => {
    const res = await gql(FULL_BALANCE);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.availableBalance;
  };

  const createOneOff = (
    gql: E2eGql,
    input: Record<string, unknown>,
  ): Promise<request.Response> =>
    gql(CREATE_ONE_OFF, {
      input: { name: 'Puntual', date: '2026-01-15', ...input },
    });

  /** Filas de estado del mes del usuario, sin pasar por la API. */
  const monthStatusRows = async (gql: E2eGql): Promise<number> => {
    const me = await gql(`query { me { email } }`);
    const rows: { count: string }[] = await app.get(DataSource).query(
      `SELECT
         (SELECT COUNT(*) FROM month_income_status s JOIN users u ON u.id = s."userId" WHERE u.email = $1)
       + (SELECT COUNT(*) FROM month_expense_status s JOIN users u ON u.id = s."userId" WHERE u.email = $1) AS count`,
      [me.body.data.me.email],
    );
    return Number(rows[0].count);
  };

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('flujo: saldo inicial 1000, gasto puntual 200, ingreso puntual 50 -> 850; abonar 850 pasa y abonar 1 falla', async () => {
    const gql = await registerGqlUser(app);

    const unset = await gql(`query { openingBalance }`);
    expect(unset.body.data.openingBalance).toBeNull();

    const set = await gql(`mutation { setOpeningBalance(amount: 1000) }`);
    expect(set.body.data.setOpeningBalance).toBe(1000);

    const expense = await createOneOff(gql, {
      type: 'EXPENSE',
      amount: 200,
      expenseCategory: 'HEALTH',
    });
    expect(expense.body.errors).toBeUndefined();
    expect(expense.body.data.createOneOffMovement).toMatchObject({
      type: 'EXPENSE',
      amount: 200,
      date: '2026-01-15',
      expenseCategory: 'HEALTH',
      incomeCategory: null,
    });
    const income = await createOneOff(gql, {
      type: 'INCOME',
      amount: 50,
      incomeCategory: 'GIFTS',
    });
    expect(income.body.errors).toBeUndefined();

    expect(await balanceOf(gql)).toEqual({
      balance: 850,
      openingBalance: 1000,
      incomesReceived: 0,
      expensesPaid: 0,
      oneOffIncomes: 50,
      oneOffExpenses: 200,
      goalDeposits: 0,
      goalWithdrawals: 0,
      releasedFromDeletedGoals: 0,
    });

    // Sin duplicados: un puntual no crea ni toca estados del mes, y el plan
    // del mes sigue vacio.
    expect(await monthStatusRows(gql)).toBe(0);
    const plans = await gql(
      `query { incomeMonthPlan(monthKey: "2026-01") { items { name } }
               expenseMonthPlan(monthKey: "2026-01") { items { name } } }`,
    );
    expect(plans.body.data.incomeMonthPlan.items).toEqual([]);
    expect(plans.body.data.expenseMonthPlan.items).toEqual([]);
    const listed = await gql(
      `query { oneOffMovements(monthKey: "2026-01") { uuid } }`,
    );
    expect(listed.body.data.oneOffMovements).toHaveLength(2);

    const goal = await gql(
      `mutation { createGoal(input: { name: "Meta 850", targetAmount: 5000 }) { uuid } }`,
    );
    const goalUuid = goal.body.data.createGoal.uuid;
    const deposit = await gql(CREATE_GOAL_TX, {
      input: {
        goalUuid,
        amount: 850,
        type: 'DEPOSIT',
        idempotencyKey: randomUUID(),
      },
    });
    expect(deposit.body.errors).toBeUndefined();
    expect((await balanceOf(gql)).balance).toBe(0);

    const blocked = await gql(CREATE_GOAL_TX, {
      input: {
        goalUuid,
        amount: 1,
        type: 'DEPOSIT',
        idempotencyKey: randomUUID(),
      },
    });
    expect(firstError(blocked)?.extensions).toMatchObject({
      code: 'INSUFFICIENT_BALANCE',
      available: 0,
    });

    // El historial de Finanzas registra el saldo inicial con antes y despues.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const history = await gql(
      `query { financeHistory(filter: { actions: [OPENING_BALANCE_SET, ONE_OFF_EXPENSE_CREATED, ONE_OFF_INCOME_CREATED] }) { nodes { action amount metadata } } }`,
    );
    const actions = history.body.data.financeHistory.nodes.map(
      (node: { action: string }) => node.action,
    );
    expect(actions.sort()).toEqual(
      [
        'ONE_OFF_EXPENSE_CREATED',
        'ONE_OFF_INCOME_CREATED',
        'OPENING_BALANCE_SET',
      ].sort(),
    );
  });

  it('un puntual borrado deja de contar; editar el saldo inicial lo reemplaza, no lo suma', async () => {
    const gql = await registerGqlUser(app);
    await gql(`mutation { setOpeningBalance(amount: 300) }`);
    await gql(`mutation { setOpeningBalance(amount: 500) }`);
    const income = await createOneOff(gql, {
      type: 'INCOME',
      amount: 70,
      incomeCategory: 'OTHER',
    });
    expect((await balanceOf(gql)).balance).toBe(570);

    const removed = await gql(
      `mutation ($uuid: ID!) { deleteOneOffMovement(uuid: $uuid) { status } }`,
      { uuid: income.body.data.createOneOffMovement.uuid },
    );
    expect(removed.body.errors).toBeUndefined();
    expect(await balanceOf(gql)).toMatchObject({
      balance: 500,
      openingBalance: 500,
      oneOffIncomes: 0,
    });
  });

  it('rechaza fecha futura, categoria de otro tipo y saldo inicial negativo', async () => {
    const gql = await registerGqlUser(app);

    const future = await createOneOff(gql, {
      type: 'EXPENSE',
      amount: 10,
      expenseCategory: 'FOOD',
      date: '2099-01-01',
    });
    expect(firstError(future)?.extensions?.code).toBe('ONE_OFF_DATE_IN_FUTURE');

    const mismatch = await createOneOff(gql, {
      type: 'EXPENSE',
      amount: 10,
      incomeCategory: 'SALARY',
    });
    expect(firstError(mismatch)?.extensions?.code).toBe('BAD_REQUEST');

    const negative = await gql(`mutation { setOpeningBalance(amount: -1) }`);
    expect(firstError(negative)?.extensions?.code).toBe('BAD_REQUEST');

    expect((await balanceOf(gql)).balance).toBe(0);
  });

  it('crear y borrar un puntual deja las analiticas del mes como estaban, tambien al reconstruirlas', async () => {
    const gql = await registerGqlUser(app);
    const ANALYTICS = `query { financeAnalytics(yearMonth: "2026-02") {
      oneOffIncomes oneOffExpenses netCashFlow
      expensesByCategory { category amount source }
    } }`;

    const created = await createOneOff(gql, {
      type: 'EXPENSE',
      amount: 40,
      expenseCategory: 'FOOD',
      date: '2026-02-10',
    });
    expect(created.body.errors).toBeUndefined();
    const withMovement = await gql(ANALYTICS);
    expect(withMovement.body.data.financeAnalytics).toEqual({
      oneOffIncomes: 0,
      oneOffExpenses: 40,
      netCashFlow: -40,
      expensesByCategory: [{ category: 'FOOD', amount: 40, source: 'ONE_OFF' }],
    });

    await gql(
      `mutation ($uuid: ID!) { deleteOneOffMovement(uuid: $uuid) { status } }`,
      { uuid: created.body.data.createOneOffMovement.uuid },
    );
    const empty = {
      oneOffIncomes: 0,
      oneOffExpenses: 0,
      netCashFlow: 0,
      expensesByCategory: [],
    };
    expect((await gql(ANALYTICS)).body.data.financeAnalytics).toEqual(empty);

    const rebuilt = await gql(
      `mutation { rebuildFinanceAnalytics(yearMonth: "2026-02") { status } }`,
    );
    expect(rebuilt.body.errors).toBeUndefined();
    expect((await gql(ANALYTICS)).body.data.financeAnalytics).toEqual(empty);
  });

  it('Income.receivedTotal suma todos los meses RECEIVED del ingreso y nada mas', async () => {
    const gql = await registerGqlUser(app);
    const createIncome = async (name: string): Promise<string> => {
      const res = await gql(
        `mutation ($input: CreateIncomeInput!) { createIncome(input: $input) { uuid } }`,
        {
          input: {
            name,
            amount: 1000,
            category: 'SALARY',
            activeFromMonth: '2025-01',
          },
        },
      );
      return res.body.data.createIncome.uuid;
    };
    const setStatus = (uuid: string, monthKey: string, status: string) =>
      gql(
        `mutation ($uuid: ID!, $monthKey: String!, $status: IncomeMonthStatus!) {
           setIncomeMonthStatus(incomeUuid: $uuid, monthKey: $monthKey, status: $status) { status }
         }`,
        { uuid, monthKey, status },
      );

    const salary = await createIncome('Salario');
    const other = await createIncome('Otro');
    await setStatus(salary, '2025-01', 'RECEIVED');
    await setStatus(salary, '2025-02', 'RECEIVED');
    await setStatus(salary, '2025-03', 'SKIPPED');
    await setStatus(salary, '2025-04', 'RECEIVED');
    await setStatus(salary, '2025-04', 'PENDING');
    await setStatus(other, '2025-01', 'RECEIVED');

    const res = await gql(
      `query { incomes(includeEnded: true) { uuid receivedTotal } }`,
    );
    expect(res.body.errors).toBeUndefined();
    const byUuid = new Map<string, number>(
      res.body.data.incomes.map(
        (row: { uuid: string; receivedTotal: number }) => [
          row.uuid,
          row.receivedTotal,
        ],
      ),
    );
    expect(byUuid.get(salary)).toBe(2000);
    expect(byUuid.get(other)).toBe(1000);
    expect((await balanceOf(gql)).incomesReceived).toBe(3000);
  });
});

describe('Ahorro previo y metas borradas (e2e)', () => {
  let app: INestApplication;

  const BALANCE = `query { availableBalance { balance goalDeposits goalWithdrawals releasedFromDeletedGoals } }`;
  const ADD_PRIOR = `mutation ($input: AddPriorSavingsInput!) {
    addPriorSavings(input: $input) { uuid type amount goalUuid }
  }`;

  const balanceOf = async (gql: E2eGql): Promise<number> => {
    const res = await gql(BALANCE);
    expect(res.body.errors).toBeUndefined();
    return res.body.data.availableBalance.balance;
  };

  const goalAmountOf = async (gql: E2eGql, uuid: string): Promise<number> => {
    const res = await gql(
      `query ($uuid: ID!) { goal(uuid: $uuid) { currentAmount } }`,
      { uuid },
    );
    return res.body.data.goal.currentAmount;
  };

  const priorSavingsRows = async (goalUuid: string): Promise<number> => {
    const rows: { count: string }[] = await app.get(DataSource).query(
      `SELECT COUNT(*) AS count FROM transactions t
         JOIN goals g ON g.id = t."goalId"
        WHERE g.uuid = $1 AND t.type = 'prior_savings' AND t."deletedAt" IS NULL`,
      [goalUuid],
    );
    return Number(rows[0].count);
  };

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('meta con ahorro previo 5000: balance intacto, retirar 2000 suma 2000, borrarla suma 5000 respecto al inicio', async () => {
    const gql = await registerGqlUser(app);
    const start = await balanceOf(gql);

    const created = await gql(
      `mutation { createGoal(input: { name: "Carro", targetAmount: 20000, priorSavings: 5000 }) { uuid currentAmount status } }`,
    );
    expect(created.body.errors).toBeUndefined();
    const goalUuid = created.body.data.createGoal.uuid;
    expect(created.body.data.createGoal).toMatchObject({
      currentAmount: 5000,
      status: 'IN_PROGRESS',
    });
    expect(await balanceOf(gql)).toBe(start);
    expect(await priorSavingsRows(goalUuid)).toBe(1);

    const withdrawal = await gql(CREATE_GOAL_TX, {
      input: {
        goalUuid,
        amount: 2000,
        type: 'WITHDRAWAL',
        idempotencyKey: randomUUID(),
      },
    });
    expect(withdrawal.body.errors).toBeUndefined();
    expect(await balanceOf(gql)).toBe(start + 2000);
    expect(await goalAmountOf(gql, goalUuid)).toBe(3000);

    const removed = await gql(
      `mutation ($uuid: ID!) { deleteGoal(uuid: $uuid) { status } }`,
      { uuid: goalUuid },
    );
    expect(removed.body.errors).toBeUndefined();
    const after = await gql(BALANCE);
    expect(after.body.data.availableBalance).toEqual({
      balance: start + 5000,
      goalDeposits: 0,
      goalWithdrawals: 2000,
      releasedFromDeletedGoals: 3000,
    });

    // El ahorro previo no es un abono del mes, y el historial lo distingue.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const analytics = await gql(`query { goalsAnalytics { totalDeposits } }`);
    expect(analytics.body.data.goalsAnalytics.totalDeposits).toBe(0);
    const history = await gql(
      `query { goalsHistory(filter: { actions: [PRIOR_SAVINGS] }) { nodes { action amount } } }`,
    );
    expect(history.body.data.goalsHistory.nodes).toEqual([
      { action: 'PRIOR_SAVINGS', amount: 5000 },
    ]);
  });

  it('concurrencia: dos addPriorSavings en paralelo con llaves distintas -> exactamente uno', async () => {
    const gql = await registerGqlUser(app);
    const created = await gql(
      `mutation { createGoal(input: { name: "Viaje", targetAmount: 1000 }) { uuid } }`,
    );
    const goalUuid = created.body.data.createGoal.uuid;

    const responses = await Promise.all(
      [300, 400].map((amount) =>
        gql(ADD_PRIOR, {
          input: { goalUuid, amount, idempotencyKey: randomUUID() },
        }),
      ),
    );

    const succeeded = responses.filter((res) => !res.body.errors);
    const failed = responses.filter((res) => res.body.errors);
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect(firstError(failed[0])?.extensions?.code).toBe(
      'PRIOR_SAVINGS_ALREADY_SET',
    );
    expect(await priorSavingsRows(goalUuid)).toBe(1);
    expect(await goalAmountOf(gql, goalUuid)).toBe(
      succeeded[0].body.data.addPriorSavings.amount,
    );
    expect(await balanceOf(gql)).toBe(0);
  });

  it('reintento: el mismo addPriorSavings con la misma llave en paralelo crea uno; tras borrarlo se puede volver a agregar', async () => {
    const gql = await registerGqlUser(app);
    const created = await gql(
      `mutation { createGoal(input: { name: "Casa", targetAmount: 1000 }) { uuid } }`,
    );
    const goalUuid = created.body.data.createGoal.uuid;
    const input = { goalUuid, amount: 250, idempotencyKey: randomUUID() };

    const responses = await Promise.all([
      gql(ADD_PRIOR, { input }),
      gql(ADD_PRIOR, { input }),
    ]);
    for (const res of responses) {
      expect(res.body.errors).toBeUndefined();
    }
    const [first, second] = responses.map(
      (res) => res.body.data.addPriorSavings.uuid,
    );
    expect(second).toBe(first);
    expect(await goalAmountOf(gql, goalUuid)).toBe(250);

    const removed = await gql(
      `mutation ($uuid: ID!) { deleteGoalTransaction(uuid: $uuid) { status } }`,
      { uuid: first },
    );
    expect(removed.body.errors).toBeUndefined();
    const again = await gql(ADD_PRIOR, {
      input: { goalUuid, amount: 100, idempotencyKey: randomUUID() },
    });
    expect(again.body.errors).toBeUndefined();
    expect(await goalAmountOf(gql, goalUuid)).toBe(100);
    expect(await priorSavingsRows(goalUuid)).toBe(1);
    expect(await balanceOf(gql)).toBe(0);
  });

  it('los movimientos de una meta borrada quedan congelados y el abono no acepta PRIOR_SAVINGS', async () => {
    const gql = await registerGqlUser(app);
    await gql(`mutation { setOpeningBalance(amount: 500) }`);
    const created = await gql(
      `mutation { createGoal(input: { name: "Temporal", targetAmount: 1000 }) { uuid } }`,
    );
    const goalUuid = created.body.data.createGoal.uuid;

    const asDeposit = await gql(CREATE_GOAL_TX, {
      input: {
        goalUuid,
        amount: 10,
        type: 'PRIOR_SAVINGS',
        idempotencyKey: randomUUID(),
      },
    });
    expect(firstError(asDeposit)?.extensions?.code).toBe('BAD_REQUEST');

    const deposit = await gql(CREATE_GOAL_TX, {
      input: {
        goalUuid,
        amount: 300,
        type: 'DEPOSIT',
        idempotencyKey: randomUUID(),
      },
    });
    expect(await balanceOf(gql)).toBe(200);
    await gql(`mutation ($uuid: ID!) { deleteGoal(uuid: $uuid) { status } }`, {
      uuid: goalUuid,
    });
    expect(await balanceOf(gql)).toBe(500);

    const frozen = await gql(
      `mutation ($uuid: ID!) { deleteGoalTransaction(uuid: $uuid) { status } }`,
      { uuid: deposit.body.data.createGoalTransaction.uuid },
    );
    expect(firstError(frozen)?.extensions?.code).toBe('NOT_FOUND');
    expect(await balanceOf(gql)).toBe(500);
  });
});

// Al final a proposito: levanta su propia app (con el verificador de Google
// sustituido) despues de que las suites de arriba cerraron las suyas.
describe('Privacidad: aceptacion legal y borrado de cuenta (e2e)', () => {
  let app: INestApplication;
  let ds: DataSource;
  const socialEmail = `social-legal-${randomUUID()}@test.com`;

  const fakeGoogleVerifier: SocialTokenVerifier = {
    provider: AuthProvider.GOOGLE,
    isEnabled: () => true,
    verify: async () => ({ email: socialEmail, firstName: 'Social' }),
  };

  /** Todas las tablas con datos de un usuario, con su columna de usuario. */
  const USER_TABLES: ReadonlyArray<[table: string, column: string]> = [
    ['goals', 'userId'],
    ['transactions', 'userId'],
    ['history_goals', 'userId'],
    ['analytics_goals', 'userId'],
    ['fixed_expenses', 'userId'],
    ['incomes', 'userId'],
    ['month_expense_status', 'userId'],
    ['month_income_status', 'userId'],
    ['one_off_movements', 'userId'],
    ['finance_opening_balance', 'userId'],
    ['history_finance', 'userId'],
    ['analytics_finance', 'userId'],
    ['user_achievements', 'userId'],
    ['push_tokens', 'userId'],
    ['reminders', 'userId'],
    ['reminder_deliveries', 'userId'],
    ['refresh_tokens', 'userId'],
    ['legal_consents', 'userId'],
    ['users_config', 'userId'],
    ['users', 'id'],
  ];
  const TABLES_WITH_SOFT_DELETE = [
    'goals',
    'transactions',
    'one_off_movements',
  ];

  const userIdOf = async (uuid: string): Promise<number> => {
    const rows: { id: number }[] = await ds.query(
      `SELECT id FROM users WHERE uuid = $1`,
      [uuid],
    );
    return rows[0].id;
  };

  /** Filas por tabla del usuario, leidas directo de la BD (incluidas las borradas logicamente). */
  const countRowsByTable = async (
    userId: number,
  ): Promise<Record<string, number>> => {
    const entries = await Promise.all(
      USER_TABLES.map(async ([table, column]) => {
        const rows: { count: string }[] = await ds.query(
          `SELECT COUNT(*) AS count FROM "${table}" WHERE "${column}" = $1`,
          [userId],
        );
        return [table, Number(rows[0].count)] as const;
      }),
    );
    return Object.fromEntries(entries);
  };

  const countSoftDeleted = async (
    table: string,
    userId: number,
  ): Promise<number> => {
    const rows: { count: string }[] = await ds.query(
      `SELECT COUNT(*) AS count FROM "${table}" WHERE "userId" = $1 AND "deletedAt" IS NOT NULL`,
      [userId],
    );
    return Number(rows[0].count);
  };

  const legalRowsOf = async (
    userId: number,
  ): Promise<
    Array<{
      document: string;
      version: string;
      source: string;
      platform: string | null;
    }>
  > =>
    ds.query(
      `SELECT document, version, source, platform FROM legal_consents WHERE "userId" = $1 ORDER BY document`,
      [userId],
    );

  const expectNoErrors = (res: request.Response): void => {
    expect(res.body.errors).toBeUndefined();
  };

  const SOCIAL_LOGIN = `mutation ($input: SocialLoginInput!) {
    socialLogin(input: $input) { accessToken user { uuid } }
  }`;

  const DELETE_ACCOUNT = `mutation ($input: DeleteMyAccountInput!) {
    deleteMyAccount(input: $input) { status }
  }`;

  /**
   * Datos en TODAS las tablas del usuario, incluidas filas borradas
   * logicamente (meta, movimiento y puntual). Espera a que los listeners
   * (historial y analiticas) terminen de escribir.
   */
  const seedEveryTable = async (user: E2eUser): Promise<void> => {
    const { gql } = user;
    expectNoErrors(await gql(`mutation { setOpeningBalance(amount: 1000) }`));

    const goal = await gql(
      `mutation { createGoal(input: { name: "Viaje", targetAmount: 5000, priorSavings: 100 }) { uuid } }`,
    );
    expectNoErrors(goal);
    const goalUuid = goal.body.data.createGoal.uuid as string;
    for (const [type, amount] of [
      ['DEPOSIT', 200],
      ['WITHDRAWAL', 50],
    ] as const) {
      expectNoErrors(
        await gql(CREATE_GOAL_TX, {
          input: { goalUuid, amount, type, idempotencyKey: randomUUID() },
        }),
      );
    }
    const removedTx = await gql(CREATE_GOAL_TX, {
      input: {
        goalUuid,
        amount: 10,
        type: 'DEPOSIT',
        idempotencyKey: randomUUID(),
      },
    });
    expectNoErrors(removedTx);
    expectNoErrors(
      await gql(
        `mutation ($uuid: ID!) { deleteGoalTransaction(uuid: $uuid) { status } }`,
        { uuid: removedTx.body.data.createGoalTransaction.uuid },
      ),
    );
    const removedGoal = await gql(
      `mutation { createGoal(input: { name: "Borrada", targetAmount: 100 }) { uuid } }`,
    );
    expectNoErrors(
      await gql(
        `mutation ($uuid: ID!) { deleteGoal(uuid: $uuid) { status } }`,
        { uuid: removedGoal.body.data.createGoal.uuid },
      ),
    );

    const income = await gql(
      `mutation { createIncome(input: { name: "Salario", amount: 300, category: SALARY, activeFromMonth: "2026-01" }) { uuid } }`,
    );
    expectNoErrors(income);
    expectNoErrors(
      await gql(
        `mutation ($uuid: ID!) { setIncomeMonthStatus(incomeUuid: $uuid, monthKey: "2026-01", status: RECEIVED) { status } }`,
        { uuid: income.body.data.createIncome.uuid },
      ),
    );
    const expense = await gql(
      `mutation { createFixedExpense(input: { name: "Renta", amount: 100, category: HOUSING, activeFromMonth: "2026-01", notes: "nota privada" }) { uuid } }`,
    );
    expectNoErrors(expense);
    expectNoErrors(
      await gql(
        `mutation ($uuid: ID!) { setExpenseMonthStatus(expenseUuid: $uuid, monthKey: "2026-01", status: PAID) { status } }`,
        { uuid: expense.body.data.createFixedExpense.uuid },
      ),
    );

    const oneOff = `mutation ($input: CreateOneOffMovementInput!) { createOneOffMovement(input: $input) { uuid } }`;
    expectNoErrors(
      await gql(oneOff, {
        input: {
          type: 'EXPENSE',
          name: 'Farmacia',
          amount: 20,
          date: '2026-01-15',
          expenseCategory: 'HEALTH',
        },
      }),
    );
    const removedOneOff = await gql(oneOff, {
      input: {
        type: 'INCOME',
        name: 'Regalo',
        amount: 5,
        date: '2026-01-16',
        incomeCategory: 'GIFTS',
      },
    });
    expectNoErrors(removedOneOff);
    expectNoErrors(
      await gql(
        `mutation ($uuid: ID!) { deleteOneOffMovement(uuid: $uuid) { status } }`,
        { uuid: removedOneOff.body.data.createOneOffMovement.uuid },
      ),
    );

    expectNoErrors(
      await gql(`mutation { unlockAchievement(code: "first_goal") { uuid } }`),
    );
    expectNoErrors(
      await gql(
        `mutation ($input: RegisterPushTokenInput!) { registerPushToken(input: $input) { status } }`,
        {
          input: {
            token: `ExponentPushToken[${randomUUID()}]`,
            platform: 'ANDROID',
          },
        },
      ),
    );

    expectNoErrors(
      await gql(
        `mutation ($input: CreateReminderInput!) { createReminder(input: $input) { uuid } }`,
        {
          input: {
            title: 'Pagar internet',
            repeat: 'MONTHLY',
            anchorDate: '2099-01-15',
            leadDays: 1,
          },
        },
      ),
    );
    await ds.query(
      `INSERT INTO reminder_deliveries ("userId", "reminderId", "occurrenceDate", kind)
       SELECT "userId", id, '2099-01-15', 'advance' FROM reminders WHERE "userId" = $1
       ON CONFLICT DO NOTHING`,
      [await userIdOf(user.uuid)],
    );

    // Los listeners escriben historial y analiticas fuera de la peticion: se
    // espera a que todas las tablas tengan filas y a que los conteos se queden
    // quietos, para que ninguna escritura tardia caiga despues del borrado.
    const userId = await userIdOf(user.uuid);
    let previous = '';
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const counts = await countRowsByTable(userId);
      const snapshot = JSON.stringify(counts);
      if (Object.values(counts).every((n) => n > 0) && snapshot === previous) {
        return;
      }
      previous = snapshot;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    throw new Error(`no se lleno cada tabla: ${previous}`);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleTokenVerifier)
      .useValue(fakeGoogleVerifier)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  const anonymous = (query: string, variables?: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/graphql').send({ query, variables });

  it('register deja la evidencia de TERMS y PRIVACY y legalStatus no pide reconsentir', async () => {
    const versions = await anonymous(
      `query { legalVersions { termsVersion privacyVersion } }`,
    );
    expectNoErrors(versions);
    const current = legalConsentFields(app);
    expect(versions.body.data.legalVersions).toEqual({
      termsVersion: current.acceptedTermsVersion,
      privacyVersion: current.acceptedPrivacyVersion,
    });

    const user = await registerE2eUser(app);
    const userId = await userIdOf(user.uuid);
    expect(await legalRowsOf(userId)).toEqual([
      {
        document: 'PRIVACY',
        version: current.acceptedPrivacyVersion,
        source: 'REGISTER',
        platform: 'android',
      },
      {
        document: 'TERMS',
        version: current.acceptedTermsVersion,
        source: 'REGISTER',
        platform: 'android',
      },
    ]);

    const status = await user.gql(
      `query { legalStatus { termsVersion privacyVersion acceptedTermsVersion acceptedPrivacyVersion needsReconsent } }`,
    );
    expectNoErrors(status);
    expect(status.body.data.legalStatus).toEqual({
      termsVersion: current.acceptedTermsVersion,
      privacyVersion: current.acceptedPrivacyVersion,
      acceptedTermsVersion: current.acceptedTermsVersion,
      acceptedPrivacyVersion: current.acceptedPrivacyVersion,
      needsReconsent: false,
    });

    // Ya acepto lo vigente: acceptLegal no escribe otra fila.
    const accepted = await user.gql(
      `mutation ($input: AcceptLegalInput!) { acceptLegal(input: $input) { needsReconsent } }`,
      {
        input: {
          termsVersion: current.acceptedTermsVersion,
          privacyVersion: current.acceptedPrivacyVersion,
          platform: 'IOS',
        },
      },
    );
    expectNoErrors(accepted);
    expect(accepted.body.data.acceptLegal.needsReconsent).toBe(false);
    expect(await legalRowsOf(userId)).toHaveLength(2);
  });

  it('register con una version vieja falla con LEGAL_VERSION_MISMATCH y no crea la cuenta', async () => {
    const email = `legal-old-${randomUUID()}@test.com`;
    const res = await anonymous(
      `mutation ($input: RegisterInput!) { register(input: $input) { accessToken } }`,
      {
        input: {
          email,
          password: 'password123',
          firstName: 'Vieja',
          ...legalConsentFields(app),
          acceptedTermsVersion: '2020-01-01',
        },
      },
    );
    expect(firstError(res)?.extensions?.code).toBe('LEGAL_VERSION_MISMATCH');
    const rows: unknown[] = await ds.query(
      `SELECT id FROM users WHERE email = $1`,
      [email],
    );
    expect(rows).toHaveLength(0);
  });

  it('alta social sin aceptacion legal: LEGAL_CONSENT_REQUIRED y no crea nada; con ella crea la cuenta con SOCIAL_SIGNUP', async () => {
    const rejected = await anonymous(SOCIAL_LOGIN, {
      input: { provider: 'GOOGLE', token: 'fake-google-id-token' },
    });
    expect(firstError(rejected)?.extensions?.code).toBe(
      'LEGAL_CONSENT_REQUIRED',
    );
    const before: unknown[] = await ds.query(
      `SELECT id FROM users WHERE email = $1`,
      [socialEmail],
    );
    expect(before).toHaveLength(0);

    const created = await anonymous(SOCIAL_LOGIN, {
      input: {
        provider: 'GOOGLE',
        token: 'fake-google-id-token',
        ...legalConsentFields(app),
        platform: 'IOS',
      },
    });
    expectNoErrors(created);
    const userId = await userIdOf(created.body.data.socialLogin.user.uuid);
    expect(
      (await legalRowsOf(userId)).map(({ source, platform }) => ({
        source,
        platform,
      })),
    ).toEqual([
      { source: 'SOCIAL_SIGNUP', platform: 'ios' },
      { source: 'SOCIAL_SIGNUP', platform: 'ios' },
    ]);

    // Ya existe: entra sin mandar nada legal, y no se escribe evidencia nueva.
    const again = await anonymous(SOCIAL_LOGIN, {
      input: { provider: 'GOOGLE', token: 'fake-google-id-token' },
    });
    expectNoErrors(again);
    expect(again.body.data.socialLogin.user.uuid).toBe(
      created.body.data.socialLogin.user.uuid,
    );
    expect(await legalRowsOf(userId)).toHaveLength(2);
  });

  it('deleteMyAccount con confirmacion o contrasena incorrecta no borra nada', async () => {
    const user = await registerE2eUser(app);
    const userId = await userIdOf(user.uuid);

    const badConfirmation = await user.gql(DELETE_ACCOUNT, {
      input: { password: 'password123', confirmation: 'BORRAR' },
    });
    expect(firstError(badConfirmation)?.extensions?.code).toBe(
      'DELETE_CONFIRMATION_INVALID',
    );

    const badPassword = await user.gql(DELETE_ACCOUNT, {
      input: { password: 'otra-cosa', confirmation: 'ELIMINAR' },
    });
    expect(firstError(badPassword)?.extensions?.code).toBe('BAD_REQUEST');

    const noPassword = await user.gql(DELETE_ACCOUNT, {
      input: { confirmation: 'ELIMINAR' },
    });
    expect(firstError(noPassword)?.extensions?.code).toBe('BAD_REQUEST');

    expect((await countRowsByTable(userId)).users).toBe(1);
  });

  let deletedUser: E2eUser;

  it('deleteMyAccount borra TODAS las filas del usuario en todas las tablas (tambien las borradas logicamente) y no toca las de otro', async () => {
    deletedUser = await registerE2eUser(app);
    const otherUser = await registerE2eUser(app);
    await seedEveryTable(deletedUser);
    await seedEveryTable(otherUser);

    const deletedId = await userIdOf(deletedUser.uuid);
    const otherId = await userIdOf(otherUser.uuid);
    for (const table of TABLES_WITH_SOFT_DELETE) {
      expect(await countSoftDeleted(table, deletedId)).toBeGreaterThan(0);
    }
    const before = await countRowsByTable(deletedId);
    expect(Object.entries(before).filter(([, n]) => n === 0)).toEqual([]);
    const otherBefore = await countRowsByTable(otherId);

    const res = await deletedUser.gql(DELETE_ACCOUNT, {
      input: { password: 'password123', confirmation: '  eliminar ' },
    });
    expectNoErrors(res);
    expect(res.body.data.deleteMyAccount.status).toBe('ok');

    const after = await countRowsByTable(deletedId);
    expect(after).toEqual(
      Object.fromEntries(USER_TABLES.map(([table]) => [table, 0])),
    );
    expect(await countRowsByTable(otherId)).toEqual(otherBefore);
  }, 60000);

  it('tras el borrado el access token y el refresh token del usuario ya no sirven', async () => {
    const me = await deletedUser.gql(`query { me { uuid } }`);
    expect(firstError(me)?.extensions?.code).toBe('UNAUTHENTICATED');

    const refreshed = await anonymous(
      `mutation ($token: String!) { refreshToken(refreshToken: $token) { accessToken } }`,
      { token: deletedUser.refreshToken },
    );
    expect(firstError(refreshed)?.extensions?.code).toBe('UNAUTHENTICATED');

    const login = await anonymous(
      `mutation ($input: LoginInput!) { login(input: $input) { accessToken } }`,
      { input: { email: deletedUser.email, password: 'password123' } },
    );
    expect(firstError(login)?.extensions?.code).toBe('UNAUTHENTICATED');
  });
});

describe('Recordatorios (e2e)', () => {
  const TIMEZONE = 'America/Managua';
  // Managua es UTC-6 todo el anio: 15:00Z es las 09:00 locales.
  const clockAt = (day: string): Date => new Date(`${day}T15:00:00Z`);
  const CREATE_REMINDER = `mutation ($input: CreateReminderInput!) {
    createReminder(input: $input) { uuid nextOccurrence }
  }`;
  const CREATE_EXPENSE = `mutation ($input: CreateFixedExpenseInput!) {
    createFixedExpense(input: $input) { uuid }
  }`;
  const SET_LINKED = `mutation ($uuid: ID!, $setting: ReminderSettingInput) {
    setLinkedReminder(source: EXPENSE, sourceUuid: $uuid, setting: $setting) { uuid kind }
  }`;
  const SET_STATUS = `mutation ($uuid: ID!, $status: ExpenseMonthStatus!) {
    setExpenseMonthStatus(expenseUuid: $uuid, monthKey: "2026-10", status: $status) { status }
  }`;
  const DELETE_REMINDER = `mutation ($uuid: ID!) { deleteReminder(uuid: $uuid) { status } }`;
  const LIST_REMINDERS = `query { reminders { uuid kind } }`;
  const STANDALONE_INPUT = {
    title: 'Pagar internet',
    repeat: 'MONTHLY',
    anchorDate: '2026-10-15',
    leadDays: 1,
    notifyTime: '09:00',
  };

  let app: INestApplication;
  let ds: DataSource;
  let scheduler: RemindersScheduler;
  let now: Date;
  let outcome: 'sent' | 'no_tokens' | 'failed';
  const sendWithOutcome = jest.fn();

  const userIdOf = async (uuid: string): Promise<number> => {
    const rows: { id: number }[] = await ds.query(
      `SELECT id FROM users WHERE uuid = $1`,
      [uuid],
    );
    return rows[0].id;
  };

  const newUser = (): Promise<E2eUser> => registerE2eUser(app, TIMEZONE, 'NIO');

  const deliveryKinds = async (userId: number): Promise<string[]> => {
    const rows: { kind: string }[] = await ds.query(
      `SELECT kind FROM reminder_deliveries WHERE "userId" = $1 ORDER BY kind`,
      [userId],
    );
    return rows.map((row) => row.kind);
  };

  const sendsTo = (userId: number): number =>
    sendWithOutcome.mock.calls.filter(([id]) => id === userId).length;

  const createExpense = async (user: E2eUser): Promise<string> => {
    const res = await user.gql(CREATE_EXPENSE, {
      input: {
        name: 'Renta',
        amount: 100,
        category: 'HOUSING',
        dueDay: 20,
        activeFromMonth: '2026-10',
      },
    });
    expect(res.body.errors).toBeUndefined();
    return res.body.data.createFixedExpense.uuid as string;
  };

  beforeAll(async () => {
    now = clockAt('2026-10-01');
    app = await createRemindersE2eApp(() => now, sendWithOutcome);
    ds = app.get(DataSource);
    scheduler = app.get(RemindersScheduler);
  }, 60000);

  beforeEach(() => {
    now = clockAt('2026-10-01');
    outcome = 'sent';
    sendWithOutcome.mockReset();
    sendWithOutcome.mockImplementation(async () => outcome);
  });

  afterAll(async () => {
    await app.close();
  });

  it('independiente: avisa un dia antes a las 09:00 locales, una sola vez aunque corran dos ticks, y marcar hecho avanza a la siguiente', async () => {
    const user = await newUser();
    const userId = await userIdOf(user.uuid);
    const created = await user.gql(CREATE_REMINDER, {
      input: STANDALONE_INPUT,
    });
    expect(created.body.errors).toBeUndefined();

    now = clockAt('2026-10-14');
    await scheduler.runTick(now);
    await scheduler.runTick(now);

    expect(sendsTo(userId)).toBe(1);
    expect(await deliveryKinds(userId)).toEqual(['advance']);

    const reminders = await user.gql(LIST_REMINDERS);
    const done = await user.gql(
      `mutation ($uuid: ID!) {
        markReminderDone(uuid: $uuid, occurrenceDate: "2026-10-15") { nextOccurrence }
      }`,
      { uuid: reminders.body.data.reminders[0].uuid },
    );
    expect(done.body.errors).toBeUndefined();
    expect(done.body.data.markReminderDone.nextOccurrence).toBe('2026-11-15');
  });

  it('si el usuario no tiene dispositivos no se da por entregado y se reenvia en el siguiente tick', async () => {
    const user = await newUser();
    const userId = await userIdOf(user.uuid);
    await user.gql(CREATE_REMINDER, { input: STANDALONE_INPUT });

    now = clockAt('2026-10-14');
    outcome = 'no_tokens';
    await scheduler.runTick(now);
    expect(sendsTo(userId)).toBe(1);
    expect(await deliveryKinds(userId)).toEqual([]);

    outcome = 'sent';
    await scheduler.runTick(now);
    expect(sendsTo(userId)).toBe(2);
    expect(await deliveryKinds(userId)).toEqual(['advance']);
  });

  it('ligado: pagado no avisa; al volver a pendiente avisa, y el dia 20 sale vence hoy', async () => {
    const user = await newUser();
    const userId = await userIdOf(user.uuid);
    const expenseUuid = await createExpense(user);
    const linked = await user.gql(SET_LINKED, {
      uuid: expenseUuid,
      setting: { leadDays: 2 },
    });
    expect(linked.body.errors).toBeUndefined();
    const paid = await user.gql(SET_STATUS, {
      uuid: expenseUuid,
      status: 'PAID',
    });
    expect(paid.body.errors).toBeUndefined();

    now = clockAt('2026-10-18');
    await scheduler.runTick(now);
    expect(sendsTo(userId)).toBe(0);

    const pending = await user.gql(SET_STATUS, {
      uuid: expenseUuid,
      status: 'PENDING',
    });
    expect(pending.body.errors).toBeUndefined();
    await scheduler.runTick(now);
    expect(sendsTo(userId)).toBe(1);
    expect(await deliveryKinds(userId)).toEqual(['advance']);

    // Vence hoy: pasadas las 09:00 del dia 20 sale solo el aviso due_day.
    now = clockAt('2026-10-20');
    await scheduler.runTick(now);
    expect(sendsTo(userId)).toBe(2);
    expect(await deliveryKinds(userId)).toEqual(['advance', 'due_day']);
  });

  it('concurrencia: dos ticks en paralelo dejan una entrega y un envio', async () => {
    const user = await newUser();
    const userId = await userIdOf(user.uuid);
    await user.gql(CREATE_REMINDER, { input: STANDALONE_INPUT });

    now = clockAt('2026-10-14');
    await Promise.all([scheduler.runTick(now), scheduler.runTick(now)]);

    expect(await deliveryKinds(userId)).toEqual(['advance']);
    expect(sendsTo(userId)).toBe(1);
  });

  it('errores: fecha pasada, sin dia de vencimiento, ligado no se borra y ajeno no existe', async () => {
    const user = await newUser();
    const other = await newUser();

    const past = await user.gql(CREATE_REMINDER, {
      input: { ...STANDALONE_INPUT, repeat: 'ONCE', anchorDate: '2026-09-01' },
    });
    expect(firstError(past)?.extensions?.code).toBe('REMINDER_DATE_IN_PAST');

    const noDueDay = await user.gql(CREATE_EXPENSE, {
      input: {
        name: 'Sin dia',
        amount: 10,
        category: 'HOUSING',
        activeFromMonth: '2026-10',
      },
    });
    const noDueDayUuid = noDueDay.body.data.createFixedExpense.uuid as string;
    const needsDueDay = await user.gql(SET_LINKED, {
      uuid: noDueDayUuid,
      setting: { leadDays: 1 },
    });
    expect(firstError(needsDueDay)?.extensions?.code).toBe(
      'REMINDER_NEEDS_DUE_DAY',
    );

    const expenseUuid = await createExpense(user);
    const linked = await user.gql(SET_LINKED, {
      uuid: expenseUuid,
      setting: { leadDays: 1 },
    });
    const linkedUuid = linked.body.data.setLinkedReminder.uuid as string;
    const deleteLinked = await user.gql(DELETE_REMINDER, { uuid: linkedUuid });
    expect(firstError(deleteLinked)?.extensions?.code).toBe(
      'REMINDER_LINKED_FIELD',
    );
    const doneLinked = await user.gql(
      `mutation ($uuid: ID!) { markReminderDone(uuid: $uuid, occurrenceDate: "2026-10-20") { uuid } }`,
      { uuid: linkedUuid },
    );
    expect(firstError(doneLinked)?.extensions?.code).toBe(
      'REMINDER_LINKED_FIELD',
    );

    const standalone = await user.gql(CREATE_REMINDER, {
      input: STANDALONE_INPUT,
    });
    const foreign = await other.gql(DELETE_REMINDER, {
      uuid: standalone.body.data.createReminder.uuid,
    });
    expect(firstError(foreign)?.extensions?.code).toBe('REMINDER_NOT_FOUND');
  });

  it('al borrar el gasto su recordatorio ligado deja de aparecer', async () => {
    const user = await newUser();
    const expenseUuid = await createExpense(user);
    await user.gql(SET_LINKED, { uuid: expenseUuid, setting: { leadDays: 1 } });
    expect((await user.gql(LIST_REMINDERS)).body.data.reminders).toHaveLength(
      1,
    );

    const deleted = await user.gql(
      `mutation ($uuid: ID!) { deleteFixedExpense(uuid: $uuid) { status } }`,
      { uuid: expenseUuid },
    );
    expect(deleted.body.errors).toBeUndefined();

    let remaining = 1;
    for (let attempt = 0; attempt < 20 && remaining > 0; attempt += 1) {
      remaining = (await user.gql(LIST_REMINDERS)).body.data.reminders.length;
      if (remaining > 0) {
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }
    expect(remaining).toBe(0);
  });

  it('borrar la cuenta elimina recordatorios y entregas del usuario y no toca los de otro', async () => {
    const doomed = await newUser();
    const survivor = await newUser();
    const doomedId = await userIdOf(doomed.uuid);
    const survivorId = await userIdOf(survivor.uuid);
    for (const user of [doomed, survivor]) {
      await user.gql(CREATE_REMINDER, { input: STANDALONE_INPUT });
    }
    now = clockAt('2026-10-14');
    await scheduler.runTick(now);
    expect(await deliveryKinds(doomedId)).toEqual(['advance']);
    expect(await deliveryKinds(survivorId)).toEqual(['advance']);

    const res = await doomed.gql(
      `mutation ($input: DeleteMyAccountInput!) { deleteMyAccount(input: $input) { status } }`,
      { input: { password: 'password123', confirmation: 'eliminar' } },
    );
    expect(res.body.errors).toBeUndefined();

    const count = async (table: string, userId: number): Promise<number> => {
      const rows: { count: string }[] = await ds.query(
        `SELECT COUNT(*) AS count FROM "${table}" WHERE "userId" = $1`,
        [userId],
      );
      return Number(rows[0].count);
    };
    expect(await count('reminders', doomedId)).toBe(0);
    expect(await count('reminder_deliveries', doomedId)).toBe(0);
    expect(await count('reminders', survivorId)).toBe(1);
    expect(await count('reminder_deliveries', survivorId)).toBe(1);
  });
});

describe('Creaciones idempotentes (e2e)', () => {
  let app: INestApplication;

  const CREATE_GOAL = `mutation ($input: CreateGoalInput!) {
    createGoal(input: $input) { uuid name currentAmount }
  }`;
  const CREATE_EXPENSE = `mutation ($input: CreateFixedExpenseInput!) {
    createFixedExpense(input: $input) { uuid name amount }
  }`;

  /** Filas del usuario en la tabla, contando tambien las borradas. */
  const countRows = async (table: string, email: string): Promise<number> => {
    const rows: { count: string }[] = await app.get(DataSource).query(
      `SELECT COUNT(*) AS count FROM "${table}" t
         JOIN users u ON u.id = t."userId"
        WHERE u.email = $1`,
      [email],
    );
    return Number(rows[0].count);
  };

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('createGoal con ahorro previo: el reintento y la carrera con la misma llave dejan una meta y un ahorro previo', async () => {
    const user = await registerE2eUser(app);
    const input = {
      name: 'Carro',
      targetAmount: 20000,
      priorSavings: 5000,
      idempotencyKey: randomUUID(),
    };

    const responses = await Promise.all([
      user.gql(CREATE_GOAL, { input }),
      user.gql(CREATE_GOAL, { input }),
    ]);
    const retried = await user.gql(CREATE_GOAL, { input });

    for (const res of [...responses, retried]) {
      expect(res.body.errors).toBeUndefined();
    }
    const uuids = [...responses, retried].map(
      (res) => res.body.data.createGoal.uuid,
    );
    expect(new Set(uuids).size).toBe(1);
    expect(retried.body.data.createGoal.currentAmount).toBe(5000);
    expect(await countRows('goals', user.email)).toBe(1);
    expect(await countRows('transactions', user.email)).toBe(1);
  });

  it('createGoal: la misma llave con otro contenido se rechaza y sin llave se crea como siempre', async () => {
    const user = await registerE2eUser(app);
    const idempotencyKey = randomUUID();
    await user.gql(CREATE_GOAL, {
      input: { name: 'Viaje', targetAmount: 1000, idempotencyKey },
    });

    const conflicting = await user.gql(CREATE_GOAL, {
      input: { name: 'Viaje', targetAmount: 2000, idempotencyKey },
    });
    expect(conflicting.body.errors).toBeDefined();

    for (const name of ['Sin llave A', 'Sin llave B']) {
      const res = await user.gql(CREATE_GOAL, {
        input: { name, targetAmount: 100 },
      });
      expect(res.body.errors).toBeUndefined();
    }
    expect(await countRows('goals', user.email)).toBe(3);
  });

  it('createFixedExpense: el reintento y la carrera con la misma llave dejan un gasto; otro usuario con la misma llave crea el suyo', async () => {
    const user = await registerE2eUser(app);
    const other = await registerE2eUser(app);
    const input = {
      name: 'Gimnasio',
      amount: 35,
      category: 'OTHER',
      idempotencyKey: randomUUID(),
    };

    const responses = await Promise.all([
      user.gql(CREATE_EXPENSE, { input }),
      user.gql(CREATE_EXPENSE, { input }),
    ]);
    const retried = await user.gql(CREATE_EXPENSE, { input });
    const theirs = await other.gql(CREATE_EXPENSE, { input });

    for (const res of [...responses, retried, theirs]) {
      expect(res.body.errors).toBeUndefined();
    }
    const uuids = [...responses, retried].map(
      (res) => res.body.data.createFixedExpense.uuid,
    );
    expect(new Set(uuids).size).toBe(1);
    expect(theirs.body.data.createFixedExpense.uuid).not.toBe(uuids[0]);
    expect(await countRows('fixed_expenses', user.email)).toBe(1);
    expect(await countRows('fixed_expenses', other.email)).toBe(1);
  });

  it('createIncome y createOneOffMovement: un reintento con la misma llave devuelve la misma fila', async () => {
    const user = await registerE2eUser(app);
    const incomeInput = {
      name: 'Sueldo',
      amount: 900,
      category: 'SALARY',
      idempotencyKey: randomUUID(),
    };
    const oneOffInput = {
      type: 'EXPENSE',
      name: 'Taller',
      amount: 80,
      date: '2020-01-15',
      expenseCategory: 'OTHER',
      idempotencyKey: randomUUID(),
    };
    const createIncome = () =>
      user.gql(
        `mutation ($input: CreateIncomeInput!) { createIncome(input: $input) { uuid } }`,
        { input: incomeInput },
      );
    const createOneOff = () =>
      user.gql(
        `mutation ($input: CreateOneOffMovementInput!) { createOneOffMovement(input: $input) { uuid } }`,
        { input: oneOffInput },
      );

    const [incomeA, incomeB] = [await createIncome(), await createIncome()];
    const [oneOffA, oneOffB] = [await createOneOff(), await createOneOff()];

    for (const res of [incomeA, incomeB, oneOffA, oneOffB]) {
      expect(res.body.errors).toBeUndefined();
    }
    expect(incomeB.body.data.createIncome.uuid).toBe(
      incomeA.body.data.createIncome.uuid,
    );
    expect(oneOffB.body.data.createOneOffMovement.uuid).toBe(
      oneOffA.body.data.createOneOffMovement.uuid,
    );
    expect(await countRows('incomes', user.email)).toBe(1);
    expect(await countRows('one_off_movements', user.email)).toBe(1);
  });
});
