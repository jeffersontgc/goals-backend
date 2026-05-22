# MetasApp Backend (`metasapp-be`) — Design Spec

- **Fecha**: 2026-05-19
- **Autor**: Jefferson + Claude
- **Estado**: Aprobado (pendiente review final del usuario)
- **Repo destino**: `C:\Users\jeffersondev\Documents\MetasApp\metasapp-be` (a crear)
- **Apps consumidoras**: `mobile-app/` (Expo RN + Zustand + AsyncStorage `golspay-storage` v7)

## 1. Objetivo

Construir un backend NestJS + GraphQL (code-first) + PostgreSQL + TypeORM que sirva como fuente de verdad remota para la mobile-app. La app actualmente persiste todo localmente; el backend debe modelar todas las entidades de dominio, añadir autenticación JWT (con refresh + rotación), registrar la actividad del usuario en un audit log navegable (`history_*`) y exponer agregados mensuales pre-calculados (`analytics_*`) para los gráficos de tendencia.

Toda fila de dominio se atribuye a un `userId` — la app implementará login + sesión más adelante, pero el modelo está listo desde ya.

## 2. Stack y bootstrap

### Stack base (alineado con el ejemplo `trainme-be` del usuario)

- NestJS 10 (creado con `npx @nestjs/cli new metasapp-be --strict --package-manager yarn`)
- `@nestjs/graphql` + `@nestjs/apollo` + `apollo-server-express` + `graphql` (code-first, autoSchemaFile)
- `@nestjs/typeorm` + `typeorm` + `pg`
- `@nestjs/config` + `joi` (validación de env)
- `@nestjs/jwt` + `@nestjs/passport` + `passport` + `passport-jwt` + `bcrypt`
- `class-validator` + `class-transformer`
- `graphql-scalars` (DateTime, EmailAddress, JSONObject)
- `@nestjs/event-emitter` (history + analytics listeners)
- `@nestjs/schedule` (cron mensual de reconciliación de analytics)
- `@nestjs/throttler`, `helmet`
- `graphql-depth-limit` + `graphql-query-complexity`
- `nest-winston` + `winston` (logging JSON en prod)

Scripts en `package.json` (espejo de trainme-be, en lo aplicable):
- `start:dev`, `start:prod`, `build`, `format`, `lint`
- `typeorm`, `migrations:create`, `migrations:generate`, `migrations:run`, `migrations:revert`, `migrations:show`, `migrations:drop`
- `seed:achievements`, `seed:backfill-history`
- `test`, `test:cov`, `test:e2e`

### Estructura raíz

```
metasapp-be/
├── ormconfig.ts                       # DataSource exportado para CLI
├── src/
│   ├── main.ts                        # bootstrap + helmet + ValidationPipe global
│   ├── app.module.ts
│   ├── schema.gql                     # autogenerado por code-first
│   ├── config/
│   │   ├── env.validation.ts          # joi schema
│   │   ├── typeorm.config.ts
│   │   └── jwt.config.ts
│   ├── common/
│   │   ├── decorators/{current-user,public}.decorator.ts
│   │   ├── guards/gql-auth.guard.ts
│   │   ├── interceptors/ownership.interceptor.ts
│   │   ├── entities/base.entity.ts
│   │   ├── dto/cursor-pagination.input.ts
│   │   └── enums/                     # GoalStatus, ExpenseCategory, etc.
│   ├── database/
│   │   ├── migrations/
│   │   └── seeds/
│   │       ├── achievements.seed.ts
│   │       └── backfill-history.seed.ts
│   └── modules/                       # 15 resources (ver §3)
└── test/
```

### Convenciones

- Cada módulo se genera con `nest g resource modules/<nombre>` → GraphQL code-first.
- `BaseEntity` común: `id uuid` (default `uuid_generate_v4()`), `createdAt`, `updatedAt`, `deletedAt` (soft-delete TypeORM).
- Todas las entidades de dominio llevan `userId uuid` FK con índice.
- Guard global `GqlAuthGuard` registrado vía `APP_GUARD`. Endpoints públicos vía `@Public()`: `register`, `login`, `refreshToken`.

## 3. Módulos (15 resources)

Generados con `nest g resource modules/<nombre>` (excepto `auth`, que es módulo plano).

### Núcleo

1. **auth** — `register`, `login`, `refreshToken`, `logout`, `changePassword`. No tiene entidad propia (usa `users` + `refresh_tokens`).
2. **users** — entidad `User` (cuenta del usuario).
3. **users-config** — entidad `UserConfig` 1-1 con `User`. Guarda preferencias UI/UX.

### Dominio Goals

4. **goals** — entidad `Goal`.
5. **transactions** — entidad `Transaction` (depósito/retiro sobre un goal).
6. **history-goals** — audit log de acciones del dominio goals.
7. **analytics-goals** — agregados mensuales precalculados.

### Dominio Finance

8. **fixed-expenses** — entidad `FixedExpense`.
9. **incomes** — entidad `Income`.
10. **month-expense-status** — fila por `(userId, expenseId, monthKey)` con `pending|paid|skipped`.
11. **month-income-status** — fila por `(userId, incomeId, monthKey)` con `pending|received|skipped`.
12. **history-finance** — audit log de acciones del dominio finance.
13. **analytics-finance** — agregados mensuales precalculados.

### Logros

14. **achievements** — catálogo (editable sin redeploy).
15. **user-achievements** — desbloqueos por usuario.

### Mecánica transversal

- `transactions`, `goals`, `fixed-expenses`, `incomes`, `month-*-status` emiten eventos vía `@nestjs/event-emitter`.
- `history-*` y `analytics-*` tienen listeners que reaccionan a esos eventos. **El dominio no conoce a history ni analytics.**
- Las mutaciones que tocan múltiples tablas (ej. `addTransaction` actualiza goal + crea transaction) se envuelven en `dataSource.transaction()`.

## 4. Modelo de datos

Todas las tablas: `id uuid PK`, `createdAt`, `updatedAt`. `deletedAt` solo donde se indica.

### users

| Columna | Tipo | Notas |
|---|---|---|
| id | uuid PK | |
| email | citext | UNIQUE partial WHERE deletedAt IS NULL |
| passwordHash | text | bcrypt(10) |
| firstName | text | |
| lastName | text | |
| currency | enum (14 valores) | USD, EUR, GTQ, MXN, NIO, CRC, PAB, HNL, BRL, VEF, DOP, ARS, PYG, CLP |
| avatarUrl | text NULL | |
| createdAt, updatedAt, deletedAt | timestamptz | soft-delete |

### users_config (1-1 con users)

| Columna | Tipo | Default |
|---|---|---|
| userId | uuid FK UNIQUE | |
| themeMode | enum(light,dark) | light |
| accentColor | text | `#143d2c` |
| sidebarColor | text | `#143d2c` |
| buttonColor | text | `#143d2c` |
| backgroundColor | text | `#f8fafc` |
| cardStyle | enum(modern,minimalist,classic,neumorphism,glass) | modern |
| language | enum(es,en) | es |
| appMode | enum(goals,finance) | goals |
| isBiometricEnabled | bool | false |
| remindersEnabled | bool | false |
| reminderTime | time | '20:00' |
| hasSeenOnboarding | bool | false |

### goals

| Columna | Tipo |
|---|---|
| userId | uuid FK |
| name | text |
| targetAmount, currentAmount | numeric(14,2) |
| imageUrl, productLink | text NULL |
| status | enum(pending,in_progress,completed) |
| targetDate | date NULL |
| category | enum(tech,travel,home,vehicle,education,emergency,gift,health,entertainment,other) NULL |
| deletedAt | soft-delete |

### transactions (desnormalizado: userId + goalId)

| Columna | Tipo |
|---|---|
| userId | uuid FK |
| goalId | uuid FK |
| amount | numeric(14,2) signed (positivo deposit, negativo withdrawal) |
| type | enum(deposit,withdrawal) |
| note | text NULL |
| photoUrl | text NULL |

### fixed_expenses

| Columna | Tipo |
|---|---|
| userId | uuid FK |
| name | text |
| amount | numeric(14,2) |
| dueDay | int NULL (1-31) |
| category | enum(housing,utilities,transport,subscriptions,food,health,education,entertainment,debts,other) |
| notes | text NULL |
| notifyEnabled | bool default false |
| deletedAt | soft-delete |

### incomes

| Columna | Tipo |
|---|---|
| userId | uuid FK |
| name | text |
| amount | numeric(14,2) |
| receiveDay | int NULL (1-31) |
| category | enum(salary,freelance,business,investments,rental,gifts,other) |
| notes | text NULL |
| notifyEnabled | bool default false |
| deletedAt | soft-delete |

### month_expense_status

| Columna | Tipo |
|---|---|
| userId | uuid |
| expenseId | uuid FK |
| monthKey | char(7) ('YYYY-MM') |
| status | enum(pending,paid,skipped) |
| paidAt | timestamptz NULL |

UNIQUE `(expenseId, monthKey)`.

### month_income_status

| Columna | Tipo |
|---|---|
| userId | uuid |
| incomeId | uuid FK |
| monthKey | char(7) |
| status | enum(pending,received,skipped) |
| receivedAt | timestamptz NULL |

UNIQUE `(incomeId, monthKey)`.

### history_goals (audit log, desnormalizado)

| Columna | Tipo |
|---|---|
| userId | uuid |
| occurredAt | timestamptz |
| action | enum(goal_created,goal_updated,goal_deleted,goal_completed,deposit,withdrawal) |
| goalId | uuid NULL |
| goalName | text NULL (snapshot) |
| amount | numeric(14,2) NULL |
| transactionId | uuid NULL |
| metadata | jsonb NULL |

### history_finance (audit log, desnormalizado)

| Columna | Tipo |
|---|---|
| userId | uuid |
| occurredAt | timestamptz |
| action | enum(expense_created, expense_updated, expense_deleted, expense_marked_paid, expense_marked_skipped, expense_unmarked, income_created, income_updated, income_deleted, income_marked_received, income_marked_skipped, income_unmarked) |
| entityId | uuid NULL |
| entityName | text NULL (snapshot) |
| amount | numeric(14,2) NULL |
| monthKey | char(7) NULL |
| metadata | jsonb NULL |

### analytics_goals (un row por userId+yearMonth)

| Columna | Tipo |
|---|---|
| userId | uuid |
| yearMonth | char(7) |
| totalDeposits, totalWithdrawals, netSavings | numeric(14,2) |
| goalsCreated, goalsCompleted, activeGoals | int |
| topCategory | text NULL |

UNIQUE `(userId, yearMonth)`.

### analytics_finance (un row por userId+yearMonth)

| Columna | Tipo |
|---|---|
| userId | uuid |
| yearMonth | char(7) |
| totalExpensesPlanned, totalExpensesPaid, totalExpensesSkipped | numeric(14,2) |
| totalIncomesPlanned, totalIncomesReceived | numeric(14,2) |
| netCashFlow | numeric(14,2) |
| expensesByCategory, incomesByCategory | jsonb |

UNIQUE `(userId, yearMonth)`.

### achievements (catálogo)

| Columna | Tipo |
|---|---|
| code | text UNIQUE |
| name, description, iconKey | text |
| criteria | jsonb |
| isActive | bool default true |

### user_achievements

| Columna | Tipo |
|---|---|
| userId | uuid |
| achievementId | uuid FK |
| unlockedAt | timestamptz default now() |

UNIQUE `(userId, achievementId)`.

### refresh_tokens (interno de auth)

| Columna | Tipo |
|---|---|
| userId | uuid |
| jti | uuid UNIQUE |
| hash | text (bcrypt del token) |
| issuedAt, expiresAt | timestamptz |
| revokedAt | timestamptz NULL |
| replacedByJti | uuid NULL |
| userAgent, ip | text NULL |

## 5. Índices

| Tabla | Índices |
|---|---|
| `users` | UNIQUE `email` (partial WHERE deletedAt IS NULL) |
| `users_config` | UNIQUE `userId` |
| `goals` | `(userId, status)`, `(userId, createdAt DESC)`, `(userId, category)`, `(userId, targetDate)` |
| `transactions` | `(userId, createdAt DESC)`, `(goalId, createdAt DESC)`, `(userId, type, createdAt DESC)` |
| `fixed_expenses` | `(userId, category)`, `(userId, dueDay)`, `(userId, notifyEnabled)` |
| `incomes` | `(userId, category)`, `(userId, receiveDay)`, `(userId, notifyEnabled)` |
| `month_expense_status` | UNIQUE `(expenseId, monthKey)`, `(userId, monthKey)`, `(userId, monthKey, status)` |
| `month_income_status` | UNIQUE `(incomeId, monthKey)`, `(userId, monthKey)`, `(userId, monthKey, status)` |
| `history_goals` | `(userId, occurredAt DESC)`, `(userId, action, occurredAt DESC)`, `(userId, goalId, occurredAt DESC)` |
| `history_finance` | `(userId, occurredAt DESC)`, `(userId, action, occurredAt DESC)`, `(userId, monthKey, occurredAt DESC)`, `(userId, entityId, occurredAt DESC)` |
| `analytics_goals` | UNIQUE `(userId, yearMonth)`, `(userId, yearMonth DESC)` |
| `analytics_finance` | UNIQUE `(userId, yearMonth)`, `(userId, yearMonth DESC)` |
| `achievements` | UNIQUE `code`, `(isActive)` |
| `user_achievements` | UNIQUE `(userId, achievementId)`, `(userId, unlockedAt DESC)` |
| `refresh_tokens` | UNIQUE `jti`, `(userId, expiresAt)` |

Todas las FKs a `users.id` con `ON DELETE CASCADE`.

## 6. Autenticación (JWT con rotación)

### GraphQL surface

```graphql
type AuthPayload {
  accessToken: String!
  refreshToken: String!
  user: User!
}
type Mutation {
  register(input: RegisterInput!): AuthPayload!
  login(input: LoginInput!): AuthPayload!
  refreshToken(refreshToken: String!): AuthPayload!
  logout: Boolean!
  changePassword(input: ChangePasswordInput!): Boolean!
}
```

`RegisterInput { email, password (>=8), firstName, lastName, currency? }`
`LoginInput { email, password }`
`ChangePasswordInput { currentPassword, newPassword (>=8) }`

### Tokens

- **Access**: HS256, payload `{ sub, email }`, TTL `15m`, secreto `JWT_ACCESS_SECRET`.
- **Refresh**: HS256, payload `{ sub, jti }`, TTL `30d`, secreto `JWT_REFRESH_SECRET`. Persistido en `refresh_tokens` con `hash = bcrypt(token)`.
- **Rotación**: cada `refreshToken` mutation marca `revokedAt + replacedByJti` en el row anterior y crea uno nuevo.
- **Reuse detection**: si llega un refresh con `jti` ya `revokedAt`, se revocan **todos** los tokens vivos del usuario y se devuelve error.

### Guards

- `JwtStrategy` extrae `Authorization: Bearer <accessToken>`.
- `GqlAuthGuard` global vía `APP_GUARD`. Respeta `@Public()`.
- `@CurrentUser()` lee `req.user` desde el contexto GraphQL.

### Flujo register (transaccional con `dataSource.transaction`)

1. `bcrypt.hash(password, 10)`
2. INSERT en `users`
3. INSERT en `users_config` con defaults
4. Emit `user.registered`
5. Generar access + refresh, INSERT en `refresh_tokens`
6. Return `AuthPayload`

## 7. Historial (audit log)

### Eventos de dominio

**Goals**
- `goal.created` `{ userId, goal }`
- `goal.updated` `{ userId, goalId, before, after }`
- `goal.deleted` `{ userId, goalId, snapshot }`
- `goal.completed` `{ userId, goalId, goal }`
- `transaction.created` `{ userId, transaction, goal }`

**Finance**
- `expense.created | expense.updated | expense.deleted`
- `expense.status.changed` `{ userId, expenseId, monthKey, prev, next, name, amount }`
- `income.created | income.updated | income.deleted`
- `income.status.changed` `{ userId, incomeId, monthKey, prev, next, name, amount }`

### Listeners

- `HistoryGoalsListener` (en módulo `history-goals`): mapea evento → `action` enum, INSERT en `history_goals` con snapshot.
- `HistoryFinanceListener` (en módulo `history-finance`): idem para finance.
- Síncronos (event-emitter default). Si el INSERT falla, log error y **no** se propaga al dominio (history es observabilidad, no transaccional).

### Por qué snapshot

Si el usuario borra una meta, su feed sigue mostrando "Depositaste $50 a Laptop nueva" gracias a `goalName` desnormalizado. `metadata jsonb` guarda diffs no estructurados.

### GraphQL surface

```graphql
type HistoryGoalsEntry { id, occurredAt, action, goalId, goalName, amount, transactionId, metadata }
type HistoryFinanceEntry { id, occurredAt, action, entityId, entityName, amount, monthKey, metadata }

type Query {
  historyGoals(filter: HistoryGoalsFilter, pagination: CursorPaginationInput): HistoryGoalsConnection!
  historyFinance(filter: HistoryFinanceFilter, pagination: CursorPaginationInput): HistoryFinanceConnection!
}
```

Filtros: `actions[]`, `from`, `to`, `goalId` o `entityId`, `monthKey`. Cursor base64 sobre `(occurredAt, id)`.

Resolver fuerza `WHERE userId = currentUser.id`.

## 8. Analytics (agregados precalculados)

### Estrategia

`AnalyticsGoalsListener` y `AnalyticsFinanceListener` reaccionan a los mismos eventos del dominio y ejecutan `INSERT ... ON CONFLICT (userId, yearMonth) DO UPDATE` con **deltas** (suma/resta).

Ejemplo `transaction.created` tipo deposit:
```sql
INSERT INTO analytics_goals (id, "userId", "yearMonth", "totalDeposits", "netSavings")
VALUES (gen_random_uuid(), $1, $2, $3, $3)
ON CONFLICT ("userId", "yearMonth") DO UPDATE SET
  "totalDeposits" = analytics_goals."totalDeposits" + EXCLUDED."totalDeposits",
  "netSavings"    = analytics_goals."netSavings"    + EXCLUDED."netSavings",
  "updatedAt"     = NOW();
```

Para `expensesByCategory jsonb` se usa `jsonb_set` con delta por categoría.

`activeGoals` no se actualiza con delta; se recalcula al cierre de mes (cron).

### Cron de reconciliación

`@Cron('0 5 1 * *')` → recalcula desde cero `analytics_*` del **mes anterior** leyendo transactions + month_*_status. Idempotente. Cura inconsistencias por fallos transitorios.

Adicional: `mutation rebuildAnalytics(yearMonth: String!): Boolean!` para forzar rebuild (futuro: gated por role admin; por ahora gated por env flag).

### GraphQL surface

```graphql
type AnalyticsGoals { yearMonth, totalDeposits, totalWithdrawals, netSavings, goalsCreated, goalsCompleted, activeGoals, topCategory, updatedAt }
type AnalyticsFinance { yearMonth, totalExpensesPlanned, totalExpensesPaid, totalExpensesSkipped, totalIncomesPlanned, totalIncomesReceived, netCashFlow, expensesByCategory, incomesByCategory, updatedAt }

type Query {
  analyticsGoals(yearMonth: String): AnalyticsGoals          # default: mes actual
  analyticsGoalsRange(from: String!, to: String!): [AnalyticsGoals!]!
  analyticsFinance(yearMonth: String): AnalyticsFinance
  analyticsFinanceRange(from: String!, to: String!): [AnalyticsFinance!]!
}
```

## 9. GraphQL API surface (resumen por módulo)

### Users / UserConfig
```graphql
type Query { me: User!, myConfig: UserConfig! }
type Mutation {
  updateMe(input: UpdateUserInput!): User!
  updateMyConfig(input: UpdateUserConfigInput!): UserConfig!
}
```

### Goals + Transactions
```graphql
type Query {
  goals(filter: GoalFilter, pagination: CursorPaginationInput): GoalConnection!
  goal(id: ID!): Goal
  transactions(goalId: ID, pagination: CursorPaginationInput): TransactionConnection!
}
type Mutation {
  createGoal(input: CreateGoalInput!): Goal!
  updateGoal(id: ID!, input: UpdateGoalInput!): Goal!
  deleteGoal(id: ID!): Boolean!
  addTransaction(input: AddTransactionInput!): Transaction!
  deleteTransaction(id: ID!): Boolean!
}
```

### Finance
```graphql
type Query {
  fixedExpenses: [FixedExpense!]!
  incomes: [Income!]!
  monthExpenseStatuses(monthKey: String!): [MonthExpenseStatus!]!
  monthIncomeStatuses(monthKey: String!): [MonthIncomeStatus!]!
}
type Mutation {
  createFixedExpense(input: CreateFixedExpenseInput!): FixedExpense!
  updateFixedExpense(id: ID!, input: UpdateFixedExpenseInput!): FixedExpense!
  deleteFixedExpense(id: ID!): Boolean!
  createIncome(input: CreateIncomeInput!): Income!
  updateIncome(id: ID!, input: UpdateIncomeInput!): Income!
  deleteIncome(id: ID!): Boolean!
  setExpenseStatus(expenseId: ID!, monthKey: String!, status: ExpenseStatus!): MonthExpenseStatus!
  setIncomeStatus(incomeId: ID!, monthKey: String!, status: IncomeStatus!): MonthIncomeStatus!
}
```

### Achievements
```graphql
type Query {
  achievements: [Achievement!]!
  myAchievements: [UserAchievement!]!
}
type Mutation {
  unlockAchievement(code: String!): UserAchievement!  # idempotente
}
```

## 10. Seguridad y observabilidad

- **GraphQL config**: `playground` y `introspection` solo en dev (por env). `depthLimit(7)`, `complexity ≤ 1000`. `formatError` sin stack en prod.
- **`helmet`** en `main.ts`.
- **CORS** por env (`CORS_ORIGINS` lista separada por coma).
- **Throttler global**: 100 req/min default. Override estricto en `auth`: 10 req/min sobre `register`, `login`, `refreshToken`.
- **ValidationPipe global**: `{ whitelist: true, forbidNonWhitelisted: true, transform: true }`.
- **OwnershipInterceptor**: para mutations con `id`, verifica `entity.userId === currentUser.id`; si no, `ForbiddenError`.
- **Queries del resolver**: siempre añaden `where: { userId: currentUser.id }` antes de delegar al service. El service es agnóstico del userId.
- **passwordHash** marcado con `@HideField()` en el ObjectType `User`.
- **Logging**: `nest-winston` JSON en prod, consola legible en dev.
- **Errores mapeados**: UNAUTHENTICATED, FORBIDDEN, NOT_FOUND, BAD_USER_INPUT, INTERNAL_SERVER_ERROR.
- Sentry/Prometheus/OpenTelemetry: fuera de scope inicial. Spec deja la puerta abierta.

## 11. Configuración (`.env`)

```
NODE_ENV=development
APP_PORT=4000

DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASS=postgres
DB_NAME=metasapp
DB_SCHEMA=public

JWT_ACCESS_SECRET=...
JWT_ACCESS_TTL=15m
JWT_REFRESH_SECRET=...
JWT_REFRESH_TTL=30d
BCRYPT_ROUNDS=10

GRAPHQL_PLAYGROUND=true
GRAPHQL_INTROSPECTION=true

CORS_ORIGINS=http://localhost:8081,exp://localhost:19000

THROTTLE_TTL=60
THROTTLE_LIMIT=100
```

Validadas con `joi` en `ConfigModule.forRoot({ validationSchema })`.

## 12. Migrations y seeds

- `yarn migrations:generate src/database/migrations/InitSchema -- -d ./ormconfig.ts` para la migración inicial (15 tablas + refresh_tokens + índices).
- `yarn seed:achievements` carga catálogo inicial. Ejemplos sugeridos (se ajustan en implementación): `first_goal`, `first_completed_goal`, `saver_100`, `saver_1000`, `saver_10000`, `first_expense_paid`, `streak_3_months_on_budget`, `first_income_received`.
- `yarn seed:backfill-history` regenera `history_*` desde `transactions` + `goals` + `month_*_status`. Útil para usuarios pre-history y tests.

## 13. Data flow resumido

```
[Mobile] —GraphQL→ [Resolver(@CurrentUser)] —service→ [DB write]
                              │
                              └─ emit('goal.created') ─┬─→ HistoryGoalsListener  → history_goals INSERT
                                                       └─→ AnalyticsGoalsListener → analytics_goals UPSERT (delta)

@Cron('0 5 1 * *') AnalyticsReconcileService → recalcula mes anterior desde cero.
```

## 14. Fuera de scope inicial

- Sentry / Prometheus / OpenTelemetry (placeholders en el código).
- OAuth providers (Google login). Solo email/password ahora.
- Push notifications (la app las maneja localmente; el backend solo persiste `remindersEnabled` + `reminderTime`).
- Roles / admin panel (el `rebuildAnalytics` queda gated por env flag).
- Particionado de `history_*` (nota en spec, decidir cuando la tabla crezca).
- File uploads (`avatarUrl`, `photoUrl`, `imageUrl` se reciben como URLs ya hosteadas — el backend no es bucket).

## 15. Decisiones tomadas durante brainstorming

| Decisión | Valor |
|---|---|
| DB + ORM | PostgreSQL + TypeORM |
| Nombre y ruta | `metasapp-be` en `C:\Users\jeffersondev\Documents\MetasApp\metasapp-be` |
| Semántica de `history_*` | Audit log de acciones (una fila por evento) |
| Semántica de `analytics_*` | Agregados pre-calculados por mes (upsert con deltas + cron mensual) |
| Auth | Email/password + access JWT (15m) + refresh JWT (30d) con rotación + reuse detection |
| GraphQL | Code-first |
| Achievements | Catálogo en DB + tabla de desbloqueos |
| Granularidad de módulos | 15 resources (un módulo por entidad / responsabilidad) |
| Tablas desnormalizadas | Sí (userId en hijas, snapshots en history) |
| Eventos | event-emitter síncrono para history y analytics |
| Índices | Listados en §5 — todos los filtros documentados tienen índice compuesto |
