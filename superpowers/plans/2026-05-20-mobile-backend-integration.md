# Mobile ↔ Backend Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Conectar `app-mobile/` al backend `goals-backend/` vía Apollo Client + JWT auth + push notifications, reemplazando la persistencia local de Zustand y eliminando Google Drive.

**Architecture:** Apollo Client como cache normalizado (fuente de verdad de datos remotos) + Zustand slim para UI state efímero + `expo-secure-store` para JWT + Expo Push API para notificaciones desde el backend. Login flow obligatorio antes de mostrar la app.

**Tech Stack:** Apollo Client 3, @graphql-codegen, expo-secure-store, apollo3-cache-persist, expo-notifications, NestJS 11 + GraphQL (backend).

**Spec:** `docs/superpowers/specs/2026-05-20-mobile-backend-integration-design.md`

**Working directories:**
- Backend: `C:\Users\jeffe\Documentos\projects-work\goalspay\goals-backend`
- App: `C:\Users\jeffe\Documentos\projects-work\goalspay\app-mobile`

---

## Phase 0 — Backend prerequisites

### Task 1: Exponer `goalUuid` en Transaction + `expenseUuid`/`incomeUuid` en Month status

**Files:**
- Modify: `goals-backend/src/transactions/entities/transaction.entity.ts`
- Modify: `goals-backend/src/transactions/transactions.service.ts`
- Modify: `goals-backend/src/month-expense-status/entities/month-expense-status.entity.ts`
- Modify: `goals-backend/src/month-expense-status/month-expense-status.service.ts`
- Modify: `goals-backend/src/month-income-status/entities/month-income-status.entity.ts`
- Modify: `goals-backend/src/month-income-status/month-income-status.service.ts`

- [ ] **Step 1: Añadir `goalUuid` campo virtual a `Transaction` ObjectType**

Edit `src/transactions/entities/transaction.entity.ts`. Después del campo `goalId`:

```ts
  @Field(() => ID)
  goalUuid!: string;
```

Este campo no tiene `@Column` — es un campo virtual poblado por el service.

- [ ] **Step 2: Poblar `goalUuid` en TransactionsService.add y .list**

Edit `src/transactions/transactions.service.ts`:

En `add()`, después de obtener el resultado del transaction, mapear `goalUuid`:

```ts
const tx = result.tx as Transaction & { goalUuid?: string };
tx.goalUuid = result.goal.uuid;

this.events.emit("transaction.created", { userId: user.id, transaction: result.tx, goal: result.goal });
// ...
return tx;
```

En `list()`, usar QueryBuilder con join para devolver `goal.uuid` como `goalUuid`:

```ts
async list(user: User, goalUuid?: string): Promise<Transaction[]> {
  const qb = this.txRepo
    .createQueryBuilder("tx")
    .innerJoinAndSelect("tx.goal", "goal")
    .where("tx.userId = :userId", { userId: user.id })
    .orderBy("tx.createdAt", "DESC");

  if (goalUuid) qb.andWhere("goal.uuid = :goalUuid", { goalUuid });

  const rows = await qb.getMany();
  return rows.map((tx) => {
    (tx as Transaction & { goalUuid?: string }).goalUuid = tx.goal.uuid;
    return tx;
  });
}
```

- [ ] **Step 3: Añadir `expenseUuid` a MonthExpenseStatusEntity**

Edit `src/month-expense-status/entities/month-expense-status.entity.ts`. Después del campo `expenseId`:

```ts
  @Field(() => ID)
  expenseUuid!: string;
```

- [ ] **Step 4: Poblar `expenseUuid` en MonthExpenseStatusService**

Edit `src/month-expense-status/month-expense-status.service.ts`. En `list()`:

```ts
async list(user: User, monthKey: string): Promise<MonthExpenseStatusEntity[]> {
  const rows = await this.repo
    .createQueryBuilder("m")
    .innerJoinAndSelect("fixed_expenses", "fe", "fe.id = m.expenseId")
    .where("m.userId = :userId", { userId: user.id })
    .andWhere("m.monthKey = :monthKey", { monthKey })
    .getRawAndEntities();

  return rows.entities.map((row, i) => ({
    ...row,
    expenseUuid: rows.raw[i].fe_uuid,
  }));
}
```

En `set()`, después del `await this.repo.save(row)`:

```ts
const saved = await this.repo.save(row);
(saved as MonthExpenseStatusEntity & { expenseUuid?: string }).expenseUuid = expense.uuid;
// ...
return saved;
```

- [ ] **Step 5: Igual para MonthIncomeStatusEntity**

Edit `src/month-income-status/entities/month-income-status.entity.ts`:

```ts
  @Field(() => ID)
  incomeUuid!: string;
```

Edit `src/month-income-status/month-income-status.service.ts` con el mismo patrón que Step 4, joining contra tabla `incomes` y leyendo `i_uuid`.

- [ ] **Step 6: Build + smoke test e2e**

```powershell
cd C:\Users\jeffe\Documentos\projects-work\goalspay\goals-backend
yarn build
yarn test:e2e --testPathPattern smoke
```

Expected: build OK, smoke test PASS (sigue funcionando).

- [ ] **Step 7: Commit**

```powershell
git add src
git commit -m "feat(graphql): expose goalUuid + expenseUuid + incomeUuid in related entities"
```

### Task 2: `SuccessResponse` type + migración de 7 mutations

**Files:**
- Create: `goals-backend/src/common/types/success-response.type.ts`
- Modify: `goals-backend/src/goals/goals.resolver.ts`
- Modify: `goals-backend/src/goals/goals.service.ts`
- Modify: `goals-backend/src/transactions/transactions.resolver.ts`
- Modify: `goals-backend/src/transactions/transactions.service.ts`
- Modify: `goals-backend/src/fixed-expenses/fixed-expenses.resolver.ts`
- Modify: `goals-backend/src/fixed-expenses/fixed-expenses.service.ts`
- Modify: `goals-backend/src/incomes/incomes.resolver.ts`
- Modify: `goals-backend/src/incomes/incomes.service.ts`
- Modify: `goals-backend/src/auth/resolvers/auth.resolver.ts`
- Modify: `goals-backend/src/auth/services/auth.service.ts`
- Modify: `goals-backend/src/analytics-goals/analytics-goals.resolver.ts`

- [ ] **Step 1: Crear `SuccessResponse` ObjectType**

Create `goals-backend/src/common/types/success-response.type.ts`:

```ts
import { Field, ID, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class SuccessResponse {
  @Field(() => String)
  status!: string;

  @Field(() => String, { nullable: true })
  message?: string;

  @Field(() => ID, { nullable: true })
  uuid?: string;
}
```

- [ ] **Step 2: Migrar `deleteGoal`**

Edit `src/goals/goals.service.ts`. Cambiar `remove()`:

```ts
async remove(user: User, uuid: string): Promise<SuccessResponse> {
  const goal = await this.findOne(user, uuid);
  await this.repo.softDelete({ id: goal.id });
  this.events.emit("goal.deleted", { userId: user.id, goalId: goal.id, snapshot: goal });
  return { status: "ok", uuid };
}
```

Añadir import `import { SuccessResponse } from "@/common/types/success-response.type";`.

Edit `src/goals/goals.resolver.ts`. Cambiar:

```ts
@Mutation(() => SuccessResponse)
deleteGoal(
  @CurrentUser() user: User,
  @Args("uuid", { type: () => ID }) uuid: string,
): Promise<SuccessResponse> {
  return this.goals.remove(user, uuid);
}
```

- [ ] **Step 3: Migrar `deleteTransaction`**

Edit `src/transactions/transactions.service.ts`:

```ts
async deleteOne(user: User, uuid: string): Promise<SuccessResponse> {
  const tx = await this.txRepo.findOne({ where: { uuid } });
  if (!tx) throw new NotFoundException();
  if (tx.userId !== user.id) throw new ForbiddenException();
  await this.txRepo.softDelete({ id: tx.id });
  this.events.emit("transaction.deleted", { userId: user.id, snapshot: tx });
  return { status: "ok", uuid };
}
```

Edit `src/transactions/transactions.resolver.ts`:

```ts
@Mutation(() => SuccessResponse)
deleteTransaction(
  @CurrentUser() user: User,
  @Args("uuid", { type: () => ID }) uuid: string,
): Promise<SuccessResponse> {
  return this.tx.deleteOne(user, uuid);
}
```

- [ ] **Step 4: Migrar `deleteFixedExpense`**

Edit `src/fixed-expenses/fixed-expenses.service.ts`, método `remove()`:

```ts
async remove(user: User, uuid: string): Promise<SuccessResponse> {
  const snapshot = await this.findOne(user, uuid);
  await this.repo.softDelete({ id: snapshot.id });
  this.events.emit("expense.deleted", { userId: user.id, expenseId: snapshot.id, snapshot });
  return { status: "ok", uuid };
}
```

Edit `src/fixed-expenses/fixed-expenses.resolver.ts`:

```ts
@Mutation(() => SuccessResponse)
deleteFixedExpense(
  @CurrentUser() user: User,
  @Args("uuid", { type: () => ID }) uuid: string,
): Promise<SuccessResponse> {
  return this.svc.remove(user, uuid);
}
```

- [ ] **Step 5: Migrar `deleteIncome`** (igual patrón que Step 4 con `incomes`)

- [ ] **Step 6: Migrar `logout`, `changePassword`**

Edit `src/auth/services/auth.service.ts`:

```ts
async logout(userUuid: string): Promise<SuccessResponse> {
  const user = await this.users.findByUuid(userUuid);
  if (!user) return { status: "noop", message: "User not found" };
  await this.refreshRepo.update(
    { userId: user.id, revokedAt: IsNull() },
    { revokedAt: new Date() },
  );
  return { status: "ok" };
}

async changePassword(userUuid: string, input: ChangePasswordInput): Promise<SuccessResponse> {
  // ... existing logic
  return { status: "ok" };
}
```

Edit `src/auth/resolvers/auth.resolver.ts`:

```ts
@Mutation(() => SuccessResponse)
logout(@CurrentUser() user: User): Promise<SuccessResponse> {
  return this.auth.logout(user.uuid);
}

@Mutation(() => SuccessResponse)
changePassword(
  @CurrentUser() user: User,
  @Args("input") input: ChangePasswordInput,
): Promise<SuccessResponse> {
  return this.auth.changePassword(user.uuid, input);
}
```

- [ ] **Step 7: Migrar `rebuildAnalytics`**

Edit `src/analytics-goals/analytics-goals.resolver.ts`:

```ts
@Mutation(() => SuccessResponse)
async rebuildAnalytics(
  @CurrentUser() _user: User,
  @Args("yearMonth") yearMonth: string,
): Promise<SuccessResponse> {
  if (process.env.NODE_ENV === "production") {
    throw new ForbiddenException();
  }
  await this.reconcile.rebuild(yearMonth);
  return { status: "ok", message: `Rebuilt ${yearMonth}` };
}
```

- [ ] **Step 8: Build + verificar smoke test**

```powershell
yarn build
yarn test:e2e --testPathPattern smoke
```

Expected: build OK, smoke test PASS.

- [ ] **Step 9: Commit**

```powershell
git add src
git commit -m "feat(graphql): use SuccessResponse for Boolean-returning mutations"
```

### Task 3: Módulo `push-notifications` — entidad + DTOs + service

**Files:**
- Create: `goals-backend/src/push-notifications/entities/push-token.entity.ts`
- Create: `goals-backend/src/push-notifications/dto/register-push-token.input.ts`
- Create: `goals-backend/src/push-notifications/push-notifications.service.ts`
- Create: `goals-backend/src/push-notifications/push-notifications.resolver.ts`
- Create: `goals-backend/src/push-notifications/push-notifications.module.ts`
- Modify: `goals-backend/src/common/enums/index.ts` (añadir PushPlatform)
- Modify: `goals-backend/src/app.module.ts`

- [ ] **Step 1: Crear directorios**

```powershell
cd C:\Users\jeffe\Documentos\projects-work\goalspay\goals-backend
mkdir src\push-notifications\entities
mkdir src\push-notifications\dto
```

- [ ] **Step 2: Añadir enum `PushPlatform`**

Edit `src/common/enums/index.ts`. Añadir al final:

```ts
export enum PushPlatform { ANDROID = "android", IOS = "ios" }
registerEnumType(PushPlatform, { name: "PushPlatform" });
```

- [ ] **Step 3: Crear entidad `PushToken`**

Create `src/push-notifications/entities/push-token.entity.ts`:

```ts
import { Field, ID, ObjectType } from "@nestjs/graphql";
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

import { PushPlatform } from "@/common/enums";
import { User } from "@/users/entities/user.entity";

@Entity("push_tokens")
@Index("uq_push_tokens_token", ["token"], { unique: true })
@Index("idx_push_tokens_user", ["userId"])
@ObjectType()
export class PushToken {
  @PrimaryGeneratedColumn()
  id!: number;

  @Field(() => ID)
  @Column({ type: "uuid", unique: true })
  uuid!: string;

  @Column({ type: "int" })
  userId!: number;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "userId" })
  user!: User;

  @Field()
  @Column({ type: "text", unique: true })
  token!: string;

  @Field(() => PushPlatform)
  @Column({ type: "text" })
  platform!: PushPlatform;

  @Field(() => String, { nullable: true })
  @Column({ type: "text", nullable: true })
  deviceName?: string | null;

  @Field()
  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @Field()
  @UpdateDateColumn({ type: "timestamptz" })
  lastSeenAt!: Date;
}
```

- [ ] **Step 4: Crear DTO**

Create `src/push-notifications/dto/register-push-token.input.ts`:

```ts
import { Field, InputType } from "@nestjs/graphql";
import { IsEnum, IsOptional, IsString } from "class-validator";

import { PushPlatform } from "@/common/enums";

@InputType()
export class RegisterPushTokenInput {
  @Field()
  @IsString()
  token!: string;

  @Field(() => PushPlatform)
  @IsEnum(PushPlatform)
  platform!: PushPlatform;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  deviceName?: string;
}
```

- [ ] **Step 5: Crear service**

Create `src/push-notifications/push-notifications.service.ts`:

```ts
import { Injectable, Logger } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { SuccessResponse } from "@/common/types/success-response.type";

import { RegisterPushTokenInput } from "./dto/register-push-token.input";
import { PushToken } from "./entities/push-token.entity";

interface ExpoMessage {
  to: string;
  sound?: "default";
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
}

interface ExpoReceipt {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string };
}

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

@Injectable()
export class PushNotificationsService {
  private readonly logger = new Logger(PushNotificationsService.name);

  constructor(
    @InjectRepository(PushToken)
    private readonly repo: Repository<PushToken>,
  ) {}

  async register(userId: number, input: RegisterPushTokenInput): Promise<SuccessResponse> {
    const existing = await this.repo.findOne({ where: { token: input.token } });
    if (existing) {
      existing.userId = userId;
      existing.platform = input.platform;
      existing.deviceName = input.deviceName ?? existing.deviceName;
      existing.lastSeenAt = new Date();
      await this.repo.save(existing);
      return { status: "ok", uuid: existing.uuid };
    }
    const row = this.repo.create({
      uuid: uuidv4(),
      userId,
      token: input.token,
      platform: input.platform,
      deviceName: input.deviceName ?? null,
    });
    const saved = await this.repo.save(row);
    return { status: "ok", uuid: saved.uuid };
  }

  async unregister(token: string): Promise<SuccessResponse> {
    const row = await this.repo.findOne({ where: { token } });
    if (!row) return { status: "noop" };
    await this.repo.delete({ id: row.id });
    return { status: "ok", uuid: row.uuid };
  }

  async sendToUser(
    userId: number,
    payload: { title: string; body: string; data?: Record<string, unknown> },
  ): Promise<void> {
    const tokens = await this.repo.find({ where: { userId } });
    if (tokens.length === 0) return;
    await this.sendToTokens(tokens, payload);
  }

  async sendToUsers(
    userIds: number[],
    payload: { title: string; body: string; data?: Record<string, unknown> },
  ): Promise<void> {
    if (userIds.length === 0) return;
    const tokens = await this.repo.find({ where: { userId: In(userIds) } });
    if (tokens.length === 0) return;
    await this.sendToTokens(tokens, payload);
  }

  private async sendToTokens(
    tokens: PushToken[],
    payload: { title: string; body: string; data?: Record<string, unknown> },
  ): Promise<void> {
    const messages: ExpoMessage[] = tokens.map((t) => ({
      to: t.token,
      sound: "default",
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
    }));

    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
        },
        body: JSON.stringify(messages),
      });
      const json = (await res.json()) as { data?: ExpoReceipt[]; errors?: unknown };
      if (json.errors) {
        this.logger.error(`Expo push errors: ${JSON.stringify(json.errors)}`);
        return;
      }
      const receipts = json.data ?? [];
      const invalidTokenIds: number[] = [];
      receipts.forEach((r, i) => {
        if (r.status === "error" && r.details?.error === "DeviceNotRegistered") {
          invalidTokenIds.push(tokens[i].id);
        }
      });
      if (invalidTokenIds.length > 0) {
        await this.repo.delete({ id: In(invalidTokenIds) });
        this.logger.log(`Removed ${invalidTokenIds.length} invalid push tokens`);
      }
    } catch (err) {
      this.logger.error("Expo push request failed", err as Error);
    }
  }
}
```

- [ ] **Step 6: Crear resolver**

Create `src/push-notifications/push-notifications.resolver.ts`:

```ts
import { Args, Mutation, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/auth/decorators/user.decorators";
import { SuccessResponse } from "@/common/types/success-response.type";
import { User } from "@/users/entities/user.entity";

import { RegisterPushTokenInput } from "./dto/register-push-token.input";
import { PushNotificationsService } from "./push-notifications.service";

@Resolver()
export class PushNotificationsResolver {
  constructor(private readonly svc: PushNotificationsService) {}

  @Mutation(() => SuccessResponse)
  registerPushToken(
    @CurrentUser() user: User,
    @Args("input") input: RegisterPushTokenInput,
  ): Promise<SuccessResponse> {
    return this.svc.register(user.id, input);
  }

  @Mutation(() => SuccessResponse)
  unregisterPushToken(
    @CurrentUser() _user: User,
    @Args("token") token: string,
  ): Promise<SuccessResponse> {
    return this.svc.unregister(token);
  }
}
```

- [ ] **Step 7: Crear módulo**

Create `src/push-notifications/push-notifications.module.ts`:

```ts
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { PushToken } from "./entities/push-token.entity";
import { PushNotificationsResolver } from "./push-notifications.resolver";
import { PushNotificationsService } from "./push-notifications.service";

@Module({
  imports: [TypeOrmModule.forFeature([PushToken])],
  providers: [PushNotificationsResolver, PushNotificationsService],
  exports: [PushNotificationsService],
})
export class PushNotificationsModule {}
```

- [ ] **Step 8: Registrar en `app.module.ts`**

Edit `src/app.module.ts`. Añadir import:

```ts
import { PushNotificationsModule } from './push-notifications/push-notifications.module';
```

Añadir al array `imports`:

```ts
PushNotificationsModule,
```

- [ ] **Step 9: Build**

```powershell
yarn build
```

Expected: clean.

- [ ] **Step 10: Commit**

```powershell
git add src
git commit -m "feat(push): push-notifications module with Expo Push API integration"
```

### Task 4: Migración `AddPushTokens`

**Files:**
- Create: `goals-backend/src/database/migrations/<timestamp>-AddPushTokens.ts`

- [ ] **Step 1: Generar migración**

```powershell
yarn migrations:generate src/database/migrations/AddPushTokens
```

Expected: archivo generado con `CREATE TABLE "push_tokens"`.

- [ ] **Step 2: Inspeccionar migración**

Open the generated file. Verificar que crea:
- Tabla `push_tokens` con todas las columnas
- Índice `uq_push_tokens_token` UNIQUE
- Índice `idx_push_tokens_user`
- FK a `users(id)` con CASCADE

Si falta algo, editar manualmente.

- [ ] **Step 3: Aplicar migración**

```powershell
yarn migrations:run
```

Expected: log `Migration AddPushTokens<timestamp> has been executed successfully`.

- [ ] **Step 4: Verificar tabla**

```powershell
node -e "const {Client}=require('pg');(async()=>{const c=new Client({host:'localhost',port:5432,user:'postgres',password:'root',database:'goalspay-be'});await c.connect();const r=await c.query(\"SELECT column_name, data_type FROM information_schema.columns WHERE table_name='push_tokens' ORDER BY ordinal_position\");console.log(r.rows.map(x=>x.column_name+' '+x.data_type).join('\n'));await c.end();})()"
```

Expected: lista 8 columnas (id, uuid, userId, token, platform, deviceName, createdAt, lastSeenAt).

- [ ] **Step 5: Commit**

```powershell
git add src/database/migrations
git commit -m "chore(db): add push_tokens table"
```

### Task 5: Push listeners y cron jobs

**Files:**
- Create: `goals-backend/src/push-notifications/push-notifications.listener.ts`
- Create: `goals-backend/src/push-notifications/push-notifications.cron.ts`
- Modify: `goals-backend/src/push-notifications/push-notifications.module.ts`
- Modify: `goals-backend/src/user-achievements/user-achievements.service.ts`

- [ ] **Step 1: Emitir evento al desbloquear achievement**

Edit `src/user-achievements/user-achievements.service.ts`. Importar EventEmitter2 e inyectarlo:

```ts
import { EventEmitter2 } from "@nestjs/event-emitter";

@Injectable()
export class UserAchievementsService {
  constructor(
    @InjectRepository(UserAchievement) private readonly repo: Repository<UserAchievement>,
    private readonly catalog: AchievementsService,
    private readonly events: EventEmitter2,
  ) {}
```

En `unlock()`, después de crear la fila (tanto en el `save` exitoso como en el catch del 23505), emitir el evento solo cuando es un nuevo unlock (no cuando ya existía):

```ts
async unlock(userId: number, code: string): Promise<UserAchievement> {
  const ach = await this.catalog.findByCode(code);
  const existing = await this.repo.findOne({ where: { userId, achievementId: ach.id } });
  if (existing) return existing;
  try {
    const saved = await this.repo.save(
      this.repo.create({ uuid: uuidv4(), userId, achievementId: ach.id }),
    );
    this.events.emit("achievement.unlocked", { userId, achievement: ach });
    return saved;
  } catch (err) {
    if (err instanceof QueryFailedError && (err as unknown as { code?: string }).code === "23505") {
      const row = await this.repo.findOne({ where: { userId, achievementId: ach.id } });
      if (row) return row;
    }
    throw err;
  }
}
```

- [ ] **Step 2: Crear listener**

Create `src/push-notifications/push-notifications.listener.ts`:

```ts
import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";

import { PushNotificationsService } from "./push-notifications.service";

interface AchievementUnlockedPayload {
  userId: number;
  achievement: { code: string; name: string };
}

interface GoalCompletedPayload {
  userId: number;
  goalId: number;
  goal: { uuid: string; name: string };
}

@Injectable()
export class PushNotificationsListener {
  private readonly logger = new Logger(PushNotificationsListener.name);

  constructor(private readonly push: PushNotificationsService) {}

  @OnEvent("achievement.unlocked")
  async onAchievementUnlocked(p: AchievementUnlockedPayload): Promise<void> {
    try {
      await this.push.sendToUser(p.userId, {
        title: "¡Logro desbloqueado!",
        body: p.achievement.name,
        data: { type: "achievement", code: p.achievement.code },
      });
    } catch (err) {
      this.logger.error("achievement.unlocked push failed", err as Error);
    }
  }

  @OnEvent("goal.completed")
  async onGoalCompleted(p: GoalCompletedPayload): Promise<void> {
    try {
      await this.push.sendToUser(p.userId, {
        title: "¡Meta completada!",
        body: `Lograste tu meta: ${p.goal.name}`,
        data: { type: "goal_completed", goalUuid: p.goal.uuid },
      });
    } catch (err) {
      this.logger.error("goal.completed push failed", err as Error);
    }
  }
}
```

- [ ] **Step 3: Crear cron service**

Create `src/push-notifications/push-notifications.cron.ts`:

```ts
import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { DataSource } from "typeorm";

import { PushNotificationsService } from "./push-notifications.service";

@Injectable()
export class PushNotificationsCron {
  private readonly logger = new Logger(PushNotificationsCron.name);

  constructor(
    private readonly push: PushNotificationsService,
    private readonly dataSource: DataSource,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async dailyReminderTick(): Promise<void> {
    const now = new Date();
    const hour = String(now.getUTCHours()).padStart(2, "0");
    const nextHour = String((now.getUTCHours() + 1) % 24).padStart(2, "0");

    const rows = await this.dataSource.query<{ id: number }[]>(
      `
      SELECT u.id
      FROM users u
      JOIN users_config uc ON uc."userId" = u.id
      WHERE uc."remindersEnabled" = true
        AND uc."reminderTime" >= ($1 || ':00')::time
        AND uc."reminderTime" <  ($2 || ':00')::time
        AND u."deletedAt" IS NULL
      `,
      [hour, nextHour],
    );

    if (rows.length === 0) return;
    this.logger.log(`Daily reminder for ${rows.length} users at ${hour}:00 UTC`);

    await this.push.sendToUsers(
      rows.map((r) => r.id),
      {
        title: "Recordatorio",
        body: "¿Avanzaste hoy en tus metas?",
        data: { type: "daily_reminder" },
      },
    );
  }

  @Cron("0 9 * * *", { timeZone: "UTC" })
  async upcomingExpensesTick(): Promise<void> {
    const now = new Date();
    const today = now.getUTCDate();
    const tomorrow = (today % 28) + 1;

    const rows = await this.dataSource.query<
      { userId: number; name: string; amount: string }[]
    >(
      `
      SELECT fe."userId", fe.name, fe.amount::text
      FROM fixed_expenses fe
      WHERE fe."notifyEnabled" = true
        AND fe."dueDay" IN ($1, $2)
        AND fe."deletedAt" IS NULL
      `,
      [today, tomorrow],
    );

    if (rows.length === 0) return;

    const byUser = new Map<number, typeof rows>();
    for (const r of rows) {
      const list = byUser.get(r.userId) ?? [];
      list.push(r);
      byUser.set(r.userId, list);
    }

    for (const [userId, items] of byUser) {
      const body =
        items.length === 1
          ? `${items[0].name} vence pronto`
          : `Tienes ${items.length} gastos que vencen pronto`;
      await this.push.sendToUser(userId, {
        title: "Gastos próximos",
        body,
        data: { type: "upcoming_expenses" },
      });
    }
  }
}
```

- [ ] **Step 4: Registrar listener y cron en el módulo**

Edit `src/push-notifications/push-notifications.module.ts`:

```ts
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { PushToken } from "./entities/push-token.entity";
import { PushNotificationsCron } from "./push-notifications.cron";
import { PushNotificationsListener } from "./push-notifications.listener";
import { PushNotificationsResolver } from "./push-notifications.resolver";
import { PushNotificationsService } from "./push-notifications.service";

@Module({
  imports: [TypeOrmModule.forFeature([PushToken])],
  providers: [
    PushNotificationsResolver,
    PushNotificationsService,
    PushNotificationsListener,
    PushNotificationsCron,
  ],
  exports: [PushNotificationsService],
})
export class PushNotificationsModule {}
```

- [ ] **Step 5: Build + verificar que `transactions.service` emite `goal.completed` con `goal.uuid` accesible**

Edit `src/transactions/transactions.service.ts`. El payload actual de `goal.completed` envía `goal: result.goal`. Verificar que `goal` tenga `uuid` (es el entity de TypeORM, sí lo tiene).

```powershell
yarn build
```

Expected: clean build.

- [ ] **Step 6: Commit**

```powershell
git add src
git commit -m "feat(push): listeners for achievement+goal events + hourly+daily crons"
```

---

## Phase 1 — Frontend foundation

### Task 6: Instalar dependencias en `app-mobile`

**Files:**
- Modify: `app-mobile/package.json`

- [ ] **Step 1: Instalar deps Apollo + auth + codegen**

```powershell
cd C:\Users\jeffe\Documentos\projects-work\goalspay\app-mobile
yarn add @apollo/client graphql apollo3-cache-persist
yarn add expo-secure-store expo-device
yarn add -D @graphql-codegen/cli @graphql-codegen/typescript @graphql-codegen/typescript-operations @graphql-codegen/typescript-react-apollo
```

- [ ] **Step 2: Verificar versiones**

```powershell
yarn list --pattern "@apollo/client"
```

Expected: una sola versión instalada (compatible con React 19).

- [ ] **Step 3: Commit**

```powershell
git add package.json yarn.lock
git commit -m "chore(deps): add Apollo Client + codegen + secure-store"
```

### Task 7: Configurar codegen

**Files:**
- Create: `app-mobile/codegen.yml`
- Create: `app-mobile/.env.development`
- Modify: `app-mobile/package.json`
- Modify: `app-mobile/.gitignore`

- [ ] **Step 1: Crear `.env.development`**

Create `app-mobile/.env.development`:

```
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000/graphql
```

- [ ] **Step 2: Crear `codegen.yml`**

Create `app-mobile/codegen.yml`:

```yaml
overwrite: true
schema: "http://localhost:4000/graphql"
documents: "src/graphql/**/*.graphql"
generates:
  src/graphql/generated/schema.ts:
    plugins:
      - "typescript"
      - "typescript-operations"
      - "typescript-react-apollo"
    config:
      withHooks: true
      withHOC: false
      withComponent: false
      gqlImport: "@apollo/client#gql"
      apolloReactHooksImportFrom: "@apollo/client"
  ./graphql.schema.json:
    plugins:
      - "introspection"
```

- [ ] **Step 3: Añadir script `codegen` en `package.json`**

Edit `app-mobile/package.json`. En `"scripts"`:

```json
"codegen": "graphql-codegen --config codegen.yml",
"codegen:watch": "graphql-codegen --config codegen.yml --watch"
```

- [ ] **Step 4: Añadir generated/ a .gitignore**

Edit `app-mobile/.gitignore`. Añadir al final:

```
src/graphql/generated/
graphql.schema.json
```

- [ ] **Step 5: Crear placeholder para que codegen no falle sin documentos**

```powershell
mkdir src\graphql\auth
```

Create `src/graphql/auth/GetMe.placeholder.graphql`:

```graphql
query GetMePlaceholder {
  me {
    uuid
  }
}
```

(Lo borraremos cuando haya documentos reales.)

- [ ] **Step 6: Verificar codegen contra el backend**

Asegurarse de que el backend esté corriendo:

```powershell
# En otro terminal, dentro de goals-backend/
yarn start:dev
```

Luego en app-mobile:

```powershell
yarn codegen
```

Expected: archivo `src/graphql/generated/schema.ts` generado sin errores. Si falla, verificar que el server está en `http://localhost:4000/graphql`.

- [ ] **Step 7: Commit**

```powershell
git add codegen.yml .env.development .gitignore package.json yarn.lock src/graphql
git commit -m "chore(graphql): codegen config + first placeholder document"
```

### Task 8: Apollo client setup

**Files:**
- Create: `app-mobile/src/lib/auth-storage.ts`
- Create: `app-mobile/src/lib/platform-url.ts`
- Create: `app-mobile/src/lib/apollo.tsx`

- [ ] **Step 1: Crear `auth-storage.ts`**

Create `app-mobile/src/lib/auth-storage.ts`:

```ts
import * as SecureStore from "expo-secure-store";

const ACCESS_KEY = "accessToken";
const REFRESH_KEY = "refreshToken";

export const authStorage = {
  async getAccessToken(): Promise<string | null> {
    return SecureStore.getItemAsync(ACCESS_KEY);
  },
  async setAccessToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(ACCESS_KEY, token);
  },
  async getRefreshToken(): Promise<string | null> {
    return SecureStore.getItemAsync(REFRESH_KEY);
  },
  async setRefreshToken(token: string): Promise<void> {
    await SecureStore.setItemAsync(REFRESH_KEY, token);
  },
  async clear(): Promise<void> {
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_KEY),
      SecureStore.deleteItemAsync(REFRESH_KEY),
    ]);
  },
};
```

- [ ] **Step 2: Crear `platform-url.ts`**

Create `app-mobile/src/lib/platform-url.ts`:

```ts
import { Platform } from "react-native";

export const apiUrl: string = (() => {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv;
  if (Platform.OS === "android") return "http://10.0.2.2:4000/graphql";
  return "http://localhost:4000/graphql";
})();
```

- [ ] **Step 3: Crear `apollo.tsx`** (sin refresh logic todavía — eso viene en Task 9)

Create `app-mobile/src/lib/apollo.tsx`:

```tsx
import { ApolloClient, ApolloProvider, HttpLink, InMemoryCache, from } from "@apollo/client";
import { setContext } from "@apollo/client/link/context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CachePersistor } from "apollo3-cache-persist";
import React, { useEffect, useState } from "react";

import { authStorage } from "./auth-storage";
import { apiUrl } from "./platform-url";

const CACHE_KEY = "apollo-cache-v1";
const MAX_CACHE_SIZE = 1024 * 1024; // 1 MB

let _client: ApolloClient<unknown> | null = null;

export const getApolloClient = (): ApolloClient<unknown> => {
  if (_client) return _client;
  throw new Error("Apollo client not initialized yet");
};

const buildClient = (cache: InMemoryCache): ApolloClient<unknown> => {
  const httpLink = new HttpLink({ uri: apiUrl });

  const authLink = setContext(async (_, { headers }) => {
    const token = await authStorage.getAccessToken();
    return {
      headers: {
        ...headers,
        authorization: token ? `Bearer ${token}` : "",
      },
    };
  });

  return new ApolloClient({
    cache,
    link: from([authLink, httpLink]),
    defaultOptions: {
      watchQuery: { fetchPolicy: "cache-and-network", errorPolicy: "all" },
      query: { fetchPolicy: "cache-and-network", errorPolicy: "all" },
      mutate: { errorPolicy: "all" },
    },
  });
};

interface ApolloWrapperProps {
  children: React.ReactNode;
}

export const ApolloWrapper: React.FC<ApolloWrapperProps> = ({ children }) => {
  const [client, setClient] = useState<ApolloClient<unknown> | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const cache = new InMemoryCache({
        typePolicies: {
          Goal: { keyFields: ["uuid"] },
          Transaction: { keyFields: ["uuid"] },
          FixedExpense: { keyFields: ["uuid"] },
          Income: { keyFields: ["uuid"] },
          MonthExpenseStatusEntity: { keyFields: ["uuid"] },
          MonthIncomeStatusEntity: { keyFields: ["uuid"] },
          User: { keyFields: ["uuid"] },
          UsersConfig: { keyFields: ["uuid"] },
          Achievement: { keyFields: ["uuid"] },
          UserAchievement: { keyFields: ["uuid"] },
          HistoryGoalsEntry: { keyFields: ["uuid"] },
          HistoryFinanceEntry: { keyFields: ["uuid"] },
          AnalyticsGoals: { keyFields: ["uuid"] },
          AnalyticsFinance: { keyFields: ["uuid"] },
        },
      });

      const persistor = new CachePersistor({
        cache,
        storage: AsyncStorage,
        key: CACHE_KEY,
        maxSize: MAX_CACHE_SIZE,
      });
      await persistor.restore();

      const newClient = buildClient(cache);
      _client = newClient;

      if (mounted) setClient(newClient);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (!client) return null; // splash continúa mostrando

  return <ApolloProvider client={client}>{children}</ApolloProvider>;
};
```

- [ ] **Step 4: Type check**

```powershell
yarn tsc --noEmit
```

Expected: sin errores.

- [ ] **Step 5: Commit**

```powershell
git add src/lib
git commit -m "feat(apollo): client setup with cache persistence + auth header"
```

### Task 9: Refresh token flow en errorLink

**Files:**
- Modify: `app-mobile/src/lib/apollo.tsx`
- Create: `app-mobile/src/graphql/auth/RefreshTokenMutation.graphql`

- [ ] **Step 1: Crear documento RefreshToken**

Create `app-mobile/src/graphql/auth/RefreshTokenMutation.graphql`:

```graphql
mutation RefreshTokenMutation($refreshToken: String!) {
  refreshToken(refreshToken: $refreshToken) {
    accessToken
    refreshToken
    user {
      uuid
      email
      firstName
      lastName
      currency
    }
  }
}
```

- [ ] **Step 2: Regenerar codegen**

```powershell
yarn codegen
```

Expected: `src/graphql/generated/schema.ts` ahora contiene `RefreshTokenMutationDocument`.

- [ ] **Step 3: Añadir errorLink con singleton refresh**

Edit `app-mobile/src/lib/apollo.tsx`. Cambiar imports:

```ts
import { ApolloClient, ApolloProvider, HttpLink, InMemoryCache, from, gql } from "@apollo/client";
import { onError } from "@apollo/client/link/error";
import { setContext } from "@apollo/client/link/context";
import { DeviceEventEmitter } from "react-native";
```

Antes de `buildClient`, añadir:

```ts
let refreshPromise: Promise<string | null> | null = null;

const performRefresh = async (): Promise<string | null> => {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const stored = await authStorage.getRefreshToken();
    if (!stored) return null;
    try {
      const res = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `mutation R($r: String!) { refreshToken(refreshToken: $r) { accessToken refreshToken } }`,
          variables: { r: stored },
        }),
      });
      const json = (await res.json()) as {
        data?: { refreshToken: { accessToken: string; refreshToken: string } };
        errors?: unknown;
      };
      if (json.errors || !json.data) return null;
      await authStorage.setAccessToken(json.data.refreshToken.accessToken);
      await authStorage.setRefreshToken(json.data.refreshToken.refreshToken);
      return json.data.refreshToken.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
};
```

En `buildClient`, añadir errorLink antes de retornar:

```ts
const errorLink = onError(({ graphQLErrors, operation, forward }) => {
  if (!graphQLErrors) return;
  const unauth = graphQLErrors.find(
    (e) => e.extensions?.code === "UNAUTHENTICATED",
  );
  if (!unauth) return;

  return new Observable((observer) => {
    performRefresh().then((newToken) => {
      if (!newToken) {
        DeviceEventEmitter.emit("session-expired");
        observer.error(new Error("Session expired"));
        return;
      }
      const oldHeaders = operation.getContext().headers ?? {};
      operation.setContext({
        headers: { ...oldHeaders, authorization: `Bearer ${newToken}` },
      });
      const sub = forward(operation).subscribe({
        next: observer.next.bind(observer),
        error: observer.error.bind(observer),
        complete: observer.complete.bind(observer),
      });
      return () => sub.unsubscribe();
    });
  });
});

return new ApolloClient({
  cache,
  link: from([errorLink, authLink, httpLink]),
  // ... rest same
});
```

Importar `Observable` desde `@apollo/client`:

```ts
import { ApolloClient, ApolloProvider, HttpLink, InMemoryCache, Observable, from } from "@apollo/client";
```

- [ ] **Step 4: Type check**

```powershell
yarn tsc --noEmit
```

Expected: clean.

- [ ] **Step 5: Commit**

```powershell
git add src
git commit -m "feat(apollo): errorLink with singleton refresh + session-expired event"
```

---

## Phase 2 — Auth flow

### Task 10: GraphQL documents para auth

**Files:**
- Create: `app-mobile/src/graphql/auth/LoginMutation.graphql`
- Create: `app-mobile/src/graphql/auth/RegisterMutation.graphql`
- Create: `app-mobile/src/graphql/auth/LogoutMutation.graphql`
- Create: `app-mobile/src/graphql/auth/ChangePasswordMutation.graphql`
- Create: `app-mobile/src/graphql/users/GetMe.graphql`
- Create: `app-mobile/src/graphql/users/GetMyConfig.graphql`
- Delete: `app-mobile/src/graphql/auth/GetMe.placeholder.graphql`

- [ ] **Step 1: Borrar el placeholder**

```powershell
del src\graphql\auth\GetMe.placeholder.graphql
```

- [ ] **Step 2: LoginMutation**

Create `src/graphql/auth/LoginMutation.graphql`:

```graphql
mutation LoginMutation($input: LoginInput!) {
  login(input: $input) {
    accessToken
    refreshToken
    user {
      uuid
      email
      firstName
      lastName
      currency
      avatarUrl
    }
  }
}
```

- [ ] **Step 3: RegisterMutation**

Create `src/graphql/auth/RegisterMutation.graphql`:

```graphql
mutation RegisterMutation($input: RegisterInput!) {
  register(input: $input) {
    accessToken
    refreshToken
    user {
      uuid
      email
      firstName
      lastName
      currency
      avatarUrl
    }
  }
}
```

- [ ] **Step 4: LogoutMutation**

Create `src/graphql/auth/LogoutMutation.graphql`:

```graphql
mutation LogoutMutation {
  logout {
    status
    message
  }
}
```

- [ ] **Step 5: ChangePasswordMutation**

Create `src/graphql/auth/ChangePasswordMutation.graphql`:

```graphql
mutation ChangePasswordMutation($input: ChangePasswordInput!) {
  changePassword(input: $input) {
    status
    message
  }
}
```

- [ ] **Step 6: GetMe + GetMyConfig**

```powershell
mkdir src\graphql\users
```

Create `src/graphql/users/GetMe.graphql`:

```graphql
query GetMe {
  me {
    uuid
    email
    firstName
    lastName
    currency
    avatarUrl
  }
}
```

Create `src/graphql/users/GetMyConfig.graphql`:

```graphql
query GetMyConfig {
  myConfig {
    uuid
    themeMode
    accentColor
    sidebarColor
    buttonColor
    backgroundColor
    cardStyle
    language
    appMode
    isBiometricEnabled
    remindersEnabled
    reminderTime
    hasSeenOnboarding
  }
}
```

- [ ] **Step 7: Regenerar codegen**

```powershell
yarn codegen
```

Expected: hooks `useLoginMutation`, `useRegisterMutation`, `useLogoutMutation`, `useChangePasswordMutation`, `useGetMeQuery`, `useGetMyConfigQuery` disponibles.

- [ ] **Step 8: Commit**

```powershell
git add src/graphql
git commit -m "feat(graphql): auth documents (login/register/logout/changePassword/me/myConfig)"
```

### Task 11: LoginScreen y RegisterScreen

**Files:**
- Create: `app-mobile/src/features/auth/LoginScreen.tsx`
- Create: `app-mobile/src/features/auth/RegisterScreen.tsx`
- Create: `app-mobile/src/features/auth/useAuth.ts`

- [ ] **Step 1: useAuth hook**

```powershell
mkdir src\features\auth
```

Create `app-mobile/src/features/auth/useAuth.ts`:

```ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useApolloClient } from "@apollo/client";
import { useCallback } from "react";
import { DeviceEventEmitter } from "react-native";

import {
  useLoginMutationMutation,
  useLogoutMutationMutation,
  useRegisterMutationMutation,
  type RegisterInput,
} from "@/graphql/generated/schema";
import { authStorage } from "@/lib/auth-storage";

const LEGACY_STORE_KEY = "golspay-storage";

export const useAuth = () => {
  const apollo = useApolloClient();
  const [loginMutation] = useLoginMutationMutation();
  const [registerMutation] = useRegisterMutationMutation();
  const [logoutMutation] = useLogoutMutationMutation();

  const wipeLocal = useCallback(async () => {
    await AsyncStorage.removeItem(LEGACY_STORE_KEY);
    await apollo.clearStore();
  }, [apollo]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await loginMutation({ variables: { input: { email, password } } });
      if (res.errors || !res.data) {
        throw new Error(res.errors?.[0]?.message ?? "Login failed");
      }
      await authStorage.setAccessToken(res.data.login.accessToken);
      await authStorage.setRefreshToken(res.data.login.refreshToken);
      await wipeLocal();
      DeviceEventEmitter.emit("session-changed");
      return res.data.login.user;
    },
    [loginMutation, wipeLocal],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const res = await registerMutation({ variables: { input } });
      if (res.errors || !res.data) {
        throw new Error(res.errors?.[0]?.message ?? "Register failed");
      }
      await authStorage.setAccessToken(res.data.register.accessToken);
      await authStorage.setRefreshToken(res.data.register.refreshToken);
      await wipeLocal();
      DeviceEventEmitter.emit("session-changed");
      return res.data.register.user;
    },
    [registerMutation, wipeLocal],
  );

  const logout = useCallback(async () => {
    try {
      await logoutMutation();
    } catch {
      // ignore — local logout always happens
    }
    await authStorage.clear();
    await apollo.clearStore();
    DeviceEventEmitter.emit("session-changed");
  }, [apollo, logoutMutation]);

  return { login, register, logout };
};
```

- [ ] **Step 2: LoginScreen**

Create `app-mobile/src/features/auth/LoginScreen.tsx`:

```tsx
import { zodResolver } from "@hookform/resolvers/zod";
import React, { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import Toast from "react-native-toast-message";
import { z } from "zod";

import { useAuth } from "./useAuth";

const LoginSchema = z.object({
  email: z.string().email("Email inválido"),
  password: z.string().min(8, "Mínimo 8 caracteres"),
});

type LoginForm = z.infer<typeof LoginSchema>;

interface Props {
  onSwitchToRegister: () => void;
}

export const LoginScreen: React.FC<Props> = ({ onSwitchToRegister }) => {
  const { login } = useAuth();
  const [busy, setBusy] = useState(false);
  const { control, handleSubmit, formState: { errors } } = useForm<LoginForm>({
    resolver: zodResolver(LoginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (data: LoginForm) => {
    setBusy(true);
    try {
      await login(data.email, data.password);
    } catch (err) {
      Toast.show({ type: "error", text1: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, padding: 24, justifyContent: "center", gap: 16 }}>
      <Text style={{ fontSize: 28, fontWeight: "700", marginBottom: 16 }}>Iniciar sesión</Text>

      <Controller
        control={control}
        name="email"
        render={({ field: { onChange, value } }) => (
          <View>
            <TextInput
              placeholder="Email"
              autoCapitalize="none"
              keyboardType="email-address"
              value={value}
              onChangeText={onChange}
              style={{ borderWidth: 1, borderColor: "#ccc", padding: 12, borderRadius: 8 }}
            />
            {errors.email ? <Text style={{ color: "red" }}>{errors.email.message}</Text> : null}
          </View>
        )}
      />

      <Controller
        control={control}
        name="password"
        render={({ field: { onChange, value } }) => (
          <View>
            <TextInput
              placeholder="Contraseña"
              secureTextEntry
              value={value}
              onChangeText={onChange}
              style={{ borderWidth: 1, borderColor: "#ccc", padding: 12, borderRadius: 8 }}
            />
            {errors.password ? <Text style={{ color: "red" }}>{errors.password.message}</Text> : null}
          </View>
        )}
      />

      <Pressable
        onPress={handleSubmit(onSubmit)}
        disabled={busy}
        style={{ backgroundColor: "#143d2c", padding: 14, borderRadius: 8, alignItems: "center" }}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "600" }}>Entrar</Text>}
      </Pressable>

      <Pressable onPress={onSwitchToRegister}>
        <Text style={{ color: "#143d2c", textAlign: "center" }}>¿No tienes cuenta? Regístrate</Text>
      </Pressable>
    </View>
  );
};
```

- [ ] **Step 3: RegisterScreen**

Create `app-mobile/src/features/auth/RegisterScreen.tsx`:

```tsx
import { zodResolver } from "@hookform/resolvers/zod";
import React, { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import Toast from "react-native-toast-message";
import { z } from "zod";

import { Currency } from "@/graphql/generated/schema";

import { useAuth } from "./useAuth";

const RegisterSchema = z.object({
  email: z.string().email("Email inválido"),
  password: z.string().min(8, "Mínimo 8 caracteres"),
  firstName: z.string().min(1, "Requerido"),
  lastName: z.string().default(""),
});

type RegisterForm = z.infer<typeof RegisterSchema>;

interface Props {
  onSwitchToLogin: () => void;
}

export const RegisterScreen: React.FC<Props> = ({ onSwitchToLogin }) => {
  const { register } = useAuth();
  const [busy, setBusy] = useState(false);
  const { control, handleSubmit, formState: { errors } } = useForm<RegisterForm>({
    resolver: zodResolver(RegisterSchema),
    defaultValues: { email: "", password: "", firstName: "", lastName: "" },
  });

  const onSubmit = async (data: RegisterForm) => {
    setBusy(true);
    try {
      await register({ ...data, currency: Currency.Usd });
    } catch (err) {
      Toast.show({ type: "error", text1: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, padding: 24, justifyContent: "center", gap: 12 }}>
      <Text style={{ fontSize: 28, fontWeight: "700", marginBottom: 16 }}>Crear cuenta</Text>

      <Controller
        control={control}
        name="firstName"
        render={({ field }) => (
          <View>
            <TextInput
              placeholder="Nombre"
              value={field.value}
              onChangeText={field.onChange}
              style={{ borderWidth: 1, borderColor: "#ccc", padding: 12, borderRadius: 8 }}
            />
            {errors.firstName ? <Text style={{ color: "red" }}>{errors.firstName.message}</Text> : null}
          </View>
        )}
      />

      <Controller
        control={control}
        name="lastName"
        render={({ field }) => (
          <TextInput
            placeholder="Apellido (opcional)"
            value={field.value}
            onChangeText={field.onChange}
            style={{ borderWidth: 1, borderColor: "#ccc", padding: 12, borderRadius: 8 }}
          />
        )}
      />

      <Controller
        control={control}
        name="email"
        render={({ field }) => (
          <View>
            <TextInput
              placeholder="Email"
              autoCapitalize="none"
              keyboardType="email-address"
              value={field.value}
              onChangeText={field.onChange}
              style={{ borderWidth: 1, borderColor: "#ccc", padding: 12, borderRadius: 8 }}
            />
            {errors.email ? <Text style={{ color: "red" }}>{errors.email.message}</Text> : null}
          </View>
        )}
      />

      <Controller
        control={control}
        name="password"
        render={({ field }) => (
          <View>
            <TextInput
              placeholder="Contraseña (mín 8)"
              secureTextEntry
              value={field.value}
              onChangeText={field.onChange}
              style={{ borderWidth: 1, borderColor: "#ccc", padding: 12, borderRadius: 8 }}
            />
            {errors.password ? <Text style={{ color: "red" }}>{errors.password.message}</Text> : null}
          </View>
        )}
      />

      <Pressable
        onPress={handleSubmit(onSubmit)}
        disabled={busy}
        style={{ backgroundColor: "#143d2c", padding: 14, borderRadius: 8, alignItems: "center" }}
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontWeight: "600" }}>Crear cuenta</Text>}
      </Pressable>

      <Pressable onPress={onSwitchToLogin}>
        <Text style={{ color: "#143d2c", textAlign: "center" }}>¿Ya tienes cuenta? Inicia sesión</Text>
      </Pressable>
    </View>
  );
};
```

- [ ] **Step 4: Type check**

```powershell
yarn tsc --noEmit
```

Expected: clean (puede pedir importar tipo Currency desde codegen).

- [ ] **Step 5: Commit**

```powershell
git add src/features/auth
git commit -m "feat(auth): Login + Register screens with useAuth hook"
```

### Task 12: AuthGate + integración en App.tsx

**Files:**
- Create: `app-mobile/src/features/auth/AuthGate.tsx`
- Modify: `app-mobile/App.tsx`

- [ ] **Step 1: AuthGate**

Create `app-mobile/src/features/auth/AuthGate.tsx`:

```tsx
import React, { useEffect, useState } from "react";
import { DeviceEventEmitter, View } from "react-native";

import { authStorage } from "@/lib/auth-storage";

import { LoginScreen } from "./LoginScreen";
import { RegisterScreen } from "./RegisterScreen";

type Mode = "login" | "register";

interface Props {
  children: React.ReactNode;
}

export const AuthGate: React.FC<Props> = ({ children }) => {
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [mode, setMode] = useState<Mode>("login");

  const refresh = async () => {
    const token = await authStorage.getAccessToken();
    setHasSession(Boolean(token));
  };

  useEffect(() => {
    refresh();
    const sub1 = DeviceEventEmitter.addListener("session-changed", refresh);
    const sub2 = DeviceEventEmitter.addListener("session-expired", refresh);
    return () => {
      sub1.remove();
      sub2.remove();
    };
  }, []);

  if (hasSession === null) {
    return <View style={{ flex: 1, backgroundColor: "#fff" }} />;
  }

  if (!hasSession) {
    return mode === "login" ? (
      <LoginScreen onSwitchToRegister={() => setMode("register")} />
    ) : (
      <RegisterScreen onSwitchToLogin={() => setMode("login")} />
    );
  }

  return <>{children}</>;
};
```

- [ ] **Step 2: Wrap App.tsx con ApolloWrapper + AuthGate**

Edit `app-mobile/App.tsx`. Localizar el árbol de componentes (después de los providers existentes de tema/biométrico) y wrapped así:

```tsx
import { ApolloWrapper } from "@/lib/apollo";
import { AuthGate } from "@/features/auth/AuthGate";

// Dentro del return de App:
return (
  <ApolloWrapper>
    <AuthGate>
      {/* árbol existente: SplashScreen, biometric lock, OnboardingScreen, NavigationContainer */}
    </AuthGate>
  </ApolloWrapper>
);
```

(El reorden exacto depende del JSX actual — el AuthGate va dentro de ApolloWrapper porque usa hooks Apollo, y envuelve el resto del flujo existente.)

- [ ] **Step 3: Type check + smoke manual**

```powershell
yarn tsc --noEmit
yarn start
```

Smoke test manual:
- App arranca, muestra login (porque SecureStore vacío)
- Crear cuenta → entra a la app
- Cerrar app, abrir de nuevo → ya está dentro (token persistido)

- [ ] **Step 4: Commit**

```powershell
git add src/features/auth App.tsx
git commit -m "feat(auth): AuthGate + integration in App.tsx"
```

---

## Phase 3 — Types refactor

### Task 13: Refactor `src/types/index.ts` — rename id→uuid + enums MAYUSCULAS

**Files:**
- Modify: `app-mobile/src/types/index.ts`
- Modify: many files (refactor cascade via tsc)

- [ ] **Step 1: Reemplazar tipos en `src/types/index.ts`**

Edit `app-mobile/src/types/index.ts`. Reemplazar el archivo entero por una versión slim que solo contenga lo que no viene del codegen (los enums se importan del schema generado):

```ts
export * from "@/types/navigation";

import type {
  Currency as GqlCurrency,
  GoalStatus as GqlGoalStatus,
  GoalCategory as GqlGoalCategory,
  TransactionType as GqlTransactionType,
  ExpenseCategory as GqlExpenseCategory,
  IncomeCategory as GqlIncomeCategory,
  ThemeMode as GqlThemeMode,
  AppMode as GqlAppMode,
  AppLanguage as GqlAppLanguage,
  CardStyle as GqlCardStyle,
} from "@/graphql/generated/schema";

export type Currency = GqlCurrency;
export type GoalStatus = GqlGoalStatus;
export type GoalCategory = GqlGoalCategory;
export type TransactionType = GqlTransactionType;
export type ExpenseCategory = GqlExpenseCategory;
export type IncomeCategory = GqlIncomeCategory;
export type ThemeMode = GqlThemeMode;
export type AppMode = GqlAppMode;
export type AppLanguage = GqlAppLanguage;
export type CardStyle = GqlCardStyle;

// Legacy widget shape (mantener para Android widget)
export interface MonthState {
  monthKey: string;
  skippedExpenseIds: string[];
  paidExpenseIds: string[];
}

export interface MonthIncomeState {
  monthKey: string;
  skippedIncomeIds: string[];
  receivedIncomeIds: string[];
}
```

(Los tipos `User`, `Goal`, `Transaction`, `FixedExpense`, `Income`, `AppTheme`, `StoreState` se borran de aquí — vienen del codegen o se redefinen en el store slim en Task 21.)

- [ ] **Step 2: Run tsc para ver qué rompe**

```powershell
yarn tsc --noEmit
```

Expected: muchos errores en componentes/screens (referencias a `goal.id`, `"deposit"`, etc.).

- [ ] **Step 3: Fix incremental — enum usages**

Usar buscar/reemplazar global (con cuidado, una expresión a la vez):

- `"deposit"` → `TransactionType.Deposit` (importado de codegen) o `"DEPOSIT"` directo
- `"withdrawal"` → `"WITHDRAWAL"`
- `"pending"` en contexto de GoalStatus → `"PENDING"`
- `"in_progress"` → `"IN_PROGRESS"`
- `"completed"` → `"COMPLETED"`
- `"housing"` → `"HOUSING"`, etc. para todas las ExpenseCategory
- `"salary"` → `"SALARY"`, etc. para todas las IncomeCategory
- `"light"` → `"LIGHT"`, `"dark"` → `"DARK"`
- `"goals"` → `"GOALS"`, `"finance"` → `"FINANCE"`
- `"es"` → `"ES"`, `"en"` → `"EN"`
- `"modern"` → `"MODERN"`, etc. para CardStyle

Solo cambiar strings que sean valores enum, no labels UI.

- [ ] **Step 4: Fix incremental — `.id` → `.uuid` en domain entities**

Para Goal, Transaction, FixedExpense, Income, UserAchievement:
- `goal.id` → `goal.uuid`
- `transaction.id`, `transaction.goalId` → `transaction.uuid`, `transaction.goalUuid`
- `expense.id` → `expense.uuid`
- `income.id` → `income.uuid`

Variables locales `const id = ...` que vienen de UI (params, state IDs) NO cambian.

- [ ] **Step 5: Iterar hasta `yarn tsc --noEmit` PASS**

Repetir step 3-4 hasta que pase. Cada fix debería ser mecánico.

- [ ] **Step 6: Commit**

```powershell
git add .
git commit -m "refactor(types): rename id->uuid + enums to MAYUSCULAS to match backend"
```

---

## Phase 4 — Adapters

### Task 14: Adapters para legacy shapes

**Files:**
- Create: `app-mobile/src/lib/adapters/month-status-to-monthstate.ts`
- Create: `app-mobile/src/lib/adapters/user-achievements.ts`
- Create: `app-mobile/src/lib/adapters/users-config-to-app-shape.ts`

- [ ] **Step 1: month-status-to-monthstate**

```powershell
mkdir src\lib\adapters
```

Create `app-mobile/src/lib/adapters/month-status-to-monthstate.ts`:

```ts
import type {
  MonthExpenseStatusEntity,
  MonthIncomeStatusEntity,
} from "@/graphql/generated/schema";
import type { MonthIncomeState, MonthState } from "@/types";

export const adaptToMonthState = (
  rows: MonthExpenseStatusEntity[],
  monthKey: string,
): MonthState => ({
  monthKey,
  paidExpenseIds: rows
    .filter((r) => r.status === "PAID")
    .map((r) => r.expenseUuid),
  skippedExpenseIds: rows
    .filter((r) => r.status === "SKIPPED")
    .map((r) => r.expenseUuid),
});

export const adaptToMonthIncomeState = (
  rows: MonthIncomeStatusEntity[],
  monthKey: string,
): MonthIncomeState => ({
  monthKey,
  receivedIncomeIds: rows
    .filter((r) => r.status === "RECEIVED")
    .map((r) => r.incomeUuid),
  skippedIncomeIds: rows
    .filter((r) => r.status === "SKIPPED")
    .map((r) => r.incomeUuid),
});
```

- [ ] **Step 2: user-achievements**

Create `app-mobile/src/lib/adapters/user-achievements.ts`:

```ts
import type { UserAchievement } from "@/graphql/generated/schema";

export const adaptAchievementsToIds = (rows: UserAchievement[]): string[] =>
  rows.map((r) => r.achievement.code);
```

- [ ] **Step 3: users-config-to-app-shape**

Create `app-mobile/src/lib/adapters/users-config-to-app-shape.ts`:

```ts
import type { UsersConfig } from "@/graphql/generated/schema";

export interface AppShape {
  theme: {
    accentColor: string;
    sidebarColor: string;
    buttonColor: string;
    backgroundColor: string;
    cardStyle: UsersConfig["cardStyle"];
  };
  themeMode: UsersConfig["themeMode"];
  appMode: UsersConfig["appMode"];
  language: UsersConfig["language"];
  isBiometricEnabled: boolean;
  remindersEnabled: boolean;
  reminderTime: string;
  hasSeenOnboarding: boolean;
}

export const adaptConfig = (c: UsersConfig): AppShape => ({
  theme: {
    accentColor: c.accentColor,
    sidebarColor: c.sidebarColor,
    buttonColor: c.buttonColor,
    backgroundColor: c.backgroundColor,
    cardStyle: c.cardStyle,
  },
  themeMode: c.themeMode,
  appMode: c.appMode,
  language: c.language,
  isBiometricEnabled: c.isBiometricEnabled,
  remindersEnabled: c.remindersEnabled,
  reminderTime: c.reminderTime,
  hasSeenOnboarding: c.hasSeenOnboarding,
});
```

- [ ] **Step 4: Type check**

```powershell
yarn tsc --noEmit
```

- [ ] **Step 5: Commit**

```powershell
git add src/lib/adapters
git commit -m "feat(adapters): month-status, user-achievements, users-config"
```

---

## Phase 5 — GraphQL documents + screen migration

### Task 15: GraphQL documents para Goals + Transactions

**Files:**
- Create: `app-mobile/src/graphql/goals/*.graphql` (6 files)
- Create: `app-mobile/src/graphql/transactions/*.graphql` (3 files)

- [ ] **Step 1: Crear directorios**

```powershell
mkdir src\graphql\goals
mkdir src\graphql\transactions
```

- [ ] **Step 2: Goals queries + mutations**

Create `src/graphql/goals/GetGoals.graphql`:

```graphql
query GetGoals($filter: GoalFilter) {
  goals(filter: $filter) {
    uuid
    name
    targetAmount
    currentAmount
    imageUrl
    productLink
    status
    targetDate
    category
    createdAt
    updatedAt
  }
}
```

Create `src/graphql/goals/GetGoal.graphql`:

```graphql
query GetGoal($uuid: ID!) {
  goal(uuid: $uuid) {
    uuid
    name
    targetAmount
    currentAmount
    imageUrl
    productLink
    status
    targetDate
    category
    createdAt
    updatedAt
  }
}
```

Create `src/graphql/goals/CreateGoalMutation.graphql`:

```graphql
mutation CreateGoalMutation($input: CreateGoalInput!) {
  createGoal(input: $input) {
    uuid
    name
    targetAmount
    currentAmount
    imageUrl
    productLink
    status
    targetDate
    category
    createdAt
    updatedAt
  }
}
```

Create `src/graphql/goals/UpdateGoalMutation.graphql`:

```graphql
mutation UpdateGoalMutation($uuid: ID!, $input: UpdateGoalInput!) {
  updateGoal(uuid: $uuid, input: $input) {
    uuid
    name
    targetAmount
    currentAmount
    imageUrl
    productLink
    status
    targetDate
    category
    updatedAt
  }
}
```

Create `src/graphql/goals/DeleteGoalMutation.graphql`:

```graphql
mutation DeleteGoalMutation($uuid: ID!) {
  deleteGoal(uuid: $uuid) {
    status
    uuid
  }
}
```

- [ ] **Step 3: Transactions queries + mutations**

Create `src/graphql/transactions/GetTransactions.graphql`:

```graphql
query GetTransactions($goalUuid: ID) {
  transactions(goalUuid: $goalUuid) {
    uuid
    goalUuid
    amount
    type
    note
    photoUrl
    createdAt
  }
}
```

Create `src/graphql/transactions/AddTransactionMutation.graphql`:

```graphql
mutation AddTransactionMutation($input: AddTransactionInput!) {
  addTransaction(input: $input) {
    uuid
    goalUuid
    amount
    type
    note
    photoUrl
    createdAt
  }
}
```

Create `src/graphql/transactions/DeleteTransactionMutation.graphql`:

```graphql
mutation DeleteTransactionMutation($uuid: ID!) {
  deleteTransaction(uuid: $uuid) {
    status
    uuid
  }
}
```

- [ ] **Step 4: Codegen**

```powershell
yarn codegen
```

- [ ] **Step 5: Commit**

```powershell
git add src/graphql
git commit -m "feat(graphql): goals + transactions documents"
```

### Task 16: Migrar pantalla Inicio + pantalla Metas a hooks Apollo

**Files:**
- Modify: `app-mobile/src/screens/HomeScreen.tsx` (o nombre actual)
- Modify: `app-mobile/src/screens/GoalsScreen.tsx`
- Modify: `app-mobile/src/screens/GoalDetailScreen.tsx`

> **Nota para implementador**: este task es de migración 1-a-1 — los componentes existentes leen del store Zustand; hay que reemplazar `useStore()` por hooks Apollo. La UI permanece igual. Por cada llamada al store, identificar si es lectura (→ `useGetGoalsQuery`) o escritura (→ `useCreateGoalMutation`, etc.).

- [ ] **Step 1: Identificar todos los usos del store en HomeScreen**

```powershell
grep -n "useStore" src\screens\HomeScreen.tsx
```

Para cada uso, mapear:
- `useStore(s => s.goals)` → `useGetGoalsQuery()` → `data?.goals ?? []`
- `useStore(s => s.transactions)` → `useGetTransactionsQuery()` → `data?.transactions ?? []`
- `useStore(s => s.addGoal)` → `useCreateGoalMutation()`
- `useStore(s => s.addTransaction)` → `useAddTransactionMutation()`

- [ ] **Step 2: Reemplazar lecturas en HomeScreen**

Edit `app-mobile/src/screens/HomeScreen.tsx`. Ejemplo de cambio:

Antes:
```ts
const goals = useStore((s) => s.goals);
```

Después:
```ts
import { useGetGoalsQuery } from "@/graphql/generated/schema";

const { data } = useGetGoalsQuery();
const goals = data?.goals ?? [];
```

- [ ] **Step 3: Reemplazar mutations en HomeScreen**

Antes:
```ts
const addGoal = useStore((s) => s.addGoal);
// usage: addGoal({ name, targetAmount, ... })
```

Después:
```ts
import { useCreateGoalMutationMutation, GetGoalsDocument } from "@/graphql/generated/schema";

const [createGoal] = useCreateGoalMutationMutation({
  refetchQueries: [{ query: GetGoalsDocument }],
});
// usage:
await createGoal({ variables: { input: { name, targetAmount, ... } } });
```

- [ ] **Step 4: Idem para GoalsScreen y GoalDetailScreen**

Aplicar el mismo patrón a esas pantallas. Para `deleteGoal`:

```ts
const [deleteGoal] = useDeleteGoalMutationMutation({
  update: (cache, { data }) => {
    if (data?.deleteGoal.status === "ok" && data.deleteGoal.uuid) {
      cache.evict({ id: cache.identify({ __typename: "Goal", uuid: data.deleteGoal.uuid }) });
      cache.gc();
    }
  },
});
```

Para `addTransaction`, debe refetchear `goals` (porque updatea `currentAmount`):

```ts
const [addTx] = useAddTransactionMutationMutation({
  refetchQueries: [{ query: GetGoalsDocument }, { query: GetTransactionsDocument }],
});
```

- [ ] **Step 5: Type check + smoke manual**

```powershell
yarn tsc --noEmit
yarn start
```

En el emulator Android: crear meta → hacer depósito → verificar que se refleja en pantalla sin recargar.

- [ ] **Step 6: Commit**

```powershell
git add src/screens
git commit -m "feat(screens): migrate Home + Goals + GoalDetail to Apollo hooks"
```

### Task 17: GraphQL documents + pantalla Finanzas

**Files:**
- Create: `app-mobile/src/graphql/finance/*.graphql` (12 files)
- Modify: `app-mobile/src/screens/FinanceScreen.tsx` (o similar — gastos/ingresos/calendario)

- [ ] **Step 1: Crear docs de fixed-expenses**

```powershell
mkdir src\graphql\finance
```

Create `src/graphql/finance/GetFixedExpenses.graphql`:

```graphql
query GetFixedExpenses {
  fixedExpenses {
    uuid
    name
    amount
    dueDay
    category
    notes
    notifyEnabled
    createdAt
    updatedAt
  }
}
```

Create `src/graphql/finance/CreateFixedExpenseMutation.graphql`:

```graphql
mutation CreateFixedExpenseMutation($input: CreateFixedExpenseInput!) {
  createFixedExpense(input: $input) {
    uuid
    name
    amount
    dueDay
    category
    notes
    notifyEnabled
    createdAt
    updatedAt
  }
}
```

Create `src/graphql/finance/UpdateFixedExpenseMutation.graphql`:

```graphql
mutation UpdateFixedExpenseMutation($uuid: ID!, $input: UpdateFixedExpenseInput!) {
  updateFixedExpense(uuid: $uuid, input: $input) {
    uuid
    name
    amount
    dueDay
    category
    notes
    notifyEnabled
    updatedAt
  }
}
```

Create `src/graphql/finance/DeleteFixedExpenseMutation.graphql`:

```graphql
mutation DeleteFixedExpenseMutation($uuid: ID!) {
  deleteFixedExpense(uuid: $uuid) {
    status
    uuid
  }
}
```

- [ ] **Step 2: Crear docs de incomes**

Create `src/graphql/finance/GetIncomes.graphql`:

```graphql
query GetIncomes {
  incomes {
    uuid
    name
    amount
    receiveDay
    category
    notes
    notifyEnabled
    createdAt
    updatedAt
  }
}
```

Create `src/graphql/finance/CreateIncomeMutation.graphql`:

```graphql
mutation CreateIncomeMutation($input: CreateIncomeInput!) {
  createIncome(input: $input) {
    uuid
    name
    amount
    receiveDay
    category
    notes
    notifyEnabled
    createdAt
    updatedAt
  }
}
```

Create `src/graphql/finance/UpdateIncomeMutation.graphql`:

```graphql
mutation UpdateIncomeMutation($uuid: ID!, $input: UpdateIncomeInput!) {
  updateIncome(uuid: $uuid, input: $input) {
    uuid
    name
    amount
    receiveDay
    category
    notes
    notifyEnabled
    updatedAt
  }
}
```

Create `src/graphql/finance/DeleteIncomeMutation.graphql`:

```graphql
mutation DeleteIncomeMutation($uuid: ID!) {
  deleteIncome(uuid: $uuid) {
    status
    uuid
  }
}
```

- [ ] **Step 3: Month status docs**

Create `src/graphql/finance/GetMonthExpenseStatuses.graphql`:

```graphql
query GetMonthExpenseStatuses($monthKey: String!) {
  monthExpenseStatuses(monthKey: $monthKey) {
    uuid
    expenseUuid
    monthKey
    status
    paidAt
    updatedAt
  }
}
```

Create `src/graphql/finance/SetExpenseStatusMutation.graphql`:

```graphql
mutation SetExpenseStatusMutation($expenseUuid: ID!, $monthKey: String!, $status: ExpenseMonthStatus!) {
  setExpenseStatus(expenseUuid: $expenseUuid, monthKey: $monthKey, status: $status) {
    uuid
    expenseUuid
    monthKey
    status
    paidAt
    updatedAt
  }
}
```

Create `src/graphql/finance/GetMonthIncomeStatuses.graphql`:

```graphql
query GetMonthIncomeStatuses($monthKey: String!) {
  monthIncomeStatuses(monthKey: $monthKey) {
    uuid
    incomeUuid
    monthKey
    status
    receivedAt
    updatedAt
  }
}
```

Create `src/graphql/finance/SetIncomeStatusMutation.graphql`:

```graphql
mutation SetIncomeStatusMutation($incomeUuid: ID!, $monthKey: String!, $status: IncomeMonthStatus!) {
  setIncomeStatus(incomeUuid: $incomeUuid, monthKey: $monthKey, status: $status) {
    uuid
    incomeUuid
    monthKey
    status
    receivedAt
    updatedAt
  }
}
```

- [ ] **Step 4: Codegen**

```powershell
yarn codegen
```

- [ ] **Step 5: Migrar FinanceScreen**

Edit la pantalla de finanzas. Reemplazar:
- `useStore(s => s.fixedExpenses)` → `useGetFixedExpensesQuery()`
- `useStore(s => s.incomes)` → `useGetIncomesQuery()`
- `useStore(s => s.monthStates[monthKey])` → `useGetMonthExpenseStatusesQuery({ variables: { monthKey } })` + `adaptToMonthState(data, monthKey)`
- `useStore(s => s.monthIncomeStates[monthKey])` → análogo
- `addFixedExpense/updateFixedExpense/deleteFixedExpense` → mutations Apollo
- `toggleExpensePaid/toggleExpenseSkip` → `useSetExpenseStatusMutationMutation` con status `"PAID"`, `"PENDING"`, `"SKIPPED"`
- `toggleIncomeReceived/toggleIncomeSkip` → `useSetIncomeStatusMutationMutation`

Para cada mutation usar `refetchQueries` o `update` para refrescar la lista.

- [ ] **Step 6: Type check + smoke manual**

```powershell
yarn tsc --noEmit
yarn start
```

En el emulator: crear expense → marcar como paid → ver que se actualiza.

- [ ] **Step 7: Commit**

```powershell
git add src/graphql src/screens
git commit -m "feat(screens): migrate Finance (expenses+incomes+month-status) to Apollo"
```

### Task 18: GraphQL docs + pantalla Historial

**Files:**
- Create: `app-mobile/src/graphql/history/HistoryGoals.graphql`
- Create: `app-mobile/src/graphql/history/HistoryFinance.graphql`
- Modify: `app-mobile/src/screens/HistoryScreen.tsx`

- [ ] **Step 1: Crear docs**

```powershell
mkdir src\graphql\history
```

Create `src/graphql/history/HistoryGoals.graphql`:

```graphql
query HistoryGoals($filter: HistoryGoalsFilter, $pagination: CursorPaginationInput) {
  historyGoals(filter: $filter, pagination: $pagination) {
    nodes {
      uuid
      action
      occurredAt
      goalId
      goalName
      amount
      transactionId
      metadata
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
```

Create `src/graphql/history/HistoryFinance.graphql`:

```graphql
query HistoryFinance($filter: HistoryFinanceFilter, $pagination: CursorPaginationInput) {
  historyFinance(filter: $filter, pagination: $pagination) {
    nodes {
      uuid
      action
      occurredAt
      entityId
      entityName
      amount
      monthKey
      metadata
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
```

- [ ] **Step 2: Codegen + migrar pantalla**

```powershell
yarn codegen
```

Edit HistoryScreen para usar `useHistoryGoalsQuery` + `useHistoryFinanceQuery`. Implementar paginación con `fetchMore`:

```ts
const { data, fetchMore } = useHistoryGoalsQuery({
  variables: { pagination: { first: 20 } },
});

const loadMore = () => {
  if (!data?.historyGoals.pageInfo.hasNextPage) return;
  fetchMore({
    variables: {
      pagination: { first: 20, after: data.historyGoals.pageInfo.endCursor },
    },
    updateQuery: (prev, { fetchMoreResult }) => ({
      historyGoals: {
        ...fetchMoreResult.historyGoals,
        nodes: [...prev.historyGoals.nodes, ...fetchMoreResult.historyGoals.nodes],
      },
    }),
  });
};
```

- [ ] **Step 3: Commit**

```powershell
git add src/graphql src/screens
git commit -m "feat(screens): migrate History to Apollo with cursor pagination"
```

### Task 19: GraphQL docs + pantalla Analíticas

**Files:**
- Create: `app-mobile/src/graphql/analytics/*.graphql` (4 files)
- Modify: `app-mobile/src/screens/AnalyticsScreen.tsx`

- [ ] **Step 1: Crear docs**

```powershell
mkdir src\graphql\analytics
```

Create `src/graphql/analytics/AnalyticsGoals.graphql`:

```graphql
query AnalyticsGoals($yearMonth: String) {
  analyticsGoals(yearMonth: $yearMonth) {
    uuid
    yearMonth
    totalDeposits
    totalWithdrawals
    netSavings
    goalsCreated
    goalsCompleted
    activeGoals
    topCategory
    updatedAt
  }
}
```

Create `src/graphql/analytics/AnalyticsGoalsRange.graphql`:

```graphql
query AnalyticsGoalsRange($from: String!, $to: String!) {
  analyticsGoalsRange(from: $from, to: $to) {
    uuid
    yearMonth
    totalDeposits
    totalWithdrawals
    netSavings
    goalsCreated
    goalsCompleted
  }
}
```

Create `src/graphql/analytics/AnalyticsFinance.graphql`:

```graphql
query AnalyticsFinance($yearMonth: String) {
  analyticsFinance(yearMonth: $yearMonth) {
    uuid
    yearMonth
    totalExpensesPlanned
    totalExpensesPaid
    totalExpensesSkipped
    totalIncomesPlanned
    totalIncomesReceived
    netCashFlow
    expensesByCategory
    incomesByCategory
    updatedAt
  }
}
```

Create `src/graphql/analytics/AnalyticsFinanceRange.graphql`:

```graphql
query AnalyticsFinanceRange($from: String!, $to: String!) {
  analyticsFinanceRange(from: $from, to: $to) {
    uuid
    yearMonth
    totalExpensesPaid
    totalIncomesReceived
    netCashFlow
  }
}
```

- [ ] **Step 2: Codegen + migrar AnalyticsScreen**

```powershell
yarn codegen
```

En AnalyticsScreen reemplazar cálculos locales (que iteraban sobre `goals`/`transactions` del store) por las queries de analytics. Para charts mensuales usar `AnalyticsGoalsRange`/`AnalyticsFinanceRange` con un rango de 6 meses.

- [ ] **Step 3: Commit**

```powershell
git add src/graphql src/screens
git commit -m "feat(screens): migrate Analytics to backend aggregates"
```

### Task 20: GraphQL docs + pantalla Logros + pantalla Ajustes (theme/config)

**Files:**
- Create: `app-mobile/src/graphql/users/UpdateMeMutation.graphql`
- Create: `app-mobile/src/graphql/users/UpdateMyConfigMutation.graphql`
- Create: `app-mobile/src/graphql/achievements/GetMyAchievements.graphql`
- Create: `app-mobile/src/graphql/achievements/GetAchievements.graphql`
- Create: `app-mobile/src/graphql/achievements/UnlockAchievementMutation.graphql`
- Modify: `app-mobile/src/screens/AchievementsScreen.tsx`
- Modify: `app-mobile/src/screens/SettingsScreen.tsx`
- Modify: `app-mobile/src/screens/DesignScreen.tsx`

- [ ] **Step 1: Update mutations para User + UsersConfig**

Create `src/graphql/users/UpdateMeMutation.graphql`:

```graphql
mutation UpdateMeMutation($input: UpdateUserInput!) {
  updateMe(input: $input) {
    uuid
    firstName
    lastName
    currency
    avatarUrl
    updatedAt
  }
}
```

Create `src/graphql/users/UpdateMyConfigMutation.graphql`:

```graphql
mutation UpdateMyConfigMutation($input: UpdateUsersConfigInput!) {
  updateMyConfig(input: $input) {
    uuid
    themeMode
    accentColor
    sidebarColor
    buttonColor
    backgroundColor
    cardStyle
    language
    appMode
    isBiometricEnabled
    remindersEnabled
    reminderTime
    hasSeenOnboarding
    updatedAt
  }
}
```

- [ ] **Step 2: Achievements docs**

```powershell
mkdir src\graphql\achievements
```

Create `src/graphql/achievements/GetAchievements.graphql`:

```graphql
query GetAchievements {
  achievements {
    uuid
    code
    name
    description
    iconKey
    criteria
    isActive
  }
}
```

Create `src/graphql/achievements/GetMyAchievements.graphql`:

```graphql
query GetMyAchievements {
  myAchievements {
    uuid
    unlockedAt
    achievement {
      uuid
      code
      name
      description
      iconKey
    }
  }
}
```

Create `src/graphql/achievements/UnlockAchievementMutation.graphql`:

```graphql
mutation UnlockAchievementMutation($code: String!) {
  unlockAchievement(code: $code) {
    uuid
    unlockedAt
    achievement {
      uuid
      code
      name
      iconKey
    }
  }
}
```

- [ ] **Step 3: Codegen**

```powershell
yarn codegen
```

- [ ] **Step 4: Migrar AchievementsScreen**

Reemplazar `useStore(s => s.unlockedAchievementIds)` por `useGetMyAchievementsQuery()`. El catálogo viene de `useGetAchievementsQuery()`.

- [ ] **Step 5: Migrar SettingsScreen + DesignScreen**

Reemplazar `useStore(s => s.theme)`, `useStore(s => s.themeMode)`, etc. por `useGetMyConfigQuery()` + `useUpdateMyConfigMutationMutation()`.

Reemplazar `updateUser` → `useUpdateMeMutationMutation()`.

Cada cambio de tema/setting llama la mutation con un campo a la vez (ej. `{ accentColor: "#ff0000" }`) — Apollo cache actualiza automáticamente porque `UsersConfig` está en `typePolicies` con keyFields `uuid`.

- [ ] **Step 6: Commit**

```powershell
git add src/graphql src/screens
git commit -m "feat(screens): migrate Achievements + Settings + Design to Apollo"
```

---

## Phase 6 — Cleanup

### Task 21: Slim Zustand store

**Files:**
- Modify: `app-mobile/src/store/useStore.ts`
- Modify: `app-mobile/src/store/slices/*` (revisar cuáles eliminar)

- [ ] **Step 1: Identificar campos que ya NO van al store**

Borrar de `useStore.ts` y de los slices:
- `user`, `goals`, `transactions`, `fixedExpenses`, `incomes`, `monthStates`, `monthIncomeStates`, `unlockedAchievementIds`
- `theme`, `themeMode`, `language`, `appMode`, `isBiometricEnabled`, `remindersEnabled`, `reminderTime`, `hasSeenOnboarding`
- Todas las actions que mutaban esos campos

Mantener:
- `isTransitioningMode`, `isTransitionReady` (UI efímero)
- `setIsTransitioningMode`, `setIsTransitionReady`

- [ ] **Step 2: Bumpear `version: 2` → `version: 3` con migrate que limpia campos viejos**

Edit `useStore.ts`:

```ts
persist(
  (set, get) => ({
    isTransitioningMode: false,
    isTransitionReady: false,
    setIsTransitioningMode: (v) => set({ isTransitioningMode: v }),
    setIsTransitionReady: (v) => set({ isTransitionReady: v }),
  }),
  {
    name: "golspay-storage",  // mantener clave por widget
    version: 3,
    migrate: (persistedState, version) => {
      // Wipe en cualquier versión vieja
      return {
        isTransitioningMode: false,
        isTransitionReady: false,
      };
    },
  },
)
```

- [ ] **Step 3: Type check**

```powershell
yarn tsc --noEmit
```

Si rompe usos restantes (alguna pantalla que aún llamaba `useStore(s => s.theme)`), arreglar — esos componentes deberían ya estar migrados en fases anteriores.

- [ ] **Step 4: Commit**

```powershell
git add src/store
git commit -m "refactor(store): slim down to UI-only state; data lives in Apollo"
```

### Task 22: Actualizar widget Android

**Files:**
- Modify: `app-mobile/src/widget/widgetTaskHandler.tsx`
- Modify: `app-mobile/src/widget/<otros componentes del widget>` si existen

> **Nota crítica**: el widget Android lee `AsyncStorage` directamente. Antes leía `goals` del store; ahora hay que leerlos de la cache Apollo persistida (`apollo-cache-v1`).

- [ ] **Step 1: Inspeccionar widgetTaskHandler actual**

```powershell
type src\widget\widgetTaskHandler.tsx
```

Identificar qué campos lee del store (`goals`, `user.currency`, etc.).

- [ ] **Step 2: Reescribir lectura para usar Apollo cache persistida**

Edit `app-mobile/src/widget/widgetTaskHandler.tsx`. Reemplazar la sección que lee `golspay-storage`:

```ts
import AsyncStorage from "@react-native-async-storage/async-storage";

interface ApolloCache {
  ROOT_QUERY?: {
    goals?: Array<{ __ref: string }>;
    me?: { __ref: string };
  };
  [key: string]: unknown;
}

const readApolloCache = async () => {
  const raw = await AsyncStorage.getItem("apollo-cache-v1");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ApolloCache;
  } catch {
    return null;
  }
};

const readGoalsFromCache = (cache: ApolloCache) => {
  const refs = cache.ROOT_QUERY?.goals ?? [];
  return refs
    .map((r) => cache[r.__ref] as
      | { uuid: string; name: string; targetAmount: number; currentAmount: number; status: string }
      | undefined)
    .filter(Boolean);
};

const readCurrencyFromCache = (cache: ApolloCache): string => {
  const meRef = cache.ROOT_QUERY?.me?.__ref;
  if (!meRef) return "USD";
  const me = cache[meRef] as { currency?: string } | undefined;
  return me?.currency ?? "USD";
};

// Usar en lugar de la lectura previa de golspay-storage
const cache = await readApolloCache();
const goals = cache ? readGoalsFromCache(cache) : [];
const currency = cache ? readCurrencyFromCache(cache) : "USD";
```

Importante: actualizar referencias a `goal.id` → `goal.uuid` y status comparisons a MAYÚSCULAS (`"COMPLETED"` en lugar de `"completed"`).

- [ ] **Step 3: Build APK y verificar widget en emulator**

```powershell
yarn android
```

Smoke test manual:
- Hacer login en la app
- Crear una meta
- En home screen del emulator: agregar widget
- Verificar que muestra la meta

- [ ] **Step 4: Commit**

```powershell
git add src/widget
git commit -m "refactor(widget): read goals from Apollo cache instead of legacy store"
```

### Task 23: Eliminar Google Drive

**Files:**
- Delete: `app-mobile/src/services/googleDrive.ts`
- Modify: `app-mobile/src/screens/SettingsScreen.tsx` (quitar opciones de backup/restore)
- Modify: `app-mobile/app.json` (quitar OAuth intentFilters/scheme si solo eran para Google)
- Modify: `app-mobile/package.json` (quitar deps no usadas)

- [ ] **Step 1: Borrar googleDrive.ts**

```powershell
del src\services\googleDrive.ts
```

- [ ] **Step 2: Quitar referencias en SettingsScreen**

Edit `app-mobile/src/screens/SettingsScreen.tsx`. Eliminar:
- Sección "Backup en Google Drive"
- Imports de `googleDrive`
- Handlers `handleBackup`, `handleRestore`, etc.
- Action `importData` del store (ya no existe)

- [ ] **Step 3: Verificar otros usos de las deps**

```powershell
grep -rn "expo-auth-session" src
grep -rn "expo-web-browser" src
grep -rn "expo-document-picker" src
grep -rn "expo-sharing" src
```

Si no hay otros usos, eliminar de `package.json`:

```powershell
yarn remove expo-auth-session expo-web-browser expo-document-picker expo-sharing
```

(Si `expo-document-picker` o `expo-sharing` se usan para photos de transactions o algo similar, NO eliminar — solo quitar las dos primeras.)

- [ ] **Step 4: Quitar OAuth config de app.json**

Edit `app-mobile/app.json`. Eliminar entradas relacionadas con OAuth de Google si existen (`intentFilters` con `com.jeffersontgc.goalspay:/oauth2redirect/google`). El `scheme: "goalspay"` se mantiene si se usa para deep links normales.

- [ ] **Step 5: Type check + smoke**

```powershell
yarn tsc --noEmit
yarn start
```

Verificar que la pantalla de Settings se ve bien sin las opciones removidas.

- [ ] **Step 6: Commit**

```powershell
git add .
git commit -m "feat: remove Google Drive backup/restore (replaced by backend sync)"
```

### Task 24: Eliminar notificaciones locales programadas

**Files:**
- Modify: `app-mobile/src/utils/notifications.ts` (o donde estén las locales)
- Modify: `app-mobile/src/screens/SettingsScreen.tsx`

- [ ] **Step 1: Identificar uso de `Notifications.scheduleNotificationAsync`**

```powershell
grep -rn "scheduleNotificationAsync\|cancelScheduledNotification" src
```

Listar los archivos. Estas llamadas serán reemplazadas por la config `remindersEnabled + reminderTime` que ya está en `users_config` (manejado por el cron del backend).

- [ ] **Step 2: Eliminar la lógica de programación local**

Borrar las funciones que programaban notificaciones locales. Mantener el listener de `Notifications.addNotificationResponseReceivedListener` (eso lo necesitamos en Task 26 para tap handlers).

- [ ] **Step 3: Smoke**

```powershell
yarn tsc --noEmit
yarn start
```

Verificar que la app sigue funcionando, que el toggle de reminders en Settings sigue llamando a `updateMyConfig` (Task 20) pero ya no programa locales.

- [ ] **Step 4: Commit**

```powershell
git add src
git commit -m "feat: remove local scheduled notifications (replaced by backend push)"
```

---

## Phase 7 — Push notifications frontend

### Task 25: GraphQL docs para push tokens + registro post-login

**Files:**
- Create: `app-mobile/src/graphql/push/RegisterPushTokenMutation.graphql`
- Create: `app-mobile/src/graphql/push/UnregisterPushTokenMutation.graphql`
- Create: `app-mobile/src/features/push/usePushRegistration.ts`
- Modify: `app-mobile/src/features/auth/useAuth.ts`

- [ ] **Step 1: Docs**

```powershell
mkdir src\graphql\push
```

Create `src/graphql/push/RegisterPushTokenMutation.graphql`:

```graphql
mutation RegisterPushTokenMutation($input: RegisterPushTokenInput!) {
  registerPushToken(input: $input) {
    status
    uuid
  }
}
```

Create `src/graphql/push/UnregisterPushTokenMutation.graphql`:

```graphql
mutation UnregisterPushTokenMutation($token: String!) {
  unregisterPushToken(token: $token) {
    status
  }
}
```

- [ ] **Step 2: Codegen**

```powershell
yarn codegen
```

- [ ] **Step 3: Hook usePushRegistration**

```powershell
mkdir src\features\push
```

Create `app-mobile/src/features/push/usePushRegistration.ts`:

```ts
import { useApolloClient } from "@apollo/client";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { useCallback } from "react";
import { Platform } from "react-native";

import {
  PushPlatform,
  useRegisterPushTokenMutationMutation,
  useUnregisterPushTokenMutationMutation,
} from "@/graphql/generated/schema";

const TOKEN_STORAGE_KEY = "lastPushToken";

export const usePushRegistration = () => {
  const apollo = useApolloClient();
  const [registerMut] = useRegisterPushTokenMutationMutation();
  const [unregisterMut] = useUnregisterPushTokenMutationMutation();

  const register = useCallback(async (): Promise<void> => {
    if (!Device.isDevice) return;

    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== "granted") {
      const res = await Notifications.requestPermissionsAsync();
      status = res.status;
    }
    if (status !== "granted") return;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    if (!projectId) {
      // eslint-disable-next-line no-console
      console.warn("No EAS projectId — skipping push registration");
      return;
    }

    const result = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = result.data;

    await registerMut({
      variables: {
        input: {
          token,
          platform: Platform.OS === "android" ? PushPlatform.Android : PushPlatform.Ios,
          deviceName: Device.modelName ?? null,
        },
      },
    });

    // Guardar para poder unregister en logout
    await apollo.cache.writeQuery({
      query: { kind: "Document", definitions: [] } as never,
      data: { __lastPushToken: token },
    });
    // Más simple: usar AsyncStorage
    const AsyncStorage = (await import("@react-native-async-storage/async-storage")).default;
    await AsyncStorage.setItem(TOKEN_STORAGE_KEY, token);
  }, [registerMut, apollo]);

  const unregister = useCallback(async (): Promise<void> => {
    const AsyncStorage = (await import("@react-native-async-storage/async-storage")).default;
    const token = await AsyncStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return;
    try {
      await unregisterMut({ variables: { token } });
    } catch {
      // ignore — fallback en backend vía DeviceNotRegistered
    }
    await AsyncStorage.removeItem(TOKEN_STORAGE_KEY);
  }, [unregisterMut]);

  return { register, unregister };
};
```

- [ ] **Step 4: Integrar register en useAuth.login + register**

Edit `app-mobile/src/features/auth/useAuth.ts`. Importar y usar `usePushRegistration`:

```ts
import { usePushRegistration } from "@/features/push/usePushRegistration";

export const useAuth = () => {
  // ... existing
  const { register: registerPush, unregister: unregisterPush } = usePushRegistration();

  const login = useCallback(async (email: string, password: string) => {
    // ... existing
    await registerPush();  // después del wipeLocal + emit
    return res.data.login.user;
  }, [/* deps + registerPush */]);

  const register = useCallback(async (input: RegisterInput) => {
    // ... existing
    await registerPush();
    return res.data.register.user;
  }, [/* deps + registerPush */]);

  const logout = useCallback(async () => {
    await unregisterPush();
    // ... existing
  }, [/* deps + unregisterPush */]);
};
```

- [ ] **Step 5: Type check + smoke manual (dispositivo físico o expo-dev-client)**

```powershell
yarn tsc --noEmit
```

Push tokens solo se generan en dispositivo físico o `expo-dev-client`. En emulator regular, `Device.isDevice` es false y la función retorna temprano sin error.

Smoke con `expo-dev-client` o device físico:
- Login → conceder permiso de notificaciones → verificar en DB que `select count(*) from push_tokens` aumentó

- [ ] **Step 6: Commit**

```powershell
git add src
git commit -m "feat(push): register expo push token after login + unregister on logout"
```

### Task 26: Tap handlers de notificaciones

**Files:**
- Modify: `app-mobile/App.tsx`
- Modify: `app-mobile/src/navigation/MainNavigator.tsx` (si la ref de navigate vive ahí)

- [ ] **Step 1: Crear navigationRef si no existe**

Verificar si `App.tsx` ya tiene un `navigationRef` para llamar `navigate` desde fuera del árbol React. Si no:

Edit `app-mobile/App.tsx`. Importar:

```ts
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";

export const navigationRef = createNavigationContainerRef();
```

Pasar ref al NavigationContainer:

```tsx
<NavigationContainer ref={navigationRef} linking={...}>
```

- [ ] **Step 2: Añadir tap listener**

Edit `app-mobile/App.tsx`. Dentro del useEffect que ya maneja notifications:

```tsx
import * as Notifications from "expo-notifications";

useEffect(() => {
  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data as {
      type?: string;
      goalUuid?: string;
      code?: string;
    };
    if (!navigationRef.isReady()) return;

    if (data.type === "achievement") {
      navigationRef.navigate("Logros" as never);
    } else if (data.type === "goal_completed" && data.goalUuid) {
      navigationRef.navigate("DetalleMeta" as never, { uuid: data.goalUuid } as never);
    } else if (data.type === "upcoming_expenses") {
      navigationRef.navigate("Gastos" as never);
    } else if (data.type === "daily_reminder") {
      navigationRef.navigate("Inicio" as never);
    }
  });
  return () => sub.remove();
}, []);
```

(Los nombres de rutas — `"Logros"`, `"DetalleMeta"`, `"Gastos"`, `"Inicio"` — deben coincidir con las definidas en `MainNavigator.tsx`. Verificar antes de commit.)

- [ ] **Step 3: Type check + smoke**

```powershell
yarn tsc --noEmit
```

Smoke con dispositivo físico:
- Recibir push (puede dispararse manualmente vía `rebuildAnalytics` para tener algo) → tap → navega a pantalla correcta

- [ ] **Step 4: Commit**

```powershell
git add src App.tsx
git commit -m "feat(push): notification tap handlers route to relevant screens"
```

---

## Phase 8 — Final verification

### Task 27: Backend e2e test para nuevos campos

**Files:**
- Modify: `goals-backend/test/smoke.e2e-spec.ts`

- [ ] **Step 1: Extender smoke test**

Edit `goals-backend/test/smoke.e2e-spec.ts`. Después del bloque que verifica `addTransaction.amount`:

```ts
expect(add.body.data.addTransaction.goalUuid).toBe(goalUuid);
```

Después del bloque que verifica history:

```ts
// Test SuccessResponse en deleteGoal
const del = await gql(token)(
  `mutation($u: ID!){ deleteGoal(uuid:$u){ status uuid } }`,
  { u: goalUuid },
);
expect(del.body.errors).toBeUndefined();
expect(del.body.data.deleteGoal.status).toBe("ok");
expect(del.body.data.deleteGoal.uuid).toBe(goalUuid);
```

- [ ] **Step 2: Cambiar query historyGoals para incluir nuevos campos**

En el mismo test, actualizar la query historyGoals:

```ts
const hist = await gql(token)(
  `{ historyGoals { nodes { uuid action amount goalName } } }`,
);
```

- [ ] **Step 3: Run**

```powershell
cd C:\Users\jeffe\Documentos\projects-work\goalspay\goals-backend
yarn test:e2e --testPathPattern smoke
```

Expected: PASS.

- [ ] **Step 4: Commit**

```powershell
git add test
git commit -m "test(e2e): cover goalUuid + SuccessResponse on delete"
```

### Task 28: tsc en app + smoke manual final

**Files:**
- README updates

- [ ] **Step 1: tsc**

```powershell
cd C:\Users\jeffe\Documentos\projects-work\goalspay\app-mobile
yarn tsc --noEmit
```

Expected: cero errores. Si hay errores, arreglar antes de continuar.

- [ ] **Step 2: Smoke manual completo en emulator Android**

Backend corriendo. Emulator Android arriba:

```powershell
yarn android
```

Checklist manual:
1. Abrir app sin sesión → ve LoginScreen
2. Crear cuenta → entra a la app
3. Crear meta `Test 1`, target $500
4. Depositar $100
5. Volver a Inicio → ver "Test 1" con $100/500
6. Ir a Historial → ver `GOAL_CREATED` + `DEPOSIT`
7. Ir a Analíticas → ver `totalDeposits: 100`
8. Crear expense "Internet" $50, categoría UTILITIES, dueDay 15
9. Marcar Internet como paid
10. Analíticas finance → ver `totalExpensesPaid: 50`
11. Ir a Settings → cambiar tema a dark
12. Cerrar app, abrir → sigue en dark
13. Settings → Cerrar sesión → vuelve a Login
14. Login con la misma cuenta → toda la data sigue ahí (porque vino del backend)
15. Detener el backend → intentar crear otra meta → Toast de error, optimistic revert
16. Levantar backend → siguiente intent funciona

- [ ] **Step 3: Actualizar README de app-mobile**

Edit `app-mobile/README.md`. Reemplazar el contenido por una versión que documente:
- Setup: yarn install, copiar .env.example a .env.development con backend URL
- Backend debe estar corriendo en localhost:4000 (Android emu usa 10.0.2.2)
- yarn codegen para regenerar tipos (requiere backend up)
- yarn android para emulator
- Push notifications requieren expo-dev-client o device físico

- [ ] **Step 4: Commit**

```powershell
git add README.md
git commit -m "docs: update README with integration setup"
```

### Task 29: Limpieza final + verificación

**Files:**
- N/A

- [ ] **Step 1: Verificar que no quedan referencias muertas**

```powershell
cd C:\Users\jeffe\Documentos\projects-work\goalspay\app-mobile
grep -rn "googleDrive\|importData\|scheduleNotificationAsync" src
```

Expected: 0 resultados.

- [ ] **Step 2: Verificar widget Android sigue arrancando**

```powershell
yarn android
```

Agregar widget al home screen del emulator. Verificar que muestra datos (después del login y crear una meta).

- [ ] **Step 3: Verificar backend smoke**

```powershell
cd C:\Users\jeffe\Documentos\projects-work\goalspay\goals-backend
yarn test:e2e --testPathPattern smoke
```

Expected: PASS.

- [ ] **Step 4: Resumen de commits**

```powershell
git log --oneline -30
```

Verificar que hay un commit por cada task del plan (~29 commits).

- [ ] **Step 5: Commit final (si quedó algo suelto)**

Si `git status` muestra cambios pendientes:

```powershell
git add .
git commit -m "chore: final cleanup"
```

---

## Self-Review checklist (para el implementador antes de cerrar)

- [ ] Backend: smoke e2e pasa con los nuevos campos `goalUuid`, `expenseUuid`, `incomeUuid`, `SuccessResponse`
- [ ] Frontend: `yarn tsc --noEmit` pasa
- [ ] Login flow funciona en emulator Android
- [ ] Las 8 pantallas migradas leen/escriben al backend (no quedan llamadas a `useStore` para datos remotos)
- [ ] Widget Android sigue mostrando metas
- [ ] Google Drive completamente removido (`grep -rn "googleDrive" src` vacío)
- [ ] Push notifications registran token en login (verificable en DB)
- [ ] Cron jobs configurados (revisar logs de backend al pasar la hora)
- [ ] `expo-secure-store` guarda tokens (no AsyncStorage)
- [ ] No quedan strings de enum en minúsculas (`"deposit"`, `"pending"`, etc.) en componentes
- [ ] App carga con backend caído → muestra cache → Toast de error si intenta mutar
