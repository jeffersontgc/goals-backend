import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module';
import { AuthProvider } from '../src/core/auth/enums/auth-provider.enum';
import { SocialTokenVerifier } from '../src/core/auth/social/social-token-verifier';
import { GoogleTokenVerifier } from '../src/core/auth/social/verifiers/google-token.verifier';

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
        { input: { goalUuid: uuid, amount: 100, type: 'DEPOSIT' } },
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
