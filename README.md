# goals-backend (`metasapp-be`)

Backend para MetasApp (mobile-app). NestJS 11 + GraphQL code-first (Apollo) + PostgreSQL + TypeORM.

JWT con rotación, audit log por evento (`history_*`) y agregados mensuales precalculados (`analytics_*`).

## Setup

```powershell
yarn install
cp .env.example .env   # ajustar credenciales
# Levantar Postgres local (instalación nativa o docker)
yarn migrations:run
yarn seed:achievements
yarn start:dev
```

GraphQL Playground: <http://localhost:4000/graphql>

### Variables de entorno (.env)

| Variable | Default | Descripción |
|---|---|---|
| `NODE_ENV` | development | `development` \| `test` \| `production` |
| `APP_PORT` | 4000 | Puerto HTTP |
| `DB_HOST` / `DB_PORT` | localhost / 5432 | Postgres |
| `DB_USER` / `DB_PASS` / `DB_NAME` | — | credenciales DB |
| `JWT_ACCESS_SECRET` / `JWT_ACCESS_TTL` | — / 15m | token corto |
| `JWT_REFRESH_SECRET` / `JWT_REFRESH_TTL` | — / 30d | refresh con rotación |
| `BCRYPT_ROUNDS` | 10 | costo de hashing |
| `GRAPHQL_PLAYGROUND` / `GRAPHQL_INTROSPECTION` | false en prod | activar en dev |
| `CORS_ORIGINS` | — | lista separada por coma |
| `THROTTLE_TTL` / `THROTTLE_LIMIT` | 60 / 100 | rate limit global |

## Scripts

| Comando | Acción |
|---|---|
| `yarn start:dev` | watch mode (`nest start --watch`) |
| `yarn build` / `yarn start:prod` | producción |
| `yarn migrations:generate src/database/migrations/<Name>` | diff entidades → migración |
| `yarn migrations:run` / `yarn migrations:revert` | aplicar / revertir |
| `yarn migrations:show` | listar migraciones |
| `yarn seed:achievements` | catálogo inicial de logros |
| `yarn seed:backfill-history` | regenera `history_*` desde dominio |
| `yarn test` / `yarn test:cov` | unit tests |
| `yarn test:e2e` | end-to-end (requiere DB y migraciones aplicadas) |

## Arquitectura

```
[Mobile] ─GraphQL→ Resolver(@CurrentUser) ─→ Service ─→ DB
                         │
                         └─ EventEmitter2 ─┬─→ HistoryGoalsListener   → history_goals INSERT
                                            ├─→ AnalyticsGoalsListener  → analytics_goals UPSERT (delta)
                                            ├─→ HistoryFinanceListener  → history_finance INSERT
                                            └─→ AnalyticsFinanceListener → analytics_finance UPSERT (delta)

@Cron('0 5 1 * *') AnalyticsReconcileService → recalcula mes anterior desde cero.
```

### Módulos

- **auth** — register / login / refreshToken (con reuse detection) / logout / changePassword
- **users** + **users-config**
- **goals** + **transactions** (depósitos y retiros sobre una meta)
- **fixed-expenses** + **incomes** + **month-expense-status** + **month-income-status**
- **history-goals** + **history-finance** — audit log con snapshots, cursor pagination
- **analytics-goals** + **analytics-finance** — agregados mensuales (UPSERT delta + jsonb por categoría)
- **achievements** + **user-achievements** — catálogo editable y desbloqueos idempotentes

### Convenciones

- Entidades con `id: number` interno + `uuid: string` público expuesto vía GraphQL.
- Todas las tablas de dominio llevan `userId: number` con FK CASCADE.
- Resolver inyecta `@CurrentUser()` y delega al servicio (agnóstico del userId).
- Guard global `GqlAuthGuard`; rutas públicas con `@Public()`.
- Migraciones y seeds usan `tsconfig-paths/register` para resolver `@/*`.

## Spec

Diseño completo en `docs/superpowers/specs/2026-05-19-metasapp-be-design.md` (repo padre).
Plan de implementación en `docs/superpowers/plans/2026-05-19-metasapp-be.md`.
