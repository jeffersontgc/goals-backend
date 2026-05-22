import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AppModule } from "../src/app.module";

describe("smoke flow", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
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

  const gql = (token?: string) =>
    (query: string, variables?: Record<string, unknown>) =>
      request(app.getHttpServer())
        .post("/graphql")
        .set(token ? { Authorization: `Bearer ${token}` } : {})
        .send({ query, variables });

  it("register -> create goal -> deposit -> history + analytics reflect it", async () => {
    const email = `e2e_${Date.now()}@x.test`;

    const reg = await gql()(
      `mutation($i: RegisterInput!){
         register(input:$i){ accessToken user { uuid email } }
       }`,
      { i: { email, password: "12345678", firstName: "E2E" } },
    );
    expect(reg.body.errors).toBeUndefined();
    const token = reg.body.data.register.accessToken as string;

    const create = await gql(token)(
      `mutation($i: CreateGoalInput!){
         createGoal(input:$i){ uuid name targetAmount currentAmount status }
       }`,
      { i: { name: "Test goal", targetAmount: 500 } },
    );
    expect(create.body.errors).toBeUndefined();
    const goalUuid = create.body.data.createGoal.uuid as string;
    expect(goalUuid).toBeDefined();

    const add = await gql(token)(
      `mutation($i: AddTransactionInput!){
         addTransaction(input:$i){ uuid amount type goalUuid }
       }`,
      { i: { goalUuid, amount: 100, type: "DEPOSIT" } },
    );
    expect(add.body.errors).toBeUndefined();
    expect(Number(add.body.data.addTransaction.amount)).toBe(100);
    expect(add.body.data.addTransaction.goalUuid).toBe(goalUuid);

    await new Promise((r) => setTimeout(r, 100));

    const hist = await gql(token)(
      `{ historyGoals { nodes { uuid action amount goalName } pageInfo { hasNextPage } } }`,
    );
    expect(hist.body.errors).toBeUndefined();
    const nodes = hist.body.data.historyGoals.nodes as Array<{ action: string }>;
    expect(nodes.length).toBeGreaterThanOrEqual(2);
    const actions = nodes.map((n) => n.action);
    expect(actions).toContain("GOAL_CREATED");
    expect(actions).toContain("DEPOSIT");

    const ag = await gql(token)(
      `{ analyticsGoals { totalDeposits netSavings goalsCreated } }`,
    );
    expect(ag.body.errors).toBeUndefined();
    expect(Number(ag.body.data.analyticsGoals.totalDeposits)).toBe(100);
    expect(Number(ag.body.data.analyticsGoals.netSavings)).toBe(100);
    expect(ag.body.data.analyticsGoals.goalsCreated).toBe(1);

    const del = await gql(token)(
      `mutation($u: ID!){ deleteGoal(uuid:$u){ status uuid } }`,
      { u: goalUuid },
    );
    expect(del.body.errors).toBeUndefined();
    expect(del.body.data.deleteGoal.status).toBe("ok");
    expect(del.body.data.deleteGoal.uuid).toBe(goalUuid);
  }, 30000);
});
