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

| Variable                                       | Default                                | Descripción                             |
| ---------------------------------------------- | -------------------------------------- | --------------------------------------- |
| `NODE_ENV`                                     | development                            | `development` \| `test` \| `production` |
| `APP_PORT`                                     | 4000                                   | Puerto HTTP                             |
| `DB_HOST` / `DB_PORT`                          | localhost / 5432                       | Postgres                                |
| `DB_USER` / `DB_PASS` / `DB_NAME`              | —                                      | credenciales DB                         |
| `JWT_ACCESS_SECRET` / `JWT_ACCESS_TTL`         | — / 15m                                | token corto                             |
| `JWT_REFRESH_SECRET` / `JWT_REFRESH_TTL`       | — / 30d                                | refresh con rotación                    |
| `BCRYPT_ROUNDS`                                | 10                                     | costo de hashing                        |
| `GRAPHQL_PLAYGROUND` / `GRAPHQL_INTROSPECTION` | false en prod                          | activar en dev                          |
| `CORS_ORIGINS`                                 | —                                      | lista separada por coma                 |
| `THROTTLE_TTL` / `THROTTLE_LIMIT`              | 60 / 100                               | rate limit global                       |
| `EXPO_PUSH_URL`                                | `https://exp.host/--/api/v2/push/send` | endpoint del servicio de Expo Push      |

## Scripts

| Comando                                                   | Acción                                                            |
| --------------------------------------------------------- | ----------------------------------------------------------------- |
| `yarn start:dev`                                          | watch mode (`nest start --watch`)                                 |
| `yarn build` / `yarn start:prod`                          | producción                                                        |
| `yarn migrations:generate src/database/migrations/<Name>` | diff entidades → migración                                        |
| `yarn migrations:run` / `yarn migrations:revert`          | aplicar / revertir                                                |
| `yarn migrations:show`                                    | listar migraciones                                                |
| `yarn seed:achievements`                                  | catálogo inicial de logros                                        |
| `yarn seed:backfill-history`                              | regenera `history_*` desde dominio                                |
| `yarn test` / `yarn test:cov`                             | unit tests                                                        |
| `yarn test:e2e`                                           | end-to-end (requiere DB y migraciones aplicadas)                  |
| `yarn lint`                                               | ESLint con `--fix` sobre `src`, `apps`, `libs`, `test`            |
| `yarn format`                                             | Prettier `--write` sobre **todo** el repo — ver advertencia abajo |

> **`yarn format` reescribe archivos que este refactor nunca tocó** (formato heredado
> del scaffold original, distinto al que usa el código nuevo). Correrlo de forma
> reflexiva ensucia el diff con ~15 archivos ajenos al cambio en curso. Si necesitas
> formatear, usa `npx prettier --write <archivos puntuales>` en vez de `yarn format`.

## Arquitectura

Dos modulos de dominio independientes, mas lo compartido:

```
AppModule
├── CoreModule                auth, users, users-config
├── GoalsModule               ── METAS ──
│   ├── goal/                 metas
│   ├── transaction/          abonos y retiros
│   ├── history/               audit log (history_goals)
│   └── analytics/             agregados mensuales (analytics_goals)
├── FinanceModule             ── FINANZAS ──
│   ├── fixed-expense/        plantillas de gasto con vigencia
│   ├── income/                plantillas de ingreso con vigencia
│   ├── expense-month/         estado por mes + query del plan
│   ├── income-month/          idem para ingresos
│   ├── history/                audit log (history_finance)
│   └── analytics/              agregados mensuales (analytics_finance)
└── PushNotificationsModule   Expo Push: meta completada, recordatorio, gasto proximo
```

Los dominios no se importan entre si. Se comunican, cuando hace falta, por eventos
con prefijo (`goals.*`, `finance.*`) via `EventEmitter2`. `src/module-boundaries.spec.ts`
falla si alguien rompe esa regla (importar de un dominio al otro, o un provider
declarado en dos módulos).

`achievements` y `user-achievements` existen como módulos y siguen importados en
`AppModule`, pero **nadie los consume**: el cálculo de logros vive en la app, no en
este backend. No los toques pensando que alimentan algo — son superficie GraphQL viva
(`achievements`, `myAchievements`, `unlockAchievement`) pero sin listeners ni cron que
los disparen desde el dominio.

Cada dominio sigue el mismo patrón interno:

```
Resolver(@CurrentUser) ─→ Service (lógica de negocio) ─→ Repository (queries) ─→ DB
                               │
                               └─ EventEmitter2.emit('goals.*' | 'finance.*') ─┬─→ HistoryListener   → history_* INSERT
                                                                                └─→ AnalyticsListener → analytics_* UPSERT (delta)

@Cron('0 5 1 * *') AnalyticsReconcileService (por dominio) → recalcula mes anterior desde cero.
```

Los repositorios (`GoalRepository`, `TransactionRepository`, `FixedExpenseRepository`,
`IncomeRepository`, y los de `expense-month`/`income-month`/`analytics`) encapsulan
todo el acceso a TypeORM: `createQueryBuilder`, `findOne`, `softDelete`. Los servicios
nunca importan `Repository<T>` de TypeORM directamente ni arman queries — quedan solo
con lógica de negocio, lo que permite testearlos con el repositorio mockeado en vez
del doble de TypeORM.

Los listeners de historial/analíticas están enganchados a un `EventEmitter2.emit()`
normal (no `emitAsync`): son fire-and-forget con su propio try/catch, así que la
escritura del audit log ocurre un tick después de que la mutation responde. Los tests
e2e que leen el historial inmediatamente después de escribir tienen que darle ese
margen (sondeo o `setTimeout` corto) en vez de asumir consistencia inmediata.

### Gastos e ingresos: plantilla + vigencia

Un gasto fijo es una plantilla que se repite. Aplica al mes `M` si
`activeFrom <= fin de M` y (`activeTo` es nulo o `activeTo >= inicio de M`).

- **Alta**: `createFixedExpense(input: { ..., activeFromMonth: "2026-03" })`. Por
  defecto, el mes actual en la zona del usuario.
- **Baja**: `endFixedExpense(uuid, activeToMonth: "2026-06")`. Desaparece de julio en
  adelante y sigue en los meses anteriores. Con `activeToMonth: null` se reactiva.
- **Borrado**: `deleteFixedExpense(uuid)` lo quita de todos los meses. Es para el caso
  "me equivoqué al crearlo", no para dar de baja.
- **Estado del mes**: `setExpenseMonthStatus(expenseUuid, monthKey, status)`. Al fijarlo
  por primera vez se **congela el monto**: subir la plantilla después no reescribe los
  meses ya marcados.
- **Lectura**: `expenseMonthPlan(monthKey)` devuelve lo que aplica a ese mes con su
  estado y su monto. Sustituye a la antigua `monthExpenseStatuses`.

Ingresos siguen el mismo patrón, con `createIncome` / `endIncome` / `deleteIncome` /
`setIncomeMonthStatus` / `incomeMonthPlan` (sustituye a `monthIncomeStatuses`).

### Manejo de errores

El cliente recibe exactamente seis códigos garantizados en `extensions.code`:
`NOT_FOUND`, `FORBIDDEN`, `BAD_REQUEST`, `CONFLICT`, `UNAUTHENTICATED`,
`INTERNAL_SERVER_ERROR`. El mapeo vive en `src/common/filters/all-exceptions.filter.ts`
(`AllExceptionsFilter`, registrado como `APP_FILTER` global) — **no** se delega al
manejo de errores por defecto del driver de Apollo, que no traduce 403/404/409 a esos
códigos.

### Convenciones

- Entidades con `id: number` interno + `uuid: string` público expuesto vía GraphQL.
- Todas las tablas de dominio llevan `userId: number` con FK CASCADE.
- Resolver inyecta `@CurrentUser()` y delega al servicio (agnóstico del userId).
- Guard global `GqlAuthGuard`; rutas públicas con `@Public()`.
- Migraciones y seeds usan `tsconfig-paths/register` para resolver `@/*`.
- `enableShutdownHooks()` + manejadores de `unhandledRejection`/`uncaughtException` en
  `main.ts`: el apagado cierra conexiones en orden en vez de matar el proceso en seco.

## Spec

Diseño completo en `docs/superpowers/specs/2026-05-19-metasapp-be-design.md` (repo padre).
Plan de implementación en `docs/superpowers/plans/2026-05-19-metasapp-be.md`.
