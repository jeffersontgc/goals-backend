# Backend: separación en módulos Metas/Finanzas + modelo para la integración — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reestructurar `goalspay/backend` en dos módulos de dominio independientes (Metas y Finanzas) y añadirle el modelo, las reglas y las operaciones GraphQL que la app móvil necesita para conectarse al 100%.

**Architecture:** NestJS con organización por feature. `AppModule` importa cuatro cosas: `CoreModule` (auth, users, users-config), `GoalsModule`, `FinanceModule` y `PushNotificationsModule`. Los dominios emiten eventos con prefijo propio (`goals.*`, `finance.*`) y nunca se importan entre sí; historial, analíticas y push son listeners. Las queries complejas viven en repositorios, no en servicios.

**Tech Stack:** NestJS 11, `@nestjs/graphql` + Apollo (code-first, `autoSchemaFile`), TypeORM 0.3 + PostgreSQL, `@nestjs/event-emitter`, `@nestjs/schedule`, `class-validator`, Jest.

**Spec:** `backend/superpowers/specs/2026-09-21-app-backend-integration-design.md`

## Global Constraints

- **Directorio de trabajo de todos los comandos:** `C:\Users\jeffersondev\Documents\goalspay\backend`. Shell: PowerShell o Git Bash.
- **La base de datos NO está en producción.** Los campos nuevos se añaden **a la migración `InitSchema` existente** regenerándola; no se crean migraciones incrementales. La base se borra y se recrea.
- **Un provider vive en un solo módulo.** Si otro módulo lo necesita, se importa el MÓDULO que lo exporta, nunca se redeclara en `providers`.
- **Inyección por constructor siempre.** Nunca `@Inject()` sobre propiedad.
- **Sin dependencias circulares.** `src/goals/**` no importa nada de `src/finance/**` ni al revés. Si hace falta comunicación, es por evento.
- **Sin `any`.** Si algo es genuinamente desconocido, `unknown` y se estrecha.
- **Las excepciones se lanzan desde el service** (`NotFoundException`, `ForbiddenException`, `BadRequestException`). El resolver no hace `try/catch`.
- **Alias de imports:** `@/*` → `src/*`. Ya configurado en `tsconfig.json`.
- **El SDL es generado.** `src/schema.gql` se reescribe al arrancar desde los decoradores. **Nunca se edita a mano.**
- **Enums en la DB:** columnas `text` con los valores en minúsculas (`'pending'`, `'deposit'`); en GraphQL se exponen en MAYÚSCULAS por `registerEnumType`. No cambiar esa convención.
- **Montos:** columnas `numeric(14,2)`, propiedad TypeScript `string`, campo GraphQL `Float`. Al leer se envuelve en `Number(...)`, al escribir en `String(...)`.
- **Fechas de vigencia** (`activeFrom`, `activeTo`): columnas `date`, se manejan como `string` `YYYY-MM-DD` de punta a punta. Nunca como `Date`, para no arrastrar zona horaria.
- **Formato: comillas SIMPLES.** El `.prettierrc` dice `singleQuote: true` y, tras decisión del usuario en la tarea 16, los archivos del refactor ya están así. Escribe `'@nestjs/common'`, no `"@nestjs/common"`.

  **`npx prettier --write <tus archivos>` es seguro y puedes usarlo** — ya coincide con el estilo del repo.

  **`yarn format` sigue PROHIBIDO.** Reescribe `src/**` completo, y quedan unos 15 archivos que el refactor no toca y que todavía están en comillas dobles: correrlo los arrastraría y metería en tu diff archivos que no son tuyos. Formatea solo lo que tocaste.

  Historial de este problema, por si alguien lo revive: la tarea 1 corrió `yarn format` y reescribió 110 archivos; se revirtió. La tarea 6 corrió `npx prettier --write` acotado cuando el repo aún estaba en comillas dobles y hubo que reconstruir 10 archivos. La tarea 16 volvió a correr `yarn format` porque su brief era un snapshot viejo del plan — **si editas este plan, regenera los briefs de las tareas pendientes.**
- **Lint:** `yarn lint` lleva `--fix` y también escribe sobre todo `src/`. Úsalo solo en la verificación final (tarea 32) y avisa de que su diff incluirá archivos que la tarea no tocó.
- **NO se commitea nada. Los commits los hace el usuario.** Tampoco se crean ramas ni se hace push. Cada tarea termina dejando los cambios en el árbol de trabajo, verificados y en verde. Los `git mv` y `git rm` de la reestructura sí se usan, porque son la forma correcta de mover archivos conservando el historial: dejan el cambio preparado, no lo confirman.
- **Reglas NestJS obligatorias:** `backend/nestjs-best-practices/rules/`. Son 40 reglas en 10 categorías, por orden de impacto: `arch-*` y `di-*` (CRÍTICAS), `error-*`, `security-*`, `perf-*` (ALTAS), `test-*`, `db-*` (MEDIA-ALTA), `api-*`, `micro-*` (MEDIA), `devops-*` (BAJA-MEDIA). **Antes de escribir código en una tarea, lee los archivos de regla que esa tarea cita en su bloque `Reglas`.** Una violación de `arch-*` o `di-*` es motivo para rechazar la tarea en la revisión.
- **Base de datos local:** la del `.env` del repo (`DB_NAME=goalslocal`, `DB_USER=postgres`, `DB_PASS=root`, puerto 5432). Es una instalación nativa de Postgres, **no** la de `docker-compose.yml` (que apunta a otra base, `metasapp`). Usa siempre la del `.env`.
- **Tests unitarios:** viven junto al código en `src/**/*.spec.ts` (el Jest unitario tiene `rootDir: "src"`). Los e2e viven en `test/**/*.e2e-spec.ts`. No mezclar: un `.spec.ts` dentro de `test/` no lo corre nadie.

### LOS TESTS VAN AL FINAL — lee esto antes de ejecutar cualquier tarea

Decisión del usuario: **los tests se dejan para el final del plan.** Los dos specs que hay hoy en `master` están obsoletos y se rehacen entonces. Esto cambia cómo se ejecuta cada tarea:

**Qué NO haces en las tareas 1 a 32:**

- No escribes ningún archivo `.spec.ts` ni `.e2e-spec.ts`.
- No corres `yarn test` ni `yarn test:e2e` como puerta de nada. La suite está roja en `master` y se ignora.
- Salta los pasos de cada tarea que digan "escribir el test que falla", "correr el test y verificar que falla" y "correr el test y verificar que pasa". En los briefs están numerados; sáltalos por número.

**Qué SÍ haces, y con más cuidado que antes:**

- `yarn build` después de cada cambio. Es la única red automática que queda.
- Los pasos de verificación manual de cada tarea — Playground de GraphQL, `psql`, el `git diff src/schema.gql` — **dejan de ser opcionales y pasan a ser la verificación principal.** Antes eran un complemento del test; ahora son lo único que demuestra que la tarea funciona. Pega la salida literal de cada uno en tu informe.
- Cuando una tarea implemente aritmética o una regla de negocio que no se pueda observar desde el Playground, compruébala con un `npx ts-node -r tsconfig-paths/register -e "..."` que imprima entradas y salidas, y pega la salida en el informe.

**El código de test que traen los briefs no se borra ni se escribe todavía.** Es la especificación ejecutable de la fase de tests: dice exactamente qué casos hay que cubrir y con qué valores. Cuando llegues a la Fase 9, cada tarea de test consiste en recuperar esos bloques de las tareas correspondientes del plan y escribirlos.

**Riesgo que esto acepta, dicho claro:** tres sitios del plan tienen lógica cuyo test *es* la verificación, porque a ojo no se distingue lo correcto de lo casi correcto — la aritmética de fin de mes y de zonas horarias (tarea 2), el congelado del monto (tarea 16) y el cálculo de `planned` y categorías (tarea 21). Para esos tres, los pasos de verificación manual están reforzados y son obligatorios. Si alguno falla en la Fase 9, el arreglo llega con el código ya construido encima, que es más caro que haberlo cazado al escribirlo.

---

## Reglas NestJS: qué lee cada tarea

Antes de escribir código en una tarea, lee los archivos de regla de su fila. Ruta: `backend/nestjs-best-practices/rules/`.

| Tarea | Reglas a leer |
|---|---|
| 2 | `arch-single-responsibility` |
| 3, 4, 5, 7 | `arch-feature-modules`, `arch-module-sharing`, `arch-avoid-circular-deps` |
| 6 | `arch-use-events` |
| 8, 9 | `db-use-migrations` |
| 10 | `db-avoid-n-plus-one`, `perf-optimize-database` |
| 11 | `db-use-transactions`, `test-use-testing-module` |
| 12, 19 | `arch-use-events`, `error-handle-async-errors` |
| 13 | `api-use-dto-serialization`, `error-throw-http-exceptions` |
| 14, 15 | `security-validate-all-input`, `error-throw-http-exceptions`, `arch-single-responsibility` |
| 16 | `error-throw-http-exceptions`, `db-use-transactions` |
| 17, 18, 21 | `arch-use-repository-pattern`, `perf-optimize-database`, `db-avoid-n-plus-one` |
| 20 | `arch-avoid-circular-deps`, `error-handle-async-errors` |
| 22 | `security-validate-all-input`, `api-use-pipes` |
| 23 | `test-mock-external-services`, `error-handle-async-errors`, `devops-use-config-module` |
| 24 | `security-validate-all-input`, `api-use-dto-serialization` |
| 25, 26 | `error-handle-async-errors`, `arch-use-events`, `devops-use-logging` |
| 27 | `test-e2e-supertest` |
| 29 | `api-use-dto-serialization` |
| 30 | `arch-use-repository-pattern`, `di-prefer-constructor-injection`, `test-use-testing-module` |
| 31 | `error-use-exception-filters`, `error-throw-http-exceptions`, `security-sanitize-output` |
| 32 | `devops-graceful-shutdown`, `error-handle-async-errors`, `perf-async-hooks` |

### Reglas ya cumplidas: no las toques

- `di-prefer-constructor-injection`: todo el backend inyecta por constructor. No hay un solo `@Inject()` sobre propiedad.
- `di-scope-awareness`: todo es singleton. No metas `Scope.REQUEST`: burbujea a todas las dependencias.
- `security-validate-all-input`: `ValidationPipe` global con `whitelist`, `forbidNonWhitelisted` y `transform` ya está en `main.ts`.
- `security-use-guards`: `GqlAuthGuard` global vía `APP_GUARD` con `@Public()`.
- `security-rate-limiting`: throttler global 100/min y `@Throttle({ default: { ttl: 60_000, limit: 10 } })` en `register`, `login` y `refreshToken`.
- `devops-use-config-module`: `@nestjs/config` con validación joi que falla al arrancar.
- `devops-use-logging`: `nest-winston` con JSON en producción.
- `db-use-migrations`: nunca `synchronize: true`.

### Reglas que no aplican, y por qué

- `api-use-dto-serialization`: la regla existe para APIs REST, donde devolver una entidad expone todas sus columnas. **Aquí no aplica igual**: en GraphQL code-first solo sale al cliente lo que lleva `@Field`, y `passwordHash` está marcado con `@HideField()`. Las columnas internas (`id`, `userId`, `expenseId`) no tienen `@Field` y por tanto son invisibles. Añadir una capa de DTOs de respuesta duplicaría el schema sin ganar nada. **No añadas `ClassSerializerInterceptor` ni DTOs de respuesta**, y si alguien lo propone en revisión, esta es la justificación. Lo que sí se respeta de la regla es su fondo: ningún tipo de salida expone un id interno (tareas 8, 12, 17, 18, 19).
- `api-versioning`: no hay consumidores externos todavía; el único cliente es la app, que se actualiza en el mismo commit. Versionar ahora sería ceremonia vacía.
- `micro-*` (`micro-use-patterns`, `micro-use-health-checks`, `micro-use-queues`): no hay microservicios ni colas. `micro-use-health-checks` sería útil al desplegar (`/health/live` y `/health/ready` separados), pero el despliegue está fuera del alcance de este plan; queda anotado como deuda.
- `perf-use-caching`, `perf-lazy-loading`: prematuro. El único cálculo que podría pedir caché es el `planned` del mes en curso, y la tarea 21 documenta cuándo y cómo cachearlo si llega a molestar.
- `di-use-interfaces-tokens`, `di-interface-segregation`, `di-liskov-substitution`: no hay ninguna interfaz con dos implementaciones, así que no hay token que crear. Aplican a los mocks de los tests, y ahí sí: **un mock debe devolver la misma forma y lanzar las mismas excepciones que el real** (`di-liskov-substitution`). Los tests de este plan lo cumplen.

---

## File Structure

### Se crean

| Archivo | Responsabilidad |
|---|---|
| `src/common/types/success-response.type.ts` | `SuccessResponse` + helpers `ok()` / `noop()` |
| `src/common/utils/month-window.util.ts` | Aritmética de `YYYY-MM`: límites del mes, solape de vigencia, mes/hora/día actual en una zona |
| `src/common/utils/month-window.util.spec.ts` | Tests de lo anterior |
| `src/core/core.module.ts` | Agrupa auth + users + users-config |
| `src/goals/goals.module.ts` | Agrupador del módulo Metas (reemplaza al actual, que pasa a `goal/goal.module.ts`) |
| `src/goals/events/goals.events.ts` | Constantes de nombres de evento `goals.*` |
| `src/finance/finance.module.ts` | Agrupador del módulo Finanzas |
| `src/finance/events/finance.events.ts` | Constantes `finance.*` |
| `src/finance/expense-month/types/expense-month-plan.type.ts` | `ExpenseMonthPlanItem` + `ExpenseMonthPlan` |
| `src/finance/expense-month/expense-month.repository.ts` | Query del plan del mes y agregados de gastos |
| `src/finance/income-month/types/income-month-plan.type.ts` | `IncomeMonthPlanItem` + `IncomeMonthPlan` |
| `src/finance/income-month/income-month.repository.ts` | Idem para ingresos |
| `src/push-notifications/entities/push-token.entity.ts` | Entidad `PushToken` |
| `src/push-notifications/dto/register-push-token.input.ts` | Input de registro |
| `src/push-notifications/push-notifications.module.ts` | Módulo |
| `src/push-notifications/push-notifications.service.ts` | Envío a Expo Push API + limpieza de tokens muertos |
| `src/push-notifications/push-notifications.resolver.ts` | `registerPushToken` / `unregisterPushToken` |
| `src/push-notifications/push-notifications.listener.ts` | Escucha `goals.goal.completed` |
| `src/push-notifications/push-reminders.service.ts` | Los dos crons (recordatorio diario, gasto próximo) |
| `src/push-notifications/push-reminders.repository.ts` | Las dos queries de los crons |
| `src/module-boundaries.spec.ts` | Guardia: ningún archivo de un dominio importa del otro. Va en `src/` porque el Jest unitario tiene `rootDir: "src"` |
| `test/integration.e2e-spec.ts` | e2e de los criterios de aceptación del backend |

### Se mueven (sin cambiar contenido salvo imports)

| Desde | Hasta |
|---|---|
| `src/auth/**` | `src/core/auth/**` |
| `src/users/**` | `src/core/users/**` |
| `src/users-config/**` | `src/core/users-config/**` |
| `src/goals/{dto,entities,goals.module.ts,goals.resolver.ts,goals.service.ts}` | `src/goals/goal/{dto,entities,goal.module.ts,goal.resolver.ts,goal.service.ts}` |
| `src/transactions/**` | `src/goals/transaction/**` |
| `src/history-goals/**` | `src/goals/history/**` |
| `src/analytics-goals/**` | `src/goals/analytics/**` |
| `src/fixed-expenses/**` | `src/finance/fixed-expense/**` |
| `src/incomes/**` | `src/finance/income/**` |
| `src/month-expense-status/**` | `src/finance/expense-month/**` |
| `src/month-income-status/**` | `src/finance/income-month/**` |
| `src/history-finance/**` | `src/finance/history/**` |
| `src/analytics-finance/**` | `src/finance/analytics/**` |

### Se modifican

| Archivo | Cambio |
|---|---|
| `src/app.module.ts` | Pasa de 14 imports de dominio a 4 |
| `src/database/migrations/1779322615852-InitSchema.ts` | Se regenera con las columnas nuevas |
| `src/core/users/entities/user.entity.ts` | + `timezone` |
| `src/core/users/dto/update-user.input.ts` | + `timezone` |
| `src/core/auth/dto/register.input.ts` | + `timezone` |
| `src/goals/goal/entities/goal.entity.ts` | + `completedAt` |
| `src/goals/transaction/entities/transaction.entity.ts` | + `goalUuid` (campo GraphQL, no columna) |
| `src/goals/history/entities/history-goal.entity.ts` | + `goalUuid`, `transactionUuid`; ocultar ids internos |
| `src/finance/history/entities/history-finance.entity.ts` | + `entityUuid`; ocultar id interno |
| `src/finance/fixed-expense/entities/fixed-expense.entity.ts` | + `activeFrom`, `activeTo` |
| `src/finance/income/entities/income.entity.ts` | + `activeFrom`, `activeTo` |
| `src/finance/expense-month/entities/month-expense-status.entity.ts` | + `amount`; deja de ser `@ObjectType` público |
| `src/finance/income-month/entities/month-income-status.entity.ts` | Idem |
| `.env.example` | + `EXPO_PUSH_URL` |
| `src/config/env.validation.ts` | + validación de `EXPO_PUSH_URL` |
| `README.md` | Árbol de módulos y run book actualizados |

### No se toca

`src/achievements/**`, `src/user-achievements/**`, `src/database/seeds/achievements.seed.ts`, `src/health.resolver.ts`, `src/main.ts`, `src/common/guards/**`, `src/common/interceptors/**`, `src/common/dto/cursor-pagination.input.ts`, `src/common/entities/base.entity.ts`.

---

## Fase 0 — Cimientos

### Task 1: Baseline verde y `SuccessResponse`

**Files:**
- Create: `src/common/types/success-response.type.ts`
- Modify: `.gitignore` (verificar que `src/schema.gql` no está ignorado — si lo está, dejarlo así)

**Interfaces:**
- Consumes: nada.
- Produces: `SuccessResponse` (clase `@ObjectType` con `status: string`, `message?: string | null`, `uuid?: string | null`), y las funciones `ok(uuid?: string, message?: string): SuccessResponse` y `noop(message?: string): SuccessResponse`. Las usan las tareas 13, 19, 24.

- [ ] **Step 1: Comprobar en qué rama estás**

```bash
git branch --show-current
git status --short
```

**No crees ramas ni commitees.** Trabaja sobre la rama que el usuario tenga puesta. Si el árbol viene con cambios sin commitear que no son tuyos, para y avisa antes de tocar nada.

- [ ] **Step 2: Comprobar que el punto de partida está verde**

```bash
yarn install
yarn build
yarn test
```

Esperado: `yarn build` termina sin errores y `yarn test` pasa (hoy hay dos suites: `gql-auth.guard.spec.ts` y `auth.service.spec.ts`). Si algo falla aquí, **para y repórtalo**: no es culpa de este plan y hay que arreglarlo antes de seguir.

- [ ] **Step 3: Escribir el tipo `SuccessResponse`**

```ts
// src/common/types/success-response.type.ts
import { Field, ID, ObjectType } from "@nestjs/graphql";

@ObjectType()
export class SuccessResponse {
  @Field(() => String)
  status!: string;

  @Field(() => String, { nullable: true })
  message?: string | null;

  @Field(() => ID, { nullable: true })
  uuid?: string | null;
}

export const ok = (uuid?: string, message?: string): SuccessResponse => ({
  status: "ok",
  uuid: uuid ?? null,
  message: message ?? null,
});

export const noop = (message?: string): SuccessResponse => ({
  status: "noop",
  uuid: null,
  message: message ?? null,
});
```

- [ ] **Step 4: Comprobar que compila**

```bash
yarn build
```

Esperado: sin errores. El tipo todavía no aparece en `src/schema.gql` porque ningún resolver lo devuelve — es correcto: GraphQL code-first solo emite tipos alcanzables.

- [ ] **Step 5: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 2: Utilidades de mes y vigencia

Esta es la aritmética que sostiene todo el módulo de Finanzas. Se escribe con TDD porque los errores de borde de mes son invisibles a simple vista y carísimos de depurar después.

**Files:**
- Create: `src/common/utils/month-window.util.ts`
- Test: `src/common/utils/month-window.util.spec.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `monthStart(monthKey: string): string` → `"2026-03"` → `"2026-03-01"`
  - `monthEnd(monthKey: string): string` → `"2026-03"` → `"2026-03-31"`
  - `isMonthKey(value: string): boolean`
  - `isActiveInMonth(activeFrom: string, activeTo: string | null, monthKey: string): boolean`
  - `currentMonthKey(timeZone: string, now?: Date): string`
  - `currentHourInZone(timeZone: string, now?: Date): number`
  - `currentDayInZone(timeZone: string, now?: Date): number`
  - `previousMonthKey(monthKey: string): string`

  Las usan las tareas 14, 15, 16, 17, 18, 20, 26.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// src/common/utils/month-window.util.spec.ts
import {
  currentDayInZone,
  currentHourInZone,
  currentMonthKey,
  isActiveInMonth,
  isMonthKey,
  monthEnd,
  monthStart,
  previousMonthKey,
} from "./month-window.util";

describe("month-window", () => {
  describe("monthStart", () => {
    it("devuelve el primer dia del mes", () => {
      expect(monthStart("2026-03")).toBe("2026-03-01");
    });
  });

  describe("monthEnd", () => {
    it("resuelve un mes de 31 dias", () => {
      expect(monthEnd("2026-03")).toBe("2026-03-31");
    });

    it("resuelve un mes de 30 dias", () => {
      expect(monthEnd("2026-04")).toBe("2026-04-30");
    });

    it("resuelve febrero en anio no bisiesto", () => {
      expect(monthEnd("2026-02")).toBe("2026-02-28");
    });

    it("resuelve febrero en anio bisiesto", () => {
      expect(monthEnd("2028-02")).toBe("2028-02-29");
    });

    it("resuelve diciembre sin saltar de anio", () => {
      expect(monthEnd("2026-12")).toBe("2026-12-31");
    });
  });

  describe("isMonthKey", () => {
    it.each(["2026-01", "2026-12", "1999-07"])("acepta %s", (value) => {
      expect(isMonthKey(value)).toBe(true);
    });

    it.each(["2026-13", "2026-00", "2026-1", "26-01", "2026-03-01", "", "abcd-ef"])(
      "rechaza %s",
      (value) => {
        expect(isMonthKey(value)).toBe(false);
      },
    );
  });

  describe("isActiveInMonth", () => {
    it("incluye el mes en que empieza", () => {
      expect(isActiveInMonth("2026-03-01", null, "2026-03")).toBe(true);
    });

    it("incluye los meses posteriores cuando no hay baja", () => {
      expect(isActiveInMonth("2026-03-01", null, "2026-09")).toBe(true);
    });

    it("excluye los meses anteriores al inicio", () => {
      expect(isActiveInMonth("2026-03-01", null, "2026-02")).toBe(false);
    });

    it("incluye el mes de la baja", () => {
      expect(isActiveInMonth("2026-03-01", "2026-06-30", "2026-06")).toBe(true);
    });

    it("excluye los meses posteriores a la baja", () => {
      expect(isActiveInMonth("2026-03-01", "2026-06-30", "2026-07")).toBe(false);
    });

    it("incluye un mes que la ventana solapa solo en parte", () => {
      expect(isActiveInMonth("2026-03-15", "2026-03-20", "2026-03")).toBe(true);
    });
  });

  describe("currentMonthKey", () => {
    it("usa la zona horaria para decidir el mes", () => {
      // 2026-04-01T02:00Z sigue siendo marzo en Guatemala (UTC-6)
      const instant = new Date("2026-04-01T02:00:00Z");
      expect(currentMonthKey("America/Guatemala", instant)).toBe("2026-03");
      expect(currentMonthKey("UTC", instant)).toBe("2026-04");
    });
  });

  describe("currentHourInZone", () => {
    it("devuelve la hora local en formato 0-23", () => {
      const instant = new Date("2026-04-01T02:00:00Z");
      expect(currentHourInZone("America/Guatemala", instant)).toBe(20);
      expect(currentHourInZone("UTC", instant)).toBe(2);
    });

    it("devuelve 0 a medianoche local, no 24", () => {
      const instant = new Date("2026-04-01T00:00:00Z");
      expect(currentHourInZone("UTC", instant)).toBe(0);
    });
  });

  describe("currentDayInZone", () => {
    it("devuelve el dia del mes local", () => {
      const instant = new Date("2026-04-01T02:00:00Z");
      expect(currentDayInZone("America/Guatemala", instant)).toBe(31);
      expect(currentDayInZone("UTC", instant)).toBe(1);
    });
  });

  describe("previousMonthKey", () => {
    it("resta un mes", () => {
      expect(previousMonthKey("2026-03")).toBe("2026-02");
    });

    it("salta de anio en enero", () => {
      expect(previousMonthKey("2026-01")).toBe("2025-12");
    });
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

```bash
yarn test src/common/utils/month-window.util.spec.ts
```

Esperado: FAIL con `Cannot find module './month-window.util'`.

- [ ] **Step 3: Implementar las utilidades**

```ts
// src/common/utils/month-window.util.ts

const MONTH_KEY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** true si el valor tiene forma YYYY-MM con un mes real. */
export const isMonthKey = (value: string): boolean => MONTH_KEY_PATTERN.test(value);

/** Primer dia del mes, como YYYY-MM-DD. */
export const monthStart = (monthKey: string): string => `${monthKey}-01`;

/** Ultimo dia del mes, como YYYY-MM-DD. */
export const monthEnd = (monthKey: string): string => {
  const [year, month] = monthKey.split("-").map(Number);
  // Date.UTC cuenta los meses desde 0, asi que el dia 0 del mes siguiente
  // es el ultimo dia de este mes.
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${monthKey}-${String(lastDay).padStart(2, "0")}`;
};

/**
 * true si la ventana de vigencia solapa el mes. Las fechas son YYYY-MM-DD, que
 * se comparan bien como texto sin convertirlas a Date.
 */
export const isActiveInMonth = (
  activeFrom: string,
  activeTo: string | null,
  monthKey: string,
): boolean =>
  activeFrom <= monthEnd(monthKey) && (activeTo === null || activeTo >= monthStart(monthKey));

const partsInZone = (
  timeZone: string,
  now: Date,
  options: Intl.DateTimeFormatOptions,
): Record<string, string> => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, ...options }).formatToParts(now);
  return parts.reduce<Record<string, string>>((acc, part) => {
    acc[part.type] = part.value;
    return acc;
  }, {});
};

/** Mes en curso (YYYY-MM) en la zona indicada. */
export const currentMonthKey = (timeZone: string, now: Date = new Date()): string => {
  const { year, month } = partsInZone(timeZone, now, { year: "numeric", month: "2-digit" });
  return `${year}-${month}`;
};

/** Hora en curso (0-23) en la zona indicada. */
export const currentHourInZone = (timeZone: string, now: Date = new Date()): number => {
  // hourCycle h23 evita que medianoche salga como 24.
  const { hour } = partsInZone(timeZone, now, { hour: "2-digit", hourCycle: "h23" });
  return Number(hour);
};

/** Dia del mes en curso (1-31) en la zona indicada. */
export const currentDayInZone = (timeZone: string, now: Date = new Date()): number => {
  const { day } = partsInZone(timeZone, now, { day: "2-digit" });
  return Number(day);
};

/** Mes anterior a la clave dada. */
export const previousMonthKey = (monthKey: string): string => {
  const [year, month] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

```bash
yarn test src/common/utils/month-window.util.spec.ts
```

Esperado: PASS, 20 tests.

- [ ] **Step 5: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

## Fase 1 — Reestructura en dos módulos

Esta fase **no cambia ni una línea de comportamiento**. La prueba de que salió bien es doble: `yarn build` y `yarn test` siguen verdes, y `src/schema.gql` regenerado queda **idéntico** al que ya está commiteado. Si el SDL cambia, algo se movió de más.

Antes de empezar la fase, asegúrate de que Postgres está arriba y que el schema commiteado está limpio:

```bash
git checkout -- src/schema.gql
git status --short
```

Esperado: `src/schema.gql` sin cambios pendientes.

### Task 3: Mover auth, users y users-config a `src/core/`

**Files:**
- Create: `src/core/core.module.ts`
- Move: `src/auth/` → `src/core/auth/`, `src/users/` → `src/core/users/`, `src/users-config/` → `src/core/users-config/`
- Modify: `src/app.module.ts`
- Modify (automático por sed): todos los `.ts` de `src/` y `test/` que importen `@/auth/`, `@/users/` o `@/users-config/`

**Interfaces:**
- Consumes: nada.
- Produces: `CoreModule` en `src/core/core.module.ts`, que importa y exporta `UsersModule`, `UsersConfigModule` y `AuthModule`. Las rutas de import pasan a `@/core/auth/...`, `@/core/users/...`, `@/core/users-config/...`. Las tareas 4, 5, 6, 13, 19, 22, 24 importan `User` desde `@/core/users/entities/user.entity` y `CurrentUser` desde `@/core/auth/decorators/user.decorators`.

- [ ] **Step 1: Mover las tres carpetas con git mv**

```bash
mkdir -p src/core
git mv src/auth src/core/auth
git mv src/users src/core/users
git mv src/users-config src/core/users-config
```

- [ ] **Step 2: Reescribir las rutas de import en todo el repo**

```bash
grep -rl '@/auth/\|@/users/\|@/users-config/' src test --include=*.ts \
  | xargs sed -i 's|@/users-config/|@/core/users-config/|g; s|@/users/|@/core/users/|g; s|@/auth/|@/core/auth/|g'
```

Comprueba que no quedó ninguna ruta vieja (`@/user-achievements/` NO debe aparecer aquí, el patrón lleva la barra final a propósito):

```bash
grep -rn '@/auth/\|@/users/\|@/users-config/' src test --include=*.ts
```

Esperado: ninguna coincidencia.

- [ ] **Step 3: Escribir el módulo agrupador de core**

```ts
// src/core/core.module.ts
import { Module } from "@nestjs/common";

import { AuthModule } from "./auth/auth.module";
import { UsersConfigModule } from "./users-config/users-config.module";
import { UsersModule } from "./users/users.module";

@Module({
  imports: [UsersModule, UsersConfigModule, AuthModule],
  exports: [UsersModule, UsersConfigModule, AuthModule],
})
export class CoreModule {}
```

- [ ] **Step 4: Sustituir los tres imports en `AppModule` por `CoreModule`**

En `src/app.module.ts`, borra estas tres líneas de import:

```ts
import { UsersModule } from './users/users.module';
import { UsersConfigModule } from './users-config/users-config.module';
import { AuthModule } from './auth/auth.module';
```

y pon en su lugar:

```ts
import { CoreModule } from "./core/core.module";
```

Después, en el array `imports` del `@Module`, sustituye estas tres entradas:

```ts
    UsersModule,
    UsersConfigModule,
    AuthModule,
```

por una sola:

```ts
    CoreModule,
```

- [ ] **Step 5: Verificar build y tests**

```bash
yarn build
yarn test
```

Esperado: build sin errores; los dos suites de auth siguen pasando (ahora en `src/core/auth/`).

- [ ] **Step 6: Verificar que el SDL no cambió**

Arranca el backend, espera a que escriba el schema, y córtalo:

```bash
yarn start:dev
```

Cuando veas en el log `Nest application successfully started`, corta con `Ctrl+C` y comprueba:

```bash
git diff --stat src/schema.gql
```

Esperado: **sin salida**. Si `src/schema.gql` cambió, un resolver quedó fuera del árbol de módulos: revisa el array `imports` de `CoreModule`.

- [ ] **Step 7: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 4: Mover el dominio Metas a `src/goals/`

**Files:**
- Create: `src/goals/goals.module.ts` (agrupador nuevo)
- Move: los archivos de `src/goals/` a `src/goals/goal/`; `src/transactions/` → `src/goals/transaction/`; `src/history-goals/` → `src/goals/history/`; `src/analytics-goals/` → `src/goals/analytics/`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `CoreModule` (Task 3).
- Produces: `GoalsModule` en `src/goals/goals.module.ts`, único punto de entrada del dominio. Dentro: `GoalModule` (`src/goals/goal/goal.module.ts`, exporta `GoalService` y `TypeOrmModule`), `TransactionsModule`, `HistoryGoalsModule`, `AnalyticsGoalsModule`. La clase `GoalsService` pasa a llamarse `GoalService` y vive en `src/goals/goal/goal.service.ts`. La entidad `Goal` queda en `@/goals/goal/entities/goal.entity`. Las tareas 10, 11, 12, 13, 21 trabajan dentro de este árbol.

- [ ] **Step 1: Mover los archivos de la entidad Goal a su subcarpeta**

```bash
mkdir -p src/goals/goal
git mv src/goals/dto src/goals/goal/dto
git mv src/goals/entities src/goals/goal/entities
git mv src/goals/goals.module.ts src/goals/goal/goal.module.ts
git mv src/goals/goals.resolver.ts src/goals/goal/goal.resolver.ts
git mv src/goals/goals.service.ts src/goals/goal/goal.service.ts
```

- [ ] **Step 2: Mover los otros tres submódulos del dominio**

```bash
git mv src/transactions src/goals/transaction
git mv src/history-goals src/goals/history
git mv src/analytics-goals src/goals/analytics
```

- [ ] **Step 3: Reescribir rutas de import y renombrar `GoalsService` → `GoalService`**

```bash
grep -rl '@/goals/\|@/transactions/\|@/history-goals/\|@/analytics-goals/' src test --include=*.ts \
  | xargs sed -i 's|@/goals/entities/|@/goals/goal/entities/|g; s|@/goals/dto/|@/goals/goal/dto/|g; s|@/transactions/|@/goals/transaction/|g; s|@/history-goals/|@/goals/history/|g; s|@/analytics-goals/|@/goals/analytics/|g'

grep -rl 'GoalsService' src --include=*.ts | xargs sed -i 's|GoalsService|GoalService|g'
grep -rl '"./goals.service"' src --include=*.ts | xargs sed -i 's|"./goals.service"|"./goal.service"|g'
grep -rl '"./goals.resolver"' src --include=*.ts | xargs sed -i 's|"./goals.resolver"|"./goal.resolver"|g'
```

Ojo: el sed de `GoalsService` **no** debe tocar `AnalyticsGoalsService` ni `HistoryGoalsService`. Verifícalo:

```bash
grep -rn "AnalyticsGoalService\|HistoryGoalService" src
```

Esperado: ninguna coincidencia (si aparece alguna, el sed comió de más: corrígelas a mano devolviéndoles la `s`).

- [ ] **Step 4: Renombrar la clase del módulo de la entidad**

En `src/goals/goal/goal.module.ts`, renombra la clase `GoalsModule` a `GoalModule` (el nombre `GoalsModule` queda libre para el agrupador):

```ts
export class GoalModule {}
```

- [ ] **Step 5: Escribir el módulo agrupador del dominio**

```ts
// src/goals/goals.module.ts
import { Module } from "@nestjs/common";

import { AnalyticsGoalsModule } from "./analytics/analytics-goals.module";
import { GoalModule } from "./goal/goal.module";
import { HistoryGoalsModule } from "./history/history-goals.module";
import { TransactionsModule } from "./transaction/transactions.module";

/**
 * Modulo Metas. Unico punto de entrada del dominio: AppModule importa esto y
 * nada mas del dominio. No importa nada de src/finance.
 */
@Module({
  imports: [GoalModule, TransactionsModule, HistoryGoalsModule, AnalyticsGoalsModule],
  exports: [GoalModule, TransactionsModule, HistoryGoalsModule, AnalyticsGoalsModule],
})
export class GoalsModule {}
```

- [ ] **Step 6: Reducir los cuatro imports de `AppModule` a uno**

En `src/app.module.ts`, borra:

```ts
import { GoalsModule } from './goals/goals.module';
import { TransactionsModule } from './transactions/transactions.module';
import { HistoryGoalsModule } from './history-goals/history-goals.module';
import { AnalyticsGoalsModule } from './analytics-goals/analytics-goals.module';
```

y pon:

```ts
import { GoalsModule } from "./goals/goals.module";
```

En el array `imports`, sustituye:

```ts
    GoalsModule,
    TransactionsModule,
    ...
    HistoryGoalsModule,
    ...
    AnalyticsGoalsModule,
```

dejando solo `GoalsModule,` (quita `TransactionsModule`, `HistoryGoalsModule` y `AnalyticsGoalsModule` de la lista).

- [ ] **Step 7: Verificar build, tests y SDL intacto**

```bash
yarn build
yarn test
yarn start:dev
```

Corta con `Ctrl+C` tras `Nest application successfully started` y comprueba:

```bash
git diff --stat src/schema.gql
```

Esperado: build sin errores, tests verdes, **y ninguna diferencia en el SDL**.

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 5: Mover el dominio Finanzas a `src/finance/`

**Files:**
- Create: `src/finance/finance.module.ts`
- Move: `src/fixed-expenses/` → `src/finance/fixed-expense/`; `src/incomes/` → `src/finance/income/`; `src/month-expense-status/` → `src/finance/expense-month/`; `src/month-income-status/` → `src/finance/income-month/`; `src/history-finance/` → `src/finance/history/`; `src/analytics-finance/` → `src/finance/analytics/`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `CoreModule` (Task 3).
- Produces: `FinanceModule` en `src/finance/finance.module.ts`, único punto de entrada del dominio. Dentro: `FixedExpensesModule`, `IncomesModule`, `MonthExpenseStatusModule`, `MonthIncomeStatusModule`, `HistoryFinanceModule`, `AnalyticsFinanceModule`. La entidad `FixedExpense` queda en `@/finance/fixed-expense/entities/fixed-expense.entity` y `Income` en `@/finance/income/entities/income.entity`. Las tareas 14 a 20 trabajan dentro de este árbol.

- [ ] **Step 1: Mover las seis carpetas**

```bash
mkdir -p src/finance
git mv src/fixed-expenses src/finance/fixed-expense
git mv src/incomes src/finance/income
git mv src/month-expense-status src/finance/expense-month
git mv src/month-income-status src/finance/income-month
git mv src/history-finance src/finance/history
git mv src/analytics-finance src/finance/analytics
```

- [ ] **Step 2: Reescribir las rutas de import**

```bash
grep -rl '@/fixed-expenses/\|@/incomes/\|@/month-expense-status/\|@/month-income-status/\|@/history-finance/\|@/analytics-finance/' src test --include=*.ts \
  | xargs sed -i 's|@/fixed-expenses/|@/finance/fixed-expense/|g; s|@/incomes/|@/finance/income/|g; s|@/month-expense-status/|@/finance/expense-month/|g; s|@/month-income-status/|@/finance/income-month/|g; s|@/history-finance/|@/finance/history/|g; s|@/analytics-finance/|@/finance/analytics/|g'
```

Verifica que no quedó ninguna ruta vieja:

```bash
grep -rn '@/fixed-expenses/\|@/incomes/\|@/month-expense-status/\|@/month-income-status/\|@/history-finance/\|@/analytics-finance/' src test --include=*.ts
```

Esperado: ninguna coincidencia.

- [ ] **Step 3: Escribir el módulo agrupador del dominio**

```ts
// src/finance/finance.module.ts
import { Module } from "@nestjs/common";

import { AnalyticsFinanceModule } from "./analytics/analytics-finance.module";
import { MonthExpenseStatusModule } from "./expense-month/month-expense-status.module";
import { FixedExpensesModule } from "./fixed-expense/fixed-expenses.module";
import { HistoryFinanceModule } from "./history/history-finance.module";
import { MonthIncomeStatusModule } from "./income-month/month-income-status.module";
import { IncomesModule } from "./income/incomes.module";

/**
 * Modulo Finanzas. Unico punto de entrada del dominio: AppModule importa esto y
 * nada mas del dominio. No importa nada de src/goals.
 */
@Module({
  imports: [
    FixedExpensesModule,
    IncomesModule,
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
    HistoryFinanceModule,
    AnalyticsFinanceModule,
  ],
  exports: [
    FixedExpensesModule,
    IncomesModule,
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
    HistoryFinanceModule,
    AnalyticsFinanceModule,
  ],
})
export class FinanceModule {}
```

- [ ] **Step 4: Reducir los seis imports de `AppModule` a uno**

En `src/app.module.ts`, borra:

```ts
import { FixedExpensesModule } from './fixed-expenses/fixed-expenses.module';
import { IncomesModule } from './incomes/incomes.module';
import { MonthExpenseStatusModule } from './month-expense-status/month-expense-status.module';
import { MonthIncomeStatusModule } from './month-income-status/month-income-status.module';
import { HistoryFinanceModule } from './history-finance/history-finance.module';
import { AnalyticsFinanceModule } from './analytics-finance/analytics-finance.module';
```

y pon:

```ts
import { FinanceModule } from "./finance/finance.module";
```

En el array `imports`, quita esas seis entradas y deja `FinanceModule,`.

El array `imports` debe quedar así (ojo: `AchievementsModule` y `UserAchievementsModule` se quedan, están fuera de alcance):

```ts
    CoreModule,
    GoalsModule,
    FinanceModule,
    AchievementsModule,
    UserAchievementsModule,
```

- [ ] **Step 5: Verificar build, tests y SDL intacto**

```bash
yarn build
yarn test
yarn start:dev
```

Corta tras el arranque y comprueba:

```bash
git diff --stat src/schema.gql
```

Esperado: sin diferencias en el SDL.

- [ ] **Step 6: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 6: Nombres de evento con prefijo de dominio

Hoy los eventos son cadenas sueltas (`"goal.created"`, `"expense.status.changed"`) repetidas en emisores y listeners. Se convierten en constantes con prefijo de dominio, para que un typo sea un error de compilación y para que un listener de Finanzas no pueda capturar un evento de Metas.

**Files:**
- Create: `src/goals/events/goals.events.ts`, `src/finance/events/finance.events.ts`
- Modify: `src/goals/goal/goal.service.ts`, `src/goals/transaction/transactions.service.ts`, `src/goals/history/history-goals.listener.ts`, `src/goals/analytics/analytics-goals.listener.ts`, `src/finance/fixed-expense/fixed-expenses.service.ts`, `src/finance/income/incomes.service.ts`, `src/finance/expense-month/month-expense-status.service.ts`, `src/finance/income-month/month-income-status.service.ts`, `src/finance/history/history-finance.listener.ts`, `src/finance/analytics/analytics-finance.listener.ts`

**Interfaces:**
- Consumes: la estructura de carpetas de las tareas 4 y 5.
- Produces:
  - `GOALS_EVENTS` con las claves `GOAL_CREATED`, `GOAL_UPDATED`, `GOAL_DELETED`, `GOAL_COMPLETED`, `TRANSACTION_CREATED`, `TRANSACTION_DELETED` y valores `"goals.goal.created"`, `"goals.goal.updated"`, `"goals.goal.deleted"`, `"goals.goal.completed"`, `"goals.transaction.created"`, `"goals.transaction.deleted"`.
  - `FINANCE_EVENTS` con `EXPENSE_CREATED`, `EXPENSE_UPDATED`, `EXPENSE_DELETED`, `EXPENSE_STATUS_CHANGED`, `INCOME_CREATED`, `INCOME_UPDATED`, `INCOME_DELETED`, `INCOME_STATUS_CHANGED` y valores `"finance.expense.created"` … `"finance.income.status.changed"`.

  La tarea 25 escucha `GOALS_EVENTS.GOAL_COMPLETED`.

- [ ] **Step 1: Escribir las constantes de Metas**

```ts
// src/goals/events/goals.events.ts

/**
 * Nombres de los eventos del dominio Metas. El prefijo "goals." garantiza que
 * un listener de otro dominio no pueda capturarlos por accidente.
 */
export const GOALS_EVENTS = {
  GOAL_CREATED: "goals.goal.created",
  GOAL_UPDATED: "goals.goal.updated",
  GOAL_DELETED: "goals.goal.deleted",
  GOAL_COMPLETED: "goals.goal.completed",
  TRANSACTION_CREATED: "goals.transaction.created",
  TRANSACTION_DELETED: "goals.transaction.deleted",
} as const;
```

- [ ] **Step 2: Escribir las constantes de Finanzas**

```ts
// src/finance/events/finance.events.ts

/**
 * Nombres de los eventos del dominio Finanzas. El prefijo "finance." garantiza
 * que un listener de otro dominio no pueda capturarlos por accidente.
 */
export const FINANCE_EVENTS = {
  EXPENSE_CREATED: "finance.expense.created",
  EXPENSE_UPDATED: "finance.expense.updated",
  EXPENSE_DELETED: "finance.expense.deleted",
  EXPENSE_STATUS_CHANGED: "finance.expense.status.changed",
  INCOME_CREATED: "finance.income.created",
  INCOME_UPDATED: "finance.income.updated",
  INCOME_DELETED: "finance.income.deleted",
  INCOME_STATUS_CHANGED: "finance.income.status.changed",
} as const;
```

- [ ] **Step 3: Sustituir las cadenas por las constantes en Metas**

Cambia las cadenas literales por la constante, tanto en los `this.events.emit(...)` como en los `@OnEvent(...)`:

```bash
grep -rl '"goal\.\|"transaction\.' src/goals --include=*.ts \
  | xargs sed -i 's|"goal\.created"|GOALS_EVENTS.GOAL_CREATED|g; s|"goal\.updated"|GOALS_EVENTS.GOAL_UPDATED|g; s|"goal\.deleted"|GOALS_EVENTS.GOAL_DELETED|g; s|"goal\.completed"|GOALS_EVENTS.GOAL_COMPLETED|g; s|"transaction\.created"|GOALS_EVENTS.TRANSACTION_CREATED|g; s|"transaction\.deleted"|GOALS_EVENTS.TRANSACTION_DELETED|g'
```

Después añade el import en cada archivo que quedó usando `GOALS_EVENTS`. Para saber cuáles son:

```bash
grep -rl 'GOALS_EVENTS' src/goals --include=*.ts
```

En cada uno de esos archivos, añade junto a los otros imports de `@/`:

```ts
import { GOALS_EVENTS } from "@/goals/events/goals.events";
```

- [ ] **Step 4: Sustituir las cadenas por las constantes en Finanzas**

```bash
grep -rl '"expense\.\|"income\.' src/finance --include=*.ts \
  | xargs sed -i 's|"expense\.created"|FINANCE_EVENTS.EXPENSE_CREATED|g; s|"expense\.updated"|FINANCE_EVENTS.EXPENSE_UPDATED|g; s|"expense\.deleted"|FINANCE_EVENTS.EXPENSE_DELETED|g; s|"expense\.status\.changed"|FINANCE_EVENTS.EXPENSE_STATUS_CHANGED|g; s|"income\.created"|FINANCE_EVENTS.INCOME_CREATED|g; s|"income\.updated"|FINANCE_EVENTS.INCOME_UPDATED|g; s|"income\.deleted"|FINANCE_EVENTS.INCOME_DELETED|g; s|"income\.status\.changed"|FINANCE_EVENTS.INCOME_STATUS_CHANGED|g'
```

Y el import en cada archivo que quedó usando `FINANCE_EVENTS`:

```bash
grep -rl 'FINANCE_EVENTS' src/finance --include=*.ts
```

```ts
import { FINANCE_EVENTS } from "@/finance/events/finance.events";
```

- [ ] **Step 5: Comprobar que no quedó ninguna cadena suelta**

```bash
grep -rn '@OnEvent("' src
grep -rn "emit(\"" src
```

Esperado: ninguna coincidencia en `src/goals` ni en `src/finance`. (Si `src/achievements` o `src/user-achievements` tuvieran alguna, se dejan: están fuera de alcance.)

- [ ] **Step 6: Verificar build y tests**

```bash
yarn build
yarn test
```

Esperado: sin errores.

- [ ] **Step 7: Verificar en caliente que los listeners siguen enganchados**

Los nombres de evento no aparecen en el SDL, así que el `git diff` del schema no prueba nada aquí. Hay que comprobarlo con datos. Arranca el backend:

```bash
yarn start:dev
```

En el Playground (`http://localhost:4000/graphql`), registra un usuario, crea una meta y consulta el historial:

```graphql
mutation { register(input: { email: "eventos@test.com", password: "password123", firstName: "Eventos" }) { accessToken } }
```

Con el `accessToken` en la cabecera `Authorization: Bearer <token>`:

```graphql
mutation { createGoal(input: { name: "Prueba eventos", targetAmount: 100 }) { uuid } }
```

```graphql
query { historyGoals { edges { node { action goalName } } } }
```

Esperado: una entrada con `action: GOAL_CREATED` y `goalName: "Prueba eventos"`. Si el historial sale vacío, el listener perdió su evento: revisa que el `@OnEvent` y el `emit` usen la misma constante.

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 7: Guardia de independencia entre módulos

Un test que falla si alguien vuelve a acoplar los dominios. Es la única forma de que la separación no se erosione con el tiempo.

**Files:**
- Test: `src/module-boundaries.spec.ts`

**Interfaces:**
- Consumes: la estructura de las tareas 3, 4 y 5.
- Produces: nada que consuma otra tarea. Es una red de seguridad permanente.

- [ ] **Step 1: Escribir el test**

```ts
// src/module-boundaries.spec.ts
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const SRC = join(__dirname);

const collectTsFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return collectTsFiles(full);
    return full.endsWith(".ts") ? [full] : [];
  });

const importsOf = (file: string): string[] => {
  const source = readFileSync(file, "utf8");
  return [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
};

describe("limites entre modulos de dominio", () => {
  it("ningun archivo de Metas importa de Finanzas", () => {
    const offenders = collectTsFiles(join(SRC, "goals"))
      .flatMap((file) =>
        importsOf(file)
          .filter((spec) => spec.startsWith("@/finance/") || spec.includes("../finance/"))
          .map((spec) => `${file} -> ${spec}`),
      );
    expect(offenders).toEqual([]);
  });

  it("ningun archivo de Finanzas importa de Metas", () => {
    const offenders = collectTsFiles(join(SRC, "finance"))
      .flatMap((file) =>
        importsOf(file)
          .filter((spec) => spec.startsWith("@/goals/") || spec.includes("../goals/"))
          .map((spec) => `${file} -> ${spec}`),
      );
    expect(offenders).toEqual([]);
  });

  it("AppModule importa los dominios solo por su modulo agrupador", () => {
    const appModule = readFileSync(join(SRC, "app.module.ts"), "utf8");
    const domainImports = importsOf(join(SRC, "app.module.ts")).filter(
      (spec) => spec.includes("/goals/") || spec.includes("/finance/") || spec.includes("/core/"),
    );
    expect(domainImports.sort()).toEqual(
      ["./core/core.module", "./finance/finance.module", "./goals/goals.module"].sort(),
    );
    // Nadie debe colar un submodulo suelto en el array de imports.
    expect(appModule).not.toContain("TransactionsModule");
    expect(appModule).not.toContain("FixedExpensesModule");
  });
});
```

- [ ] **Step 2: Correr el test y verificar que pasa**

```bash
yarn test src/module-boundaries.spec.ts
```

Esperado: PASS, 3 tests. Si falla el tercero, revisa que en `src/app.module.ts` no quedó ningún import de submódulo suelto.

- [ ] **Step 3: Comprobar que el test detecta una violación**

Haz una violación a propósito para confirmar que la red funciona. Añade temporalmente al final de los imports de `src/goals/goal/goal.service.ts`:

```ts
import { Income } from "@/finance/income/entities/income.entity";
```

Corre:

```bash
yarn test src/module-boundaries.spec.ts
```

Esperado: FAIL en "ningun archivo de Metas importa de Finanzas", con el archivo y el import listados. **Quita esa línea** y vuelve a correr para dejarlo verde.

- [ ] **Step 4: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

## Fase 2 — Modelo de datos

### Task 8: Añadir las columnas nuevas a las entidades

Se tocan todas las entidades de golpe porque ninguna es verificable por separado: la prueba real llega en la tarea 9, cuando la migración se regenera y la base se recrea.

**Files:**
- Modify: `src/core/users/entities/user.entity.ts`, `src/goals/goal/entities/goal.entity.ts`, `src/goals/history/entities/history-goal.entity.ts`, `src/finance/fixed-expense/entities/fixed-expense.entity.ts`, `src/finance/income/entities/income.entity.ts`, `src/finance/expense-month/entities/month-expense-status.entity.ts`, `src/finance/income-month/entities/month-income-status.entity.ts`, `src/finance/history/entities/history-finance.entity.ts`
- Create: `src/push-notifications/entities/push-token.entity.ts`

**Interfaces:**
- Consumes: la estructura de las tareas 3–5.
- Produces:
  - `User.timezone: string` (columna `text`, default `'UTC'`, campo GraphQL).
  - `Goal.completedAt: Date | null` (columna `timestamptz` nullable, campo GraphQL nullable).
  - `FixedExpense.activeFrom: string` y `FixedExpense.activeTo: string | null` (columnas `date`, campos GraphQL `String`).
  - `Income.activeFrom: string` y `Income.activeTo: string | null`.
  - `MonthExpenseStatusEntity.amount: string` y `MonthIncomeStatusEntity.amount: string` (columnas `numeric(14,2)`), y ambas clases dejan de ser `@ObjectType()`.
  - `HistoryGoalsEntry.goalUuid: string | null` y `.transactionUuid: string | null`; `HistoryFinanceEntry.entityUuid: string | null`. Los `goalId` / `transactionId` / `entityId` pierden su `@Field`.
  - `PushToken` en `@/push-notifications/entities/push-token.entity` con `id`, `uuid`, `userId`, `user`, `token`, `platform`, `deviceName`, `createdAt`, `lastSeenAt`.

  Consumen esto las tareas 9, 10, 11, 12, 14–20, 22–26.

- [ ] **Step 1: Añadir `timezone` a `User`**

En `src/core/users/entities/user.entity.ts`, después del bloque de `avatarUrl`, añade:

```ts
  @Field()
  @Column({ type: "text", default: "UTC" })
  timezone!: string;
```

- [ ] **Step 2: Añadir `completedAt` e índice a `Goal`**

En `src/goals/goal/entities/goal.entity.ts`, añade el índice a la lista de decoradores de clase (junto a los otros `@Index`):

```ts
@Index("idx_goals_user_completedAt", ["userId", "completedAt"])
```

y el campo, después del bloque de `category`:

```ts
  @Field(() => Date, { nullable: true })
  @Column({ type: "timestamptz", nullable: true })
  completedAt: Date | null = null;
```

- [ ] **Step 3: Añadir la vigencia a `FixedExpense`**

En `src/finance/fixed-expense/entities/fixed-expense.entity.ts`, añade dos índices a los decoradores de clase:

```ts
@Index("idx_fe_user_activeFrom", ["userId", "activeFrom"])
@Index("idx_fe_user_activeTo", ["userId", "activeTo"])
```

y los dos campos, después del bloque de `notifyEnabled`. El `DEFAULT CURRENT_DATE` es un andamio: existe para que la creación de gastos no se rompa entre esta tarea y la 14, que es la que empieza a fijar `activeFrom` explícitamente. **No lo quites**: sigue siendo una red razonable si algún día alguien inserta a mano.

```ts
  /** Primer dia del mes desde el que aplica. YYYY-MM-DD. */
  @Field(() => String)
  @Column({ type: "date", default: () => "CURRENT_DATE" })
  activeFrom!: string;

  /** Ultimo dia del mes en que aplica. null = sigue vigente. YYYY-MM-DD. */
  @Field(() => String, { nullable: true })
  @Column({ type: "date", nullable: true })
  activeTo: string | null = null;
```

- [ ] **Step 4: Añadir la vigencia a `Income`**

En `src/finance/income/entities/income.entity.ts`, añade los índices:

```ts
@Index("idx_inc_user_activeFrom", ["userId", "activeFrom"])
@Index("idx_inc_user_activeTo", ["userId", "activeTo"])
```

y los campos, después del bloque de `notifyEnabled` (mismo andamio de `DEFAULT CURRENT_DATE` que en gastos):

```ts
  /** Primer dia del mes desde el que aplica. YYYY-MM-DD. */
  @Field(() => String)
  @Column({ type: "date", default: () => "CURRENT_DATE" })
  activeFrom!: string;

  /** Ultimo dia del mes en que aplica. null = sigue vigente. YYYY-MM-DD. */
  @Field(() => String, { nullable: true })
  @Column({ type: "date", nullable: true })
  activeTo: string | null = null;
```

- [ ] **Step 5: Añadir `amount` a los estados mensuales**

Aquí **solo** se añade la columna. Estas dos entidades siguen siendo `@ObjectType()` por ahora, porque sus resolvers todavía las devuelven; salen del schema público en las tareas 17 y 18, cuando `ExpenseMonthPlanItem` e `IncomeMonthPlanItem` las reemplacen. Quitarles el `@ObjectType()` ahora dejaría el arranque roto durante varias tareas.

En `src/finance/expense-month/entities/month-expense-status.entity.ts`, después del bloque de `status`:

```ts
  /** Monto vigente en el instante en que se fijo el estado. */
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  amount!: string;
```

Lo mismo en `src/finance/income-month/entities/month-income-status.entity.ts`:

```ts
  /** Monto vigente en el instante en que se fijo el estado. */
  @Column({ type: "numeric", precision: 14, scale: 2, default: 0 })
  amount!: string;
```

No les pongas `@Field`: el monto se expone a través del plan del mes, no de estas entidades. El `default: 0` es el mismo andamio que en la vigencia — evita que `setExpenseStatus` se rompa entre esta tarea y la 16, que es la que empieza a congelar el monto de verdad.

- [ ] **Step 6: Añadir los uuid al historial de Metas**

En `src/goals/history/entities/history-goal.entity.ts`:

1. Al bloque de `goalId`, **quítale** el `@Field(() => ID, { nullable: true })` (deja el `@Column`). Igual con `transactionId`. Son ids internos y no salen al cliente.
2. Añade después de `goalName`:

```ts
  /** Snapshot del uuid publico de la meta, para que el cliente pueda enlazar. */
  @Field(() => ID, { nullable: true })
  @Column({ type: "uuid", nullable: true })
  goalUuid?: string | null;
```

3. Añade después del bloque de `transactionId`:

```ts
  /** Snapshot del uuid publico de la transaccion. */
  @Field(() => ID, { nullable: true })
  @Column({ type: "uuid", nullable: true })
  transactionUuid?: string | null;
```

- [ ] **Step 7: Añadir el uuid al historial de Finanzas**

En `src/finance/history/entities/history-finance.entity.ts`:

1. Al bloque de `entityId`, quítale el `@Field(() => ID, { nullable: true })` (deja el `@Column`).
2. Añade después de `entityName`:

```ts
  /** Snapshot del uuid publico del gasto o ingreso. */
  @Field(() => ID, { nullable: true })
  @Column({ type: "uuid", nullable: true })
  entityUuid?: string | null;
```

- [ ] **Step 8: Escribir la entidad `PushToken`**

```ts
// src/push-notifications/entities/push-token.entity.ts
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

import { User } from "@/core/users/entities/user.entity";

@Entity("push_tokens")
@Index("idx_push_tokens_user", ["userId"])
export class PushToken {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: "uuid", unique: true })
  uuid!: string;

  @Column({ type: "int" })
  userId!: number;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "userId" })
  user!: User;

  /** Token de Expo: ExponentPushToken[...] */
  @Column({ type: "text", unique: true })
  token!: string;

  @Column({ type: "text" })
  platform!: string;

  @Column({ type: "text", nullable: true })
  deviceName?: string | null;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamptz" })
  lastSeenAt!: Date;
}
```

- [ ] **Step 9: Verificar que compila**

```bash
yarn build
```

Esperado: sin errores. Si el compilador se queja de `Field` sin usar en los archivos de estados mensuales, es que quedó un import huérfano: bórralo.

- [ ] **Step 10: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 9: Regenerar `InitSchema` y recrear la base

La base no está en producción, así que en vez de escribir SQL a mano se regenera la migración inicial desde las entidades. Es el mismo archivo, con el mismo papel, pero sin riesgo de que el SQL y las entidades se desincronicen.

**Files:**
- Delete: `src/database/migrations/1779322615852-InitSchema.ts`
- Create: `src/database/migrations/<nuevo-timestamp>-InitSchema.ts` (generado)

**Interfaces:**
- Consumes: todas las entidades de la tarea 8.
- Produces: una base `goalslocal` vacía con el esquema completo y las columnas nuevas. Todas las tareas siguientes la necesitan para sus verificaciones.

- [ ] **Step 1: Comprobar que Postgres está arriba y guardar el nombre de la base**

```bash
psql -U postgres -h localhost -c "SELECT version();"
```

Esperado: imprime la versión. Si pide contraseña, es `root` (según el `.env`). Si el comando no existe, arranca el servicio de Postgres nativo antes de seguir.

- [ ] **Step 2: Borrar el esquema actual y la tabla de migraciones**

```bash
psql -U postgres -h localhost -d goalslocal -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
```

Esperado: `DROP SCHEMA` y `CREATE SCHEMA`. Esto se lleva también la tabla `migrations`, que es justo lo que queremos: la base queda como recién creada.

- [ ] **Step 3: Borrar la migración vieja**

```bash
git rm src/database/migrations/1779322615852-InitSchema.ts
```

- [ ] **Step 4: Generar la migración inicial desde las entidades**

```bash
yarn migrations:generate src/database/migrations/InitSchema
```

Esperado: `Migration src/database/migrations/<timestamp>-InitSchema.ts has been generated successfully.`

- [ ] **Step 5: Revisar que la migración generada trae las columnas nuevas**

```bash
grep -c "activeFrom" src/database/migrations/*-InitSchema.ts
grep -c "completedAt" src/database/migrations/*-InitSchema.ts
grep -c "timezone" src/database/migrations/*-InitSchema.ts
grep -c "push_tokens" src/database/migrations/*-InitSchema.ts
grep -c "goalUuid" src/database/migrations/*-InitSchema.ts
grep -c "entityUuid" src/database/migrations/*-InitSchema.ts
```

Esperado: todos los contadores > 0. Comprueba también que las extensiones siguen ahí, porque `users.email` es `citext`:

```bash
grep -n "CREATE EXTENSION" src/database/migrations/*-InitSchema.ts
```

Si **no** aparecen `citext` ni `pgcrypto`, añádelos a mano como las dos primeras líneas del método `up`:

```ts
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "citext";`);
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);
```

(TypeORM no genera extensiones; la migración vieja las tenía escritas a mano.)

- [ ] **Step 6: Aplicar la migración**

```bash
yarn migrations:run
```

Esperado: `Migration <timestamp>-InitSchema has been executed successfully.`

- [ ] **Step 7: Verificar en la base que las columnas existen de verdad**

```bash
psql -U postgres -h localhost -d goalslocal -c "\d fixed_expenses"
psql -U postgres -h localhost -d goalslocal -c "\d month_expense_status"
psql -U postgres -h localhost -d goalslocal -c "\d push_tokens"
```

Esperado: `fixed_expenses` con `activeFrom date not null` y `activeTo date`; `month_expense_status` con `amount numeric(14,2) not null`; `push_tokens` existe con su índice y su FK a `users`.

- [ ] **Step 8: Comprobar que no quedó deriva entre entidades y esquema**

```bash
yarn migrations:generate src/database/migrations/Deriva
```

Esperado: `No changes in database schema were found`. Si genera un archivo, hay deriva: **bórralo**, corrige la entidad culpable y vuelve al paso 2.

- [ ] **Step 9: Recargar el catálogo de logros**

Está fuera de alcance, pero la tabla se vació al recrear el esquema y el seed debe seguir funcionando:

```bash
yarn seed:achievements
```

Esperado: `achievements seeded (7 rows)`.

- [ ] **Step 10: Arrancar y regenerar el SDL**

```bash
yarn start:dev
```

Corta tras el arranque y mira el diff del schema:

```bash
git diff src/schema.gql
```

Esperado: **ahora sí** hay cambios, y son exactamente estos: `timezone` en `User`, `completedAt` en `Goal`, `activeFrom`/`activeTo` en `FixedExpense` e `Income`, `goalUuid`/`transactionUuid` en `HistoryGoalsEntry`, `entityUuid` en `HistoryFinanceEntry`, y la desaparición de los campos `goalId`, `transactionId` y `entityId` del historial.

`MonthExpenseStatusEntity` y `MonthIncomeStatusEntity` **siguen en el SDL** y sin campo `amount`: es correcto, salen en las tareas 17 y 18. Si ves algo más en el diff, revisa qué entidad quedó mal decorada.

- [ ] **Step 11: Comprobar que crear un gasto sigue funcionando**

`activeFrom` es `NOT NULL`, pero lleva `DEFAULT CURRENT_DATE`, así que la creación no se rompe aunque el servicio todavía no lo rellene. Confírmalo en el Playground con un usuario registrado:

```graphql
mutation { createFixedExpense(input: { name: "Renta", amount: 500, category: HOUSING }) { uuid activeFrom activeTo } }
```

Esperado: crea el gasto, con `activeFrom` = hoy y `activeTo` = `null`. La tarea 14 sustituye ese default por el primer día del mes elegido.

- [ ] **Step 12: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

## Fase 3 — Módulo Metas

### Task 10: Exponer `goalUuid` en `Transaction`

Es el bloqueo más duro de todos: hoy la app no puede saber a qué meta pertenece un abono. Se resuelve poblando el campo en el servicio, que ya hace el join, en vez de con un `@ResolveField` que provocaría N+1.

**Files:**
- Modify: `src/goals/transaction/entities/transaction.entity.ts`, `src/goals/transaction/transactions.service.ts`
- Test: `src/goals/transaction/transactions.service.spec.ts` (nuevo)

**Interfaces:**
- Consumes: `Transaction` y `Goal` de la tarea 8.
- Produces: `Transaction.goalUuid: string` como campo GraphQL no nulo, poblado tanto por `TransactionsService.add()` como por `TransactionsService.list()`. Lo consumen la tarea 13 (renombrado de la query) y el plan del app.

- [ ] **Step 1: Escribir el test que falla**

```ts
// src/goals/transaction/transactions.service.spec.ts
import { Test } from "@nestjs/testing";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { getRepositoryToken } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

import { GoalStatus, TransactionType } from "@/common/enums";
import { User } from "@/core/users/entities/user.entity";

import { Transaction } from "./entities/transaction.entity";
import { TransactionsService } from "./transactions.service";

const user = { id: 7 } as User;

const goalRow = {
  id: 3,
  uuid: "goal-uuid-1",
  userId: 7,
  currentAmount: "0",
  targetAmount: "100",
  status: GoalStatus.PENDING,
  completedAt: null,
  name: "Laptop",
};

describe("TransactionsService", () => {
  const savedTx = {
    id: 11,
    uuid: "tx-uuid-1",
    userId: 7,
    goalId: 3,
    amount: "50",
    type: TransactionType.DEPOSIT,
  } as Transaction;

  const buildService = async (overrides: {
    txFind?: jest.Mock;
    queryBuilder?: jest.Mock;
  } = {}) => {
    const goalRepo = {
      findOne: jest.fn().mockResolvedValue({ ...goalRow }),
      save: jest.fn().mockImplementation((g: unknown) => Promise.resolve(g)),
    };
    const txRepo = {
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockResolvedValue({ ...savedTx }),
    };
    const dataSource = {
      transaction: jest.fn().mockImplementation(
        (cb: (m: unknown) => Promise<unknown>) =>
          cb({
            getRepository: (entity: unknown) =>
              (entity as { name?: string }).name === "Goal" ? goalRepo : txRepo,
          }),
      ),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        TransactionsService,
        {
          provide: getRepositoryToken(Transaction),
          useValue: {
            find: overrides.txFind ?? jest.fn().mockResolvedValue([]),
            findOne: jest.fn(),
            softDelete: jest.fn(),
            createQueryBuilder: overrides.queryBuilder ?? jest.fn(),
          },
        },
        { provide: DataSource, useValue: dataSource },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    return {
      service: moduleRef.get(TransactionsService),
      goalRepo,
    };
  };

  it("devuelve el uuid de la meta en la transaccion creada", async () => {
    const { service } = await buildService();

    const result = await service.add(user, {
      goalUuid: "goal-uuid-1",
      amount: 50,
      type: TransactionType.DEPOSIT,
    });

    expect(result.goalUuid).toBe("goal-uuid-1");
  });

  it("rellena goalUuid al listar todas las transacciones", async () => {
    const txFind = jest.fn().mockResolvedValue([
      { ...savedTx, goal: { uuid: "goal-uuid-9" } },
    ]);
    const { service } = await buildService({ txFind });

    const rows = await service.list(user);

    expect(rows).toHaveLength(1);
    expect(rows[0].goalUuid).toBe("goal-uuid-9");
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

```bash
yarn test src/goals/transaction/transactions.service.spec.ts
```

Esperado: FAIL. El primer test falla porque `result.goalUuid` es `undefined`; el segundo, porque `list()` no carga la relación.

- [ ] **Step 3: Añadir el campo a la entidad**

En `src/goals/transaction/entities/transaction.entity.ts`, después del bloque de `goal`:

```ts
  /**
   * uuid publico de la meta. No es columna: lo rellena el servicio, que ya hace
   * el join. Con @ResolveField seria una consulta por transaccion (N+1).
   */
  @Field(() => ID)
  goalUuid!: string;
```

- [ ] **Step 4: Poblarlo en el servicio**

En `src/goals/transaction/transactions.service.ts`, dentro de `add()`, sustituye el `return result.tx;` final por:

```ts
    return { ...result.tx, goalUuid: result.goal.uuid };
```

Y reescribe `list()` completo así:

```ts
  async list(user: User, goalUuid?: string): Promise<Transaction[]> {
    const qb = this.txRepo
      .createQueryBuilder("tx")
      .innerJoinAndSelect("tx.goal", "goal")
      .where("tx.userId = :userId", { userId: user.id })
      .orderBy("tx.createdAt", "DESC");

    if (goalUuid) {
      qb.andWhere("goal.uuid = :goalUuid", { goalUuid });
    }

    const rows = await qb.getMany();
    return rows.map((tx) => ({ ...tx, goalUuid: tx.goal.uuid }));
  }
```

- [ ] **Step 5: Ajustar el test del listado a la implementación con query builder**

El segundo test mockea `find`, pero la implementación usa `createQueryBuilder`. Cambia ese test para que mockee el query builder:

```ts
  it("rellena goalUuid al listar todas las transacciones", async () => {
    const getMany = jest.fn().mockResolvedValue([
      { ...savedTx, goal: { uuid: "goal-uuid-9" } },
    ]);
    const queryBuilder = jest.fn().mockReturnValue({
      innerJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany,
    });
    const { service } = await buildService({ queryBuilder });

    const rows = await service.list(user);

    expect(rows).toHaveLength(1);
    expect(rows[0].goalUuid).toBe("goal-uuid-9");
  });
```

- [ ] **Step 6: Correr el test y verificar que pasa**

```bash
yarn test src/goals/transaction/transactions.service.spec.ts
```

Esperado: PASS, 2 tests.

- [ ] **Step 7: Verificar de punta a punta en el Playground**

```bash
yarn start:dev
```

Registra un usuario, crea una meta, abona, y pide el uuid de la meta desde la transacción:

```graphql
mutation { addTransaction(input: { goalUuid: "<uuid-de-la-meta>", amount: 50, type: DEPOSIT }) { uuid goalUuid amount } }
```

```graphql
query { transactions { uuid goalUuid amount } }
```

Esperado: ambas devuelven `goalUuid` con el uuid real de la meta, no `null`.

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 11: Fijar y limpiar `Goal.completedAt`

**Files:**
- Modify: `src/goals/transaction/transactions.service.ts`
- Test: `src/goals/transaction/transactions.service.spec.ts` (añadir casos)

**Interfaces:**
- Consumes: `Goal.completedAt` de la tarea 8.
- Produces: la garantía de que `completedAt` está puesto exactamente cuando `status === COMPLETED`. La tarea 21 agrupa las analíticas por esta columna.

- [ ] **Step 1: Escribir los tests que fallan**

Añade dentro del `describe("TransactionsService")` de `src/goals/transaction/transactions.service.spec.ts`:

```ts
  it("fija completedAt cuando el abono completa la meta", async () => {
    const { service, goalRepo } = await buildService();
    goalRepo.findOne.mockResolvedValue({ ...goalRow, currentAmount: "60" });

    await service.add(user, {
      goalUuid: "goal-uuid-1",
      amount: 40,
      type: TransactionType.DEPOSIT,
    });

    const saved = goalRepo.save.mock.calls[0][0] as {
      status: GoalStatus;
      completedAt: Date | null;
    };
    expect(saved.status).toBe(GoalStatus.COMPLETED);
    expect(saved.completedAt).toBeInstanceOf(Date);
  });

  it("limpia completedAt cuando un retiro saca la meta de completada", async () => {
    const { service, goalRepo } = await buildService();
    goalRepo.findOne.mockResolvedValue({
      ...goalRow,
      currentAmount: "100",
      status: GoalStatus.COMPLETED,
      completedAt: new Date("2026-01-01T00:00:00Z"),
    });

    await service.add(user, {
      goalUuid: "goal-uuid-1",
      amount: 30,
      type: TransactionType.WITHDRAWAL,
    });

    const saved = goalRepo.save.mock.calls[0][0] as {
      status: GoalStatus;
      completedAt: Date | null;
    };
    expect(saved.status).toBe(GoalStatus.IN_PROGRESS);
    expect(saved.completedAt).toBeNull();
  });

  it("no mueve completedAt si la meta ya estaba completada y sigue estandolo", async () => {
    const original = new Date("2026-01-01T00:00:00Z");
    const { service, goalRepo } = await buildService();
    goalRepo.findOne.mockResolvedValue({
      ...goalRow,
      currentAmount: "100",
      status: GoalStatus.COMPLETED,
      completedAt: original,
    });

    await service.add(user, {
      goalUuid: "goal-uuid-1",
      amount: 10,
      type: TransactionType.DEPOSIT,
    });

    const saved = goalRepo.save.mock.calls[0][0] as { completedAt: Date | null };
    expect(saved.completedAt).toBe(original);
  });
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

```bash
yarn test src/goals/transaction/transactions.service.spec.ts
```

Esperado: FAIL en los tres nuevos: `completedAt` no se toca en ningún caso.

- [ ] **Step 3: Implementar la lógica**

En `src/goals/transaction/transactions.service.ts`, dentro del callback de `this.dataSource.transaction`, justo después de las líneas que calculan `newStatus` y antes de `goal.currentAmount = String(newAmount);`, inserta:

```ts
      // completedAt marca CUANDO se completo, no cuando se edito por ultima vez.
      // Solo se mueve en las transiciones, nunca si el estado no cambia.
      if (newStatus === GoalStatus.COMPLETED && goal.status !== GoalStatus.COMPLETED) {
        goal.completedAt = new Date();
      } else if (newStatus !== GoalStatus.COMPLETED) {
        goal.completedAt = null;
      }
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

```bash
yarn test src/goals/transaction/transactions.service.spec.ts
```

Esperado: PASS, 5 tests.

- [ ] **Step 5: Verificar en el Playground**

```bash
yarn start:dev
```

Crea una meta de 100, abona 100, y consúltala:

```graphql
query { goal(uuid: "<uuid>") { status completedAt currentAmount } }
```

Esperado: `status: COMPLETED` y `completedAt` con la fecha de ahora. Después retira 50 y vuelve a consultar: `status: IN_PROGRESS` y `completedAt: null`.

- [ ] **Step 6: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 12: Guardar los uuid en el historial de Metas

**Files:**
- Modify: `src/goals/history/history-goals.service.ts`, `src/goals/history/history-goals.listener.ts`
- Test: `src/goals/history/history-goals.listener.spec.ts` (nuevo)

**Interfaces:**
- Consumes: `HistoryGoalsEntry.goalUuid` / `.transactionUuid` de la tarea 8; `GOALS_EVENTS` de la tarea 6.
- Produces: entradas de `history_goals` con los uuid públicos poblados. El `insert()` del servicio acepta `goalUuid?: string | null` y `transactionUuid?: string | null` además de los campos que ya aceptaba.

- [ ] **Step 1: Leer la firma actual de `insert()`**

```bash
sed -n '1,60p' src/goals/history/history-goals.service.ts
```

Anota el nombre exacto del tipo del parámetro de `insert()` (probablemente una interfaz local o un objeto inline). Vas a añadirle dos propiedades opcionales.

- [ ] **Step 2: Escribir el test que falla**

```ts
// src/goals/history/history-goals.listener.spec.ts
import { Test } from "@nestjs/testing";

import { HistoryGoalsAction, TransactionType } from "@/common/enums";

import { HistoryGoalsListener } from "./history-goals.listener";
import { HistoryGoalsService } from "./history-goals.service";

describe("HistoryGoalsListener", () => {
  const insert = jest.fn().mockResolvedValue(undefined);
  let listener: HistoryGoalsListener;

  beforeEach(async () => {
    insert.mockClear();
    const moduleRef = await Test.createTestingModule({
      providers: [
        HistoryGoalsListener,
        { provide: HistoryGoalsService, useValue: { insert } },
      ],
    }).compile();
    listener = moduleRef.get(HistoryGoalsListener);
  });

  it("guarda el uuid de la meta al crearla", async () => {
    await listener.onCreated({
      userId: 7,
      goal: { id: 3, uuid: "goal-uuid-1", name: "Laptop" },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryGoalsAction.GOAL_CREATED,
        goalUuid: "goal-uuid-1",
        goalName: "Laptop",
      }),
    );
  });

  it("guarda los uuid de la meta y de la transaccion en un abono", async () => {
    await listener.onTransaction({
      userId: 7,
      transaction: {
        id: 11,
        uuid: "tx-uuid-1",
        amount: "50",
        type: TransactionType.DEPOSIT,
      },
      goal: { id: 3, uuid: "goal-uuid-1", name: "Laptop" },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryGoalsAction.DEPOSIT,
        goalUuid: "goal-uuid-1",
        transactionUuid: "tx-uuid-1",
      }),
    );
  });

  it("guarda el uuid del snapshot al borrar una meta", async () => {
    await listener.onDeleted({
      userId: 7,
      goalId: 3,
      snapshot: { id: 3, uuid: "goal-uuid-1", name: "Laptop" },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryGoalsAction.GOAL_DELETED,
        goalUuid: "goal-uuid-1",
      }),
    );
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

```bash
yarn test src/goals/history/history-goals.listener.spec.ts
```

Esperado: FAIL de tipos (las interfaces `GoalRef` y `TxRef` del listener no tienen `uuid`) o de aserción.

- [ ] **Step 4: Ampliar las interfaces del listener y pasar los uuid**

En `src/goals/history/history-goals.listener.ts`, añade `uuid` a las dos interfaces locales:

```ts
interface GoalRef {
  id: number;
  uuid: string;
  name: string;
}

interface TxRef {
  id: number;
  uuid: string;
  amount: string;
  type: TransactionType;
}
```

Y en cada uno de los cinco manejadores, añade el uuid a la llamada de `insert`:

- `onCreated`: añade `goalUuid: p.goal.uuid,` junto a `goalName`.
- `onUpdated`: añade `goalUuid: p.after.uuid,` junto a `goalName`.
- `onDeleted`: añade `goalUuid: p.snapshot.uuid,` junto a `goalName`.
- `onCompleted`: añade `goalUuid: p.goal.uuid,` junto a `goalName`.
- `onTransaction`: añade `goalUuid: p.goal.uuid,` y `transactionUuid: p.transaction.uuid,` junto a `transactionId`.

- [ ] **Step 5: Ampliar la firma de `insert()`**

En `src/goals/history/history-goals.service.ts`, añade al tipo del parámetro de `insert()` las dos propiedades opcionales, y pásalas al `create`/`save`:

```ts
  goalUuid?: string | null;
  transactionUuid?: string | null;
```

Si el servicio construye la fila con un objeto explícito campo a campo, añade también ahí:

```ts
      goalUuid: input.goalUuid ?? null,
      transactionUuid: input.transactionUuid ?? null,
```

- [ ] **Step 6: Correr los tests y verificar que pasan**

```bash
yarn test src/goals/history
```

Esperado: PASS, 3 tests.

- [ ] **Step 7: Verificar de punta a punta**

```bash
yarn start:dev
```

Crea una meta, abona, y consulta el historial:

```graphql
query { historyGoals { edges { node { action goalName goalUuid transactionUuid amount } } } }
```

Esperado: la entrada de creación trae `goalUuid` con valor y `transactionUuid: null`; la del abono trae los dos con valor.

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 13: Renombrar las operaciones de Metas y devolver `SuccessResponse`

**Files:**
- Modify: `src/goals/goal/goal.resolver.ts`, `src/goals/goal/goal.service.ts`, `src/goals/transaction/transactions.resolver.ts`, `src/goals/transaction/transactions.service.ts`, `src/goals/transaction/dto/create-transaction.input.ts`, `src/goals/history/history-goals.resolver.ts`, `src/goals/history/dto/history-goals-filter.input.ts`, `src/goals/analytics/analytics-goals.resolver.ts`
- Test: `test/integration.e2e-spec.ts` se escribe en la tarea 27; aquí la verificación es el SDL

**Interfaces:**
- Consumes: `SuccessResponse`, `ok()` de la tarea 1.
- Produces: la superficie final del módulo Metas. Queries: `goals`, `goal`, `goalTransactions`, `goalsHistory`, `goalsAnalytics`, `goalsAnalyticsRange`. Mutations: `createGoal`, `updateGoal`, `deleteGoal`, `createGoalTransaction`, `deleteGoalTransaction`, `rebuildGoalsAnalytics`. Los cuatro tipos de entrada y salida mantienen su nombre salvo `AddTransactionInput` → `CreateGoalTransactionInput`. Lo consume el plan del app.

- [ ] **Step 1: Renombrar la query y las mutations de transacciones**

En `src/goals/transaction/transactions.resolver.ts`:

```ts
  @Query(() => [Transaction], { name: "goalTransactions" })
  list(
    @CurrentUser() user: User,
    @Args("goalUuid", { type: () => ID, nullable: true }) goalUuid?: string,
  ): Promise<Transaction[]> {
    return this.tx.list(user, goalUuid ?? undefined);
  }

  @Mutation(() => Transaction)
  createGoalTransaction(
    @CurrentUser() user: User,
    @Args("input") input: CreateGoalTransactionInput,
  ): Promise<Transaction> {
    return this.tx.add(user, input);
  }

  @Mutation(() => SuccessResponse)
  deleteGoalTransaction(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.tx.deleteOne(user, uuid);
  }
```

Añade el import:

```ts
import { SuccessResponse } from "@/common/types/success-response.type";
```

- [ ] **Step 2: Renombrar el input de transacción**

En `src/goals/transaction/dto/create-transaction.input.ts`, renombra la clase `AddTransactionInput` a `CreateGoalTransactionInput`. Después propaga el nombre:

```bash
grep -rl 'AddTransactionInput' src --include=*.ts | xargs sed -i 's|AddTransactionInput|CreateGoalTransactionInput|g'
```

- [ ] **Step 3: Cambiar `deleteOne` para que devuelva `SuccessResponse`**

En `src/goals/transaction/transactions.service.ts`, sustituye el método `deleteOne` completo por:

```ts
  async deleteOne(user: User, uuid: string): Promise<SuccessResponse> {
    const tx = await this.txRepo.findOne({ where: { uuid } });
    if (!tx) throw new NotFoundException();
    if (tx.userId !== user.id) throw new ForbiddenException();
    await this.txRepo.softDelete({ id: tx.id });
    this.events.emit(GOALS_EVENTS.TRANSACTION_DELETED, { userId: user.id, snapshot: tx });
    return ok(uuid);
  }
```

Añade los imports:

```ts
import { SuccessResponse, ok } from "@/common/types/success-response.type";
```

- [ ] **Step 4: Cambiar `deleteGoal` para que devuelva `SuccessResponse`**

En `src/goals/goal/goal.service.ts`, sustituye `remove` por:

```ts
  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const goal = await this.findOne(user, uuid);
    await this.repo.softDelete({ id: goal.id });
    this.events.emit(GOALS_EVENTS.GOAL_DELETED, {
      userId: user.id,
      goalId: goal.id,
      snapshot: goal,
    });
    return ok(uuid);
  }
```

con el import correspondiente. Y en `src/goals/goal/goal.resolver.ts`:

```ts
  @Mutation(() => SuccessResponse)
  deleteGoal(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.goals.remove(user, uuid);
  }
```

- [ ] **Step 5: Renombrar las operaciones de historial y analíticas de Metas**

En `src/goals/history/history-goals.resolver.ts`, cambia el nombre de la query:

```ts
  @Query(() => HistoryGoalsConnection, { name: "goalsHistory" })
```

En `src/goals/analytics/analytics-goals.resolver.ts`, cambia los nombres de las dos queries y de la mutation, y el tipo de retorno de esta última:

```ts
  @Query(() => AnalyticsGoals, { name: "goalsAnalytics", nullable: true })
```

```ts
  @Query(() => [AnalyticsGoals], { name: "goalsAnalyticsRange" })
```

```ts
  @Mutation(() => SuccessResponse, { name: "rebuildGoalsAnalytics" })
  async rebuild(@Args("yearMonth") yearMonth: string): Promise<SuccessResponse> {
    // Reescribe los agregados de cualquier mes: es una herramienta de
    // mantenimiento, no una operacion de usuario. Mientras no haya roles, el
    // gate es el entorno (security-use-guards).
    if (process.env.NODE_ENV === "production") {
      throw new ForbiddenException();
    }
    await this.reconcile.rebuild(yearMonth);
    return ok(undefined, `analytics de Metas reconstruidas para ${yearMonth}`);
  }
```

**No pierdas ese guard.** El `rebuildAnalytics` original lo tenía y una versión anterior de este plan lo dejó caer al reescribir el método — es una regresión de seguridad, no una simplificación. Añade `ForbiddenException` al import de `@nestjs/common`.

Ojo: `AnalyticsReconcileService.rebuild()` hoy reconstruye **los dos** dominios. En la tarea 21 se parte para que cada módulo reconstruya solo lo suyo. Por ahora déjalo llamando a `rebuild(yearMonth)` y anótalo.

Añade a ese resolver:

```ts
import { SuccessResponse, ok } from "@/common/types/success-response.type";
```

- [ ] **Step 6: Verificar build y tests**

```bash
yarn build
yarn test
```

Esperado: sin errores.

- [ ] **Step 7: Verificar la superficie en el SDL**

```bash
yarn start:dev
```

Corta tras el arranque y comprueba los nombres nuevos:

```bash
grep -n "goalTransactions\|createGoalTransaction\|deleteGoalTransaction\|goalsHistory\|goalsAnalytics\|rebuildGoalsAnalytics" src/schema.gql
grep -n "  transactions(\|addTransaction\|deleteTransaction\|historyGoals\|analyticsGoals\|rebuildAnalytics" src/schema.gql
```

Esperado: el primer grep encuentra las seis operaciones nuevas; el segundo **no encuentra nada** (los nombres viejos desaparecieron). Comprueba también que los tres `delete*` de Metas devuelven `SuccessResponse!`:

```bash
grep -n "deleteGoal\|deleteGoalTransaction" src/schema.gql
```

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

## Fase 4 — Módulo Finanzas

**Convención de formatos, fíjala ahora y no la mezcles:** las *entradas* de la API hablan de **meses** (`YYYY-MM`) porque es lo que el usuario elige en la UI; la *entidad* guarda **fechas** (`YYYY-MM-DD`) porque es lo que permite comparar rangos en SQL. Por eso los campos de entrada se llaman `activeFromMonth` / `activeToMonth` y los de salida `activeFrom` / `activeTo`. La conversión es `monthStart()` para el inicio y `monthEnd()` para el fin.

### Task 14: Vigencia en gastos fijos

**Files:**
- Modify: `src/finance/fixed-expense/dto/create-fixed-expense.input.ts`, `src/finance/fixed-expense/fixed-expenses.service.ts`, `src/finance/fixed-expense/fixed-expenses.resolver.ts`
- Test: `src/finance/fixed-expense/fixed-expenses.service.spec.ts` (nuevo)

**Interfaces:**
- Consumes: `monthStart`, `monthEnd`, `isMonthKey`, `currentMonthKey` de la tarea 2; `FixedExpense.activeFrom`/`.activeTo` de la tarea 8; `FINANCE_EVENTS` de la tarea 6.
- Produces:
  - `CreateFixedExpenseInput.activeFromMonth?: string` (`YYYY-MM`, opcional).
  - `FixedExpensesService.create()` fija `activeFrom = monthStart(mes)`, con el mes actual del usuario por defecto.
  - `FixedExpensesService.end(user, uuid, activeToMonth: string | null): Promise<FixedExpense>`.
  - `FixedExpensesService.list(user, includeEnded: boolean): Promise<FixedExpense[]>`.
  - Mutation `endFixedExpense(uuid: ID!, activeToMonth: String): FixedExpense!` y query `fixedExpenses(includeEnded: Boolean = false)`.

  Lo consumen las tareas 16, 17, 20 y 26.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// src/finance/fixed-expense/fixed-expenses.service.spec.ts
import { BadRequestException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { ExpenseCategory } from "@/common/enums";
import { User } from "@/core/users/entities/user.entity";

import { FixedExpense } from "./entities/fixed-expense.entity";
import { FixedExpensesService } from "./fixed-expenses.service";

const user = { id: 7, timezone: "America/Guatemala" } as User;

describe("FixedExpensesService", () => {
  let service: FixedExpensesService;
  let repo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    softDelete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
      findOne: jest.fn(),
      softDelete: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        FixedExpensesService,
        { provide: getRepositoryToken(FixedExpense), useValue: repo },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    service = moduleRef.get(FixedExpensesService);
  });

  const baseInput = {
    name: "Renta",
    amount: 500,
    category: ExpenseCategory.HOUSING,
    notifyEnabled: false,
  };

  describe("create", () => {
    it("usa el primer dia del mes indicado como activeFrom", async () => {
      const created = await service.create(user, {
        ...baseInput,
        activeFromMonth: "2026-03",
      });

      expect(created.activeFrom).toBe("2026-03-01");
      expect(created.activeTo).toBeNull();
    });

    it("usa el mes actual del usuario cuando no se indica ninguno", async () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-04-01T02:00:00Z"));

      const created = await service.create(user, { ...baseInput });

      // 02:00Z del 1 de abril sigue siendo marzo en America/Guatemala
      expect(created.activeFrom).toBe("2026-03-01");

      jest.useRealTimers();
    });

    it("rechaza un mes con formato invalido", async () => {
      await expect(
        service.create(user, { ...baseInput, activeFromMonth: "2026-13" }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe("end", () => {
    it("fija activeTo al ultimo dia del mes indicado", async () => {
      repo.findOne.mockResolvedValue({
        id: 1,
        uuid: "exp-1",
        userId: 7,
        activeFrom: "2026-03-01",
        activeTo: null,
      });

      const ended = await service.end(user, "exp-1", "2026-06");

      expect(ended.activeTo).toBe("2026-06-30");
    });

    it("reactiva el gasto cuando se pasa null", async () => {
      repo.findOne.mockResolvedValue({
        id: 1,
        uuid: "exp-1",
        userId: 7,
        activeFrom: "2026-03-01",
        activeTo: "2026-06-30",
      });

      const reactivated = await service.end(user, "exp-1", null);

      expect(reactivated.activeTo).toBeNull();
    });

    it("rechaza una baja anterior al mes de inicio", async () => {
      repo.findOne.mockResolvedValue({
        id: 1,
        uuid: "exp-1",
        userId: 7,
        activeFrom: "2026-03-01",
        activeTo: null,
      });

      await expect(service.end(user, "exp-1", "2026-01")).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe("list", () => {
    it("excluye por defecto los gastos ya dados de baja", async () => {
      const getMany = jest.fn().mockResolvedValue([]);
      const andWhere = jest.fn().mockReturnThis();
      repo.createQueryBuilder.mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere,
        orderBy: jest.fn().mockReturnThis(),
        getMany,
      });

      await service.list(user, false);

      expect(andWhere).toHaveBeenCalledWith(
        expect.stringContaining("activeTo"),
        expect.anything(),
      );
    });

    it("los incluye cuando se pide includeEnded", async () => {
      const getMany = jest.fn().mockResolvedValue([]);
      const andWhere = jest.fn().mockReturnThis();
      repo.createQueryBuilder.mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere,
        orderBy: jest.fn().mockReturnThis(),
        getMany,
      });

      await service.list(user, true);

      expect(andWhere).not.toHaveBeenCalled();
    });
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

```bash
yarn test src/finance/fixed-expense/fixed-expenses.service.spec.ts
```

Esperado: FAIL de compilación (`activeFromMonth` no existe en el input, `end` no existe en el servicio, `list` no acepta dos argumentos).

- [ ] **Step 3: Añadir `activeFromMonth` al input de creación**

En `src/finance/fixed-expense/dto/create-fixed-expense.input.ts`, añade al final de la clase:

```ts
  /** Mes desde el que aplica el gasto, YYYY-MM. Por defecto el mes actual. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: "activeFromMonth debe tener formato YYYY-MM" })
  activeFromMonth?: string;
```

y añade `Matches` al import de `class-validator`.

- [ ] **Step 4: Implementar `create`, `end` y `list` en el servicio**

En `src/finance/fixed-expense/fixed-expenses.service.ts`, añade los imports:

```ts
import { BadRequestException } from "@nestjs/common";

import {
  currentMonthKey,
  isMonthKey,
  monthEnd,
  monthStart,
} from "@/common/utils/month-window.util";
```

Sustituye `list` por:

```ts
  list(user: User, includeEnded: boolean): Promise<FixedExpense[]> {
    const qb = this.repo
      .createQueryBuilder("e")
      .where("e.userId = :userId", { userId: user.id })
      .orderBy("e.createdAt", "DESC");

    if (!includeEnded) {
      // Un gasto dado de baja en un mes ya pasado no se muestra en la lista de
      // gestion, pero sigue apareciendo en los meses donde estuvo vigente.
      qb.andWhere('(e."activeTo" IS NULL OR e."activeTo" >= :today)', {
        today: monthStart(currentMonthKey(user.timezone)),
      });
    }

    return qb.getMany();
  }
```

Sustituye el cuerpo de `create` por:

```ts
  async create(user: User, input: CreateFixedExpenseInput): Promise<FixedExpense> {
    const monthKey = input.activeFromMonth ?? currentMonthKey(user.timezone);
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException("activeFromMonth debe tener formato YYYY-MM");
    }

    const expense = await this.repo.save(
      this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        name: input.name,
        amount: String(input.amount),
        dueDay: input.dueDay,
        category: input.category,
        notes: input.notes,
        notifyEnabled: input.notifyEnabled,
        activeFrom: monthStart(monthKey),
        activeTo: null,
      }),
    );
    this.events.emit(FINANCE_EVENTS.EXPENSE_CREATED, { userId: user.id, expense });
    return expense;
  }
```

Y añade el método `end` después de `update`:

```ts
  /**
   * Da de baja el gasto al final del mes indicado, o lo reactiva si el mes es
   * null. Es el unico camino que toca la vigencia: `update` no la acepta.
   */
  async end(user: User, uuid: string, activeToMonth: string | null): Promise<FixedExpense> {
    const expense = await this.findOne(user, uuid);
    const before = { ...expense };

    if (activeToMonth === null) {
      expense.activeTo = null;
    } else {
      if (!isMonthKey(activeToMonth)) {
        throw new BadRequestException("activeToMonth debe tener formato YYYY-MM");
      }
      const activeTo = monthEnd(activeToMonth);
      if (activeTo < expense.activeFrom) {
        throw new BadRequestException(
          "activeToMonth no puede ser anterior al mes en que empieza el gasto",
        );
      }
      expense.activeTo = activeTo;
    }

    const after = await this.repo.save(expense);
    this.events.emit(FINANCE_EVENTS.EXPENSE_UPDATED, {
      userId: user.id,
      expenseId: after.id,
      before,
      after,
    });
    return after;
  }
```

- [ ] **Step 5: Exponer la query y la mutation en el resolver**

En `src/finance/fixed-expense/fixed-expenses.resolver.ts`, sustituye la query `list` y añade la mutation:

```ts
  @Query(() => [FixedExpense], { name: "fixedExpenses" })
  list(
    @CurrentUser() user: User,
    @Args("includeEnded", { type: () => Boolean, defaultValue: false }) includeEnded: boolean,
  ): Promise<FixedExpense[]> {
    return this.svc.list(user, includeEnded);
  }

  @Mutation(() => FixedExpense)
  endFixedExpense(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
    @Args("activeToMonth", { type: () => String, nullable: true }) activeToMonth?: string,
  ): Promise<FixedExpense> {
    return this.svc.end(user, uuid, activeToMonth ?? null);
  }
```

- [ ] **Step 6: Correr los tests y verificar que pasan**

```bash
yarn test src/finance/fixed-expense/fixed-expenses.service.spec.ts
```

Esperado: PASS, 8 tests.

- [ ] **Step 7: Verificar en el Playground**

```bash
yarn start:dev
```

```graphql
mutation { createFixedExpense(input: { name: "Renta", amount: 500, category: HOUSING, activeFromMonth: "2026-03" }) { uuid activeFrom activeTo } }
```

Esperado: `activeFrom: "2026-03-01"`, `activeTo: null`.

```graphql
mutation { endFixedExpense(uuid: "<uuid>", activeToMonth: "2026-06") { activeFrom activeTo } }
```

Esperado: `activeTo: "2026-06-30"`. Prueba también que `activeToMonth: "2026-01"` devuelve error de entrada.

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 15: Vigencia en ingresos

Espejo exacto de la tarea 14 sobre `Income`. Se escribe completo a propósito: el implementador puede estar leyendo esta tarea sin haber visto la anterior.

**Files:**
- Modify: `src/finance/income/dto/create-income.input.ts`, `src/finance/income/incomes.service.ts`, `src/finance/income/incomes.resolver.ts`
- Test: `src/finance/income/incomes.service.spec.ts` (nuevo)

**Interfaces:**
- Consumes: `monthStart`, `monthEnd`, `isMonthKey`, `currentMonthKey` de la tarea 2; `Income.activeFrom`/`.activeTo` de la tarea 8; `FINANCE_EVENTS` de la tarea 6.
- Produces: `CreateIncomeInput.activeFromMonth?: string`; `IncomesService.end(user, uuid, activeToMonth: string | null): Promise<Income>`; `IncomesService.list(user, includeEnded: boolean)`; mutation `endIncome(uuid: ID!, activeToMonth: String): Income!`; query `incomes(includeEnded: Boolean = false)`. Lo consumen las tareas 16, 18 y 20.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// src/finance/income/incomes.service.spec.ts
import { BadRequestException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { IncomeCategory } from "@/common/enums";
import { User } from "@/core/users/entities/user.entity";

import { Income } from "./entities/income.entity";
import { IncomesService } from "./incomes.service";

const user = { id: 7, timezone: "America/Guatemala" } as User;

describe("IncomesService", () => {
  let service: IncomesService;
  let repo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    softDelete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  beforeEach(async () => {
    repo = {
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
      findOne: jest.fn(),
      softDelete: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        IncomesService,
        { provide: getRepositoryToken(Income), useValue: repo },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
      ],
    }).compile();

    service = moduleRef.get(IncomesService);
  });

  const baseInput = {
    name: "Sueldo",
    amount: 1200,
    category: IncomeCategory.SALARY,
    notifyEnabled: false,
  };

  it("usa el primer dia del mes indicado como activeFrom", async () => {
    const created = await service.create(user, { ...baseInput, activeFromMonth: "2026-03" });

    expect(created.activeFrom).toBe("2026-03-01");
    expect(created.activeTo).toBeNull();
  });

  it("usa el mes actual del usuario cuando no se indica ninguno", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-04-01T02:00:00Z"));

    const created = await service.create(user, { ...baseInput });

    expect(created.activeFrom).toBe("2026-03-01");

    jest.useRealTimers();
  });

  it("rechaza un mes con formato invalido", async () => {
    await expect(
      service.create(user, { ...baseInput, activeFromMonth: "abc" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("fija activeTo al ultimo dia del mes indicado", async () => {
    repo.findOne.mockResolvedValue({
      id: 1,
      uuid: "inc-1",
      userId: 7,
      activeFrom: "2026-03-01",
      activeTo: null,
    });

    const ended = await service.end(user, "inc-1", "2026-06");

    expect(ended.activeTo).toBe("2026-06-30");
  });

  it("reactiva el ingreso cuando se pasa null", async () => {
    repo.findOne.mockResolvedValue({
      id: 1,
      uuid: "inc-1",
      userId: 7,
      activeFrom: "2026-03-01",
      activeTo: "2026-06-30",
    });

    const reactivated = await service.end(user, "inc-1", null);

    expect(reactivated.activeTo).toBeNull();
  });

  it("rechaza una baja anterior al mes de inicio", async () => {
    repo.findOne.mockResolvedValue({
      id: 1,
      uuid: "inc-1",
      userId: 7,
      activeFrom: "2026-03-01",
      activeTo: null,
    });

    await expect(service.end(user, "inc-1", "2026-01")).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

```bash
yarn test src/finance/income/incomes.service.spec.ts
```

Esperado: FAIL de compilación.

- [ ] **Step 3: Añadir `activeFromMonth` al input de creación**

En `src/finance/income/dto/create-income.input.ts`, al final de la clase:

```ts
  /** Mes desde el que aplica el ingreso, YYYY-MM. Por defecto el mes actual. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: "activeFromMonth debe tener formato YYYY-MM" })
  activeFromMonth?: string;
```

Añade `Matches` al import de `class-validator`.

- [ ] **Step 4: Implementar `create`, `end` y `list`**

En `src/finance/income/incomes.service.ts`, añade los imports:

```ts
import { BadRequestException } from "@nestjs/common";

import {
  currentMonthKey,
  isMonthKey,
  monthEnd,
  monthStart,
} from "@/common/utils/month-window.util";
```

Sustituye `list`:

```ts
  list(user: User, includeEnded: boolean): Promise<Income[]> {
    const qb = this.repo
      .createQueryBuilder("i")
      .where("i.userId = :userId", { userId: user.id })
      .orderBy("i.createdAt", "DESC");

    if (!includeEnded) {
      qb.andWhere('(i."activeTo" IS NULL OR i."activeTo" >= :today)', {
        today: monthStart(currentMonthKey(user.timezone)),
      });
    }

    return qb.getMany();
  }
```

Sustituye el cuerpo de `create`:

```ts
  async create(user: User, input: CreateIncomeInput): Promise<Income> {
    const monthKey = input.activeFromMonth ?? currentMonthKey(user.timezone);
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException("activeFromMonth debe tener formato YYYY-MM");
    }

    const income = await this.repo.save(
      this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        name: input.name,
        amount: String(input.amount),
        receiveDay: input.receiveDay,
        category: input.category,
        notes: input.notes,
        notifyEnabled: input.notifyEnabled,
        activeFrom: monthStart(monthKey),
        activeTo: null,
      }),
    );
    this.events.emit(FINANCE_EVENTS.INCOME_CREATED, { userId: user.id, income });
    return income;
  }
```

Añade `end` después de `update`:

```ts
  /**
   * Da de baja el ingreso al final del mes indicado, o lo reactiva si el mes es
   * null. Es el unico camino que toca la vigencia: `update` no la acepta.
   */
  async end(user: User, uuid: string, activeToMonth: string | null): Promise<Income> {
    const income = await this.findOne(user, uuid);
    const before = { ...income };

    if (activeToMonth === null) {
      income.activeTo = null;
    } else {
      if (!isMonthKey(activeToMonth)) {
        throw new BadRequestException("activeToMonth debe tener formato YYYY-MM");
      }
      const activeTo = monthEnd(activeToMonth);
      if (activeTo < income.activeFrom) {
        throw new BadRequestException(
          "activeToMonth no puede ser anterior al mes en que empieza el ingreso",
        );
      }
      income.activeTo = activeTo;
    }

    const after = await this.repo.save(income);
    this.events.emit(FINANCE_EVENTS.INCOME_UPDATED, {
      userId: user.id,
      incomeId: after.id,
      before,
      after,
    });
    return after;
  }
```

- [ ] **Step 5: Exponer la query y la mutation**

En `src/finance/income/incomes.resolver.ts`:

```ts
  @Query(() => [Income], { name: "incomes" })
  list(
    @CurrentUser() user: User,
    @Args("includeEnded", { type: () => Boolean, defaultValue: false }) includeEnded: boolean,
  ): Promise<Income[]> {
    return this.svc.list(user, includeEnded);
  }

  @Mutation(() => Income)
  endIncome(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
    @Args("activeToMonth", { type: () => String, nullable: true }) activeToMonth?: string,
  ): Promise<Income> {
    return this.svc.end(user, uuid, activeToMonth ?? null);
  }
```

- [ ] **Step 6: Correr los tests y verificar que pasan**

```bash
yarn test src/finance/income/incomes.service.spec.ts
```

Esperado: PASS, 6 tests.

- [ ] **Step 7: Verificar en el Playground**

```graphql
mutation { createIncome(input: { name: "Sueldo", amount: 1200, category: SALARY, activeFromMonth: "2026-03" }) { uuid activeFrom activeTo } }
```

Esperado: `activeFrom: "2026-03-01"`.

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 16: Congelar el monto al fijar el estado de un mes

Es el criterio de aceptación §14.5 del spec: subir la renta en junio no debe reescribir lo que se pagó en marzo.

**Files:**
- Modify: `src/finance/expense-month/month-expense-status.service.ts`, `src/finance/income-month/month-income-status.service.ts`
- Test: `src/finance/expense-month/month-expense-status.service.spec.ts` (nuevo)

**Interfaces:**
- Consumes: `amount` de la tarea 8; `isActiveInMonth`, `isMonthKey` de la tarea 2.
- Produces: `MonthExpenseStatusService.set()` y `MonthIncomeStatusService.set()` que congelan el monto al crear la fila, validan el formato del mes y rechazan meses fuera de la vigencia. El evento `finance.expense.status.changed` pasa a llevar el monto congelado, no el vigente. Lo consumen las tareas 17, 18 y 20.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// src/finance/expense-month/month-expense-status.service.spec.ts
import { BadRequestException } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { ExpenseMonthStatus } from "@/common/enums";
import { User } from "@/core/users/entities/user.entity";
import { FixedExpense } from "@/finance/fixed-expense/entities/fixed-expense.entity";

import { MonthExpenseStatusEntity } from "./entities/month-expense-status.entity";
import { MonthExpenseStatusService } from "./month-expense-status.service";

const user = { id: 7, timezone: "UTC" } as User;

const expense = {
  id: 1,
  uuid: "exp-1",
  userId: 7,
  name: "Renta",
  amount: "500.00",
  activeFrom: "2026-03-01",
  activeTo: null,
};

describe("MonthExpenseStatusService", () => {
  let service: MonthExpenseStatusService;
  let repo: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock };
  let expensesRepo: { findOne: jest.Mock };
  let emit: jest.Mock;

  beforeEach(async () => {
    repo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
    };
    expensesRepo = { findOne: jest.fn().mockResolvedValue({ ...expense }) };
    emit = jest.fn();

    const moduleRef = await Test.createTestingModule({
      providers: [
        MonthExpenseStatusService,
        { provide: getRepositoryToken(MonthExpenseStatusEntity), useValue: repo },
        { provide: getRepositoryToken(FixedExpense), useValue: expensesRepo },
        { provide: EventEmitter2, useValue: { emit } },
      ],
    }).compile();

    service = moduleRef.get(MonthExpenseStatusService);
  });

  it("congela el monto vigente al crear la fila del mes", async () => {
    const row = await service.set(user, "exp-1", "2026-03", ExpenseMonthStatus.PAID);

    expect(row.amount).toBe("500.00");
    expect(row.paidAt).toBeInstanceOf(Date);
  });

  it("no reescribe el monto congelado cuando el estado cambia despues", async () => {
    repo.findOne.mockResolvedValue({
      id: 9,
      uuid: "row-1",
      userId: 7,
      expenseId: 1,
      monthKey: "2026-03",
      status: ExpenseMonthStatus.PAID,
      amount: "500.00",
      paidAt: new Date(),
    });
    // La plantilla ya subio de precio.
    expensesRepo.findOne.mockResolvedValue({ ...expense, amount: "550.00" });

    const row = await service.set(user, "exp-1", "2026-03", ExpenseMonthStatus.SKIPPED);

    expect(row.amount).toBe("500.00");
    expect(row.status).toBe(ExpenseMonthStatus.SKIPPED);
    expect(row.paidAt).toBeNull();
  });

  it("emite el evento con el monto congelado", async () => {
    await service.set(user, "exp-1", "2026-03", ExpenseMonthStatus.PAID);

    expect(emit).toHaveBeenCalledWith(
      "finance.expense.status.changed",
      expect.objectContaining({ amount: 500, monthKey: "2026-03" }),
    );
  });

  it("rechaza un mes con formato invalido", async () => {
    await expect(
      service.set(user, "exp-1", "2026-3", ExpenseMonthStatus.PAID),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rechaza un mes anterior al inicio de la vigencia", async () => {
    await expect(
      service.set(user, "exp-1", "2026-02", ExpenseMonthStatus.PAID),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rechaza un mes posterior a la baja", async () => {
    expensesRepo.findOne.mockResolvedValue({ ...expense, activeTo: "2026-06-30" });

    await expect(
      service.set(user, "exp-1", "2026-07", ExpenseMonthStatus.PAID),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

```bash
yarn test src/finance/expense-month/month-expense-status.service.spec.ts
```

Esperado: FAIL: el servicio no congela el monto ni valida nada.

- [ ] **Step 3: Reescribir `set()` en el servicio de gastos**

En `src/finance/expense-month/month-expense-status.service.ts`, añade los imports:

```ts
import { BadRequestException } from "@nestjs/common";

import { isActiveInMonth, isMonthKey } from "@/common/utils/month-window.util";
```

y sustituye el método `set` completo por:

```ts
  async set(
    user: User,
    expenseUuid: string,
    monthKey: string,
    next: ExpenseMonthStatus,
  ): Promise<MonthExpenseStatusEntity> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException("monthKey debe tener formato YYYY-MM");
    }

    const expense = await this.expensesRepo.findOne({ where: { uuid: expenseUuid } });
    if (!expense) throw new NotFoundException();
    if (expense.userId !== user.id) throw new ForbiddenException();

    if (!isActiveInMonth(expense.activeFrom, expense.activeTo, monthKey)) {
      throw new BadRequestException(
        `el gasto no esta vigente en ${monthKey}`,
      );
    }

    let row = await this.repo.findOne({ where: { expenseId: expense.id, monthKey } });
    const prev = row?.status ?? ExpenseMonthStatus.PENDING;

    if (!row) {
      // Primera vez que se toca este mes: se congela el monto vigente. A partir
      // de aqui, editar la plantilla no reescribe lo que paso en este mes.
      row = this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        expenseId: expense.id,
        monthKey,
        status: next,
        amount: expense.amount,
        paidAt: next === ExpenseMonthStatus.PAID ? new Date() : null,
      });
    } else {
      row.status = next;
      row.paidAt = next === ExpenseMonthStatus.PAID ? new Date() : null;
      // row.amount NO se toca: es el monto del momento en que se registro.
    }

    const saved = await this.repo.save(row);

    this.events.emit(FINANCE_EVENTS.EXPENSE_STATUS_CHANGED, {
      userId: user.id,
      expenseId: expense.id,
      monthKey,
      prev,
      next,
      name: expense.name,
      amount: Number(saved.amount),
    });

    return saved;
  }
```

- [ ] **Step 4: Aplicar el mismo cambio al servicio de ingresos**

En `src/finance/income-month/month-income-status.service.ts`, añade los mismos imports y sustituye `set` por:

```ts
  async set(
    user: User,
    incomeUuid: string,
    monthKey: string,
    next: IncomeMonthStatus,
  ): Promise<MonthIncomeStatusEntity> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException("monthKey debe tener formato YYYY-MM");
    }

    const income = await this.incomesRepo.findOne({ where: { uuid: incomeUuid } });
    if (!income) throw new NotFoundException();
    if (income.userId !== user.id) throw new ForbiddenException();

    if (!isActiveInMonth(income.activeFrom, income.activeTo, monthKey)) {
      throw new BadRequestException(`el ingreso no esta vigente en ${monthKey}`);
    }

    let row = await this.repo.findOne({ where: { incomeId: income.id, monthKey } });
    const prev = row?.status ?? IncomeMonthStatus.PENDING;

    if (!row) {
      row = this.repo.create({
        uuid: uuidv4(),
        userId: user.id,
        incomeId: income.id,
        monthKey,
        status: next,
        amount: income.amount,
        receivedAt: next === IncomeMonthStatus.RECEIVED ? new Date() : null,
      });
    } else {
      row.status = next;
      row.receivedAt = next === IncomeMonthStatus.RECEIVED ? new Date() : null;
      // row.amount NO se toca.
    }

    const saved = await this.repo.save(row);

    this.events.emit(FINANCE_EVENTS.INCOME_STATUS_CHANGED, {
      userId: user.id,
      incomeId: income.id,
      monthKey,
      prev,
      next,
      name: income.name,
      amount: Number(saved.amount),
    });

    return saved;
  }
```

Comprueba cómo se llama el repositorio de ingresos inyectado en ese servicio (puede ser `incomesRepo` o `repoIncomes`) y usa el nombre real:

```bash
grep -n "InjectRepository" src/finance/income-month/month-income-status.service.ts
```

- [ ] **Step 5: Correr los tests y verificar que pasan**

```bash
yarn test src/finance/expense-month
```

Esperado: PASS, 6 tests.

- [ ] **Step 6: Verificar el congelado de punta a punta**

```bash
yarn start:dev
```

1. Crea un gasto de 500 con `activeFromMonth: "2026-03"`.
2. Márcalo pagado en marzo: `setExpenseStatus(expenseUuid: "<uuid>", monthKey: "2026-03", status: PAID)`.
3. Súbele el monto: `updateFixedExpense(uuid: "<uuid>", input: { amount: 550 })`.
4. Comprueba en la base que marzo sigue a 500:

```bash
psql -U postgres -h localhost -d goalslocal -c "SELECT \"monthKey\", status, amount FROM month_expense_status;"
```

Esperado: una fila con `2026-03 | paid | 500.00`. Si sale 550, el `row.amount` se está reescribiendo.

5. Comprueba que un mes fuera de vigencia se rechaza: `setExpenseStatus(expenseUuid: "<uuid>", monthKey: "2026-01", status: PAID)` debe devolver el error "el gasto no esta vigente en 2026-01".

- [ ] **Step 7: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 17: Query `expenseMonthPlan`

La pieza central del módulo. Sustituye a `monthExpenseStatuses`, que solo devolvía las filas ya marcadas y dejaba al cliente la tarea de adivinar qué gastos aplicaban al mes.

**Files:**
- Create: `src/finance/expense-month/types/expense-month-plan.type.ts`, `src/finance/expense-month/expense-month.repository.ts`
- Modify: `src/finance/expense-month/entities/month-expense-status.entity.ts`, `src/finance/expense-month/month-expense-status.service.ts`, `src/finance/expense-month/month-expense-status.resolver.ts`, `src/finance/expense-month/month-expense-status.module.ts`, `src/finance/expense-month/month-expense-status.service.spec.ts`

**Interfaces:**
- Consumes: `monthStart`, `monthEnd`, `isMonthKey` de la tarea 2; la vigencia de la tarea 14; el monto congelado de la tarea 16.
- Produces:
  - `ExpenseMonthPlanItem` con `expenseUuid: string`, `name: string`, `amount: number`, `dueDay: number | null`, `category: ExpenseCategory`, `notes: string | null`, `notifyEnabled: boolean`, `status: ExpenseMonthStatus`, `paidAt: Date | null`.
  - `ExpenseMonthPlan` con `monthKey: string` e `items: ExpenseMonthPlanItem[]`.
  - `ExpenseMonthRepository.findPlan(userId: number, monthKey: string): Promise<ExpenseMonthPlanRow[]>`, exportado por `MonthExpenseStatusModule` para que la tarea 20 lo reutilice.
  - `MonthExpenseStatusService.plan(user, monthKey): Promise<ExpenseMonthPlan>` y `set(...)` que ahora devuelve `ExpenseMonthPlanItem`.
  - Query `expenseMonthPlan(monthKey: String!): ExpenseMonthPlan!` y mutation `setExpenseMonthStatus(expenseUuid: ID!, monthKey: String!, status: ExpenseMonthStatus!): ExpenseMonthPlanItem!`.
  - `MonthExpenseStatusEntity` desaparece del SDL.

- [ ] **Step 1: Escribir los tipos de salida**

```ts
// src/finance/expense-month/types/expense-month-plan.type.ts
import { Field, Float, ID, Int, ObjectType } from "@nestjs/graphql";

import { ExpenseCategory, ExpenseMonthStatus } from "@/common/enums";

/** Un gasto tal como aplica a un mes concreto, con su estado de ese mes. */
@ObjectType()
export class ExpenseMonthPlanItem {
  @Field(() => ID)
  expenseUuid!: string;

  @Field()
  name!: string;

  /** Monto congelado si el mes ya se marco; el vigente de la plantilla si no. */
  @Field(() => Float)
  amount!: number;

  @Field(() => Int, { nullable: true })
  dueDay?: number | null;

  @Field(() => ExpenseCategory)
  category!: ExpenseCategory;

  @Field(() => String, { nullable: true })
  notes?: string | null;

  @Field()
  notifyEnabled!: boolean;

  @Field(() => ExpenseMonthStatus)
  status!: ExpenseMonthStatus;

  @Field(() => Date, { nullable: true })
  paidAt?: Date | null;
}

@ObjectType()
export class ExpenseMonthPlan {
  @Field()
  monthKey!: string;

  @Field(() => [ExpenseMonthPlanItem])
  items!: ExpenseMonthPlanItem[];
}
```

- [ ] **Step 2: Escribir el repositorio con la query del plan**

```ts
// src/finance/expense-month/expense-month.repository.ts
import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";

import { ExpenseCategory, ExpenseMonthStatus } from "@/common/enums";
import { monthEnd, monthStart } from "@/common/utils/month-window.util";

export interface ExpenseMonthPlanRow {
  expenseUuid: string;
  name: string;
  amount: string;
  dueDay: number | null;
  category: ExpenseCategory;
  notes: string | null;
  notifyEnabled: boolean;
  status: ExpenseMonthStatus;
  paidAt: Date | null;
}

@Injectable()
export class ExpenseMonthRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Gastos vigentes en el mes, con el estado y el monto de ese mes.
   *
   * La regla de vigencia vive aqui y solo aqui: la comparten esta query y los
   * agregados de analiticas. Si un mes no tiene fila en month_expense_status,
   * el estado es 'pending' y el monto es el vigente de la plantilla.
   */
  findPlan(userId: number, monthKey: string): Promise<ExpenseMonthPlanRow[]> {
    return this.dataSource.query(
      `
      SELECT
        e.uuid                        AS "expenseUuid",
        e.name                        AS "name",
        COALESCE(s.amount, e.amount)  AS "amount",
        e."dueDay"                    AS "dueDay",
        e.category                    AS "category",
        e.notes                       AS "notes",
        e."notifyEnabled"             AS "notifyEnabled",
        COALESCE(s.status, 'pending') AS "status",
        s."paidAt"                    AS "paidAt"
      FROM fixed_expenses e
      LEFT JOIN month_expense_status s
             ON s."expenseId" = e.id
            AND s."monthKey" = $2
      WHERE e."userId" = $1
        AND e."deletedAt" IS NULL
        AND e."activeFrom" <= $4::date
        AND (e."activeTo" IS NULL OR e."activeTo" >= $3::date)
      ORDER BY e."dueDay" ASC NULLS LAST, e.name ASC
      `,
      [userId, monthKey, monthStart(monthKey), monthEnd(monthKey)],
    );
  }
}
```

- [ ] **Step 3: Añadir `plan()` al servicio y cambiar el retorno de `set()`**

En `src/finance/expense-month/month-expense-status.service.ts`:

1. Inyecta el repositorio nuevo en el constructor, junto a los que ya hay:

```ts
    private readonly planRepo: ExpenseMonthRepository,
```

2. Añade los imports:

```ts
import { ExpenseMonthRepository, ExpenseMonthPlanRow } from "./expense-month.repository";
import { ExpenseMonthPlan, ExpenseMonthPlanItem } from "./types/expense-month-plan.type";
```

3. Borra el método `list()` (lo reemplaza `plan()`) y añade:

```ts
  async plan(user: User, monthKey: string): Promise<ExpenseMonthPlan> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException("monthKey debe tener formato YYYY-MM");
    }
    const rows = await this.planRepo.findPlan(user.id, monthKey);
    return { monthKey, items: rows.map(toPlanItem) };
  }
```

4. Añade el mapeador al final del archivo, fuera de la clase (es una función pura, no depende de estado):

```ts
const toPlanItem = (row: ExpenseMonthPlanRow): ExpenseMonthPlanItem => ({
  expenseUuid: row.expenseUuid,
  name: row.name,
  // numeric de Postgres llega como string
  amount: Number(row.amount),
  dueDay: row.dueDay,
  category: row.category,
  notes: row.notes,
  notifyEnabled: row.notifyEnabled,
  status: row.status,
  paidAt: row.paidAt,
});
```

5. Cambia el final de `set()`: en vez de `return saved;`, devuelve el ítem del plan. Cambia también la firma a `Promise<ExpenseMonthPlanItem>`:

```ts
    return {
      expenseUuid: expense.uuid,
      name: expense.name,
      amount: Number(saved.amount),
      dueDay: expense.dueDay ?? null,
      category: expense.category,
      notes: expense.notes ?? null,
      notifyEnabled: expense.notifyEnabled,
      status: saved.status,
      paidAt: saved.paidAt,
    };
```

- [ ] **Step 4: Ajustar los tests de la tarea 16 al contrato nuevo**

`set()` ya no devuelve la entidad, así que `amount` pasa de `"500.00"` (string) a `500` (number). En `src/finance/expense-month/month-expense-status.service.spec.ts` cambia estas tres aserciones:

```ts
    // antes: expect(row.amount).toBe("500.00");
    expect(row.amount).toBe(500);
```

```ts
    // en el test "no reescribe el monto congelado..."
    expect(row.amount).toBe(500);
```

Y añade al `useValue` del `getRepositoryToken(FixedExpense)` nada nuevo, pero **sí** registra el repositorio del plan entre los providers del módulo de test:

```ts
        { provide: ExpenseMonthRepository, useValue: { findPlan: jest.fn() } },
```

con su import:

```ts
import { ExpenseMonthRepository } from "./expense-month.repository";
```

- [ ] **Step 5: Sacar la entidad del schema público**

En `src/finance/expense-month/entities/month-expense-status.entity.ts`:

1. Borra el decorador `@ObjectType()` de la clase.
2. Borra todos los `@Field(...)` de sus propiedades.
3. Borra el import de `Field`, `ID` y `ObjectType` de `@nestjs/graphql` (el archivo ya no usa nada de ese paquete).

La tabla sigue existiendo igual; lo único que cambia es que deja de salir al cliente.

- [ ] **Step 6: Reescribir el resolver**

```ts
// src/finance/expense-month/month-expense-status.resolver.ts
import { Args, ID, Mutation, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/core/auth/decorators/user.decorators";
import { ExpenseMonthStatus } from "@/common/enums";
import { User } from "@/core/users/entities/user.entity";

import { MonthExpenseStatusService } from "./month-expense-status.service";
import { ExpenseMonthPlan, ExpenseMonthPlanItem } from "./types/expense-month-plan.type";

@Resolver(() => ExpenseMonthPlan)
export class MonthExpenseStatusResolver {
  constructor(private readonly svc: MonthExpenseStatusService) {}

  @Query(() => ExpenseMonthPlan, { name: "expenseMonthPlan" })
  plan(@CurrentUser() user: User, @Args("monthKey") monthKey: string): Promise<ExpenseMonthPlan> {
    return this.svc.plan(user, monthKey);
  }

  @Mutation(() => ExpenseMonthPlanItem)
  setExpenseMonthStatus(
    @CurrentUser() user: User,
    @Args("expenseUuid", { type: () => ID }) expenseUuid: string,
    @Args("monthKey") monthKey: string,
    @Args("status", { type: () => ExpenseMonthStatus }) status: ExpenseMonthStatus,
  ): Promise<ExpenseMonthPlanItem> {
    return this.svc.set(user, expenseUuid, monthKey, status);
  }
}
```

- [ ] **Step 7: Registrar y exportar el repositorio en el módulo**

En `src/finance/expense-month/month-expense-status.module.ts`, añade `ExpenseMonthRepository` a `providers` y a `exports` (la tarea 20 lo necesita desde el módulo de analíticas):

```ts
  providers: [MonthExpenseStatusResolver, MonthExpenseStatusService, ExpenseMonthRepository],
  exports: [MonthExpenseStatusService, ExpenseMonthRepository],
```

con su import.

- [ ] **Step 8: Correr build y tests**

```bash
yarn build
yarn test src/finance
```

Esperado: build sin errores y los tests de Finanzas verdes.

- [ ] **Step 9: Verificar el plan del mes de punta a punta**

```bash
yarn start:dev
```

1. Crea dos gastos: uno con `activeFromMonth: "2026-03"` (Renta, 500) y otro con `activeFromMonth: "2026-05"` (Gym, 40).
2. Pide el plan de marzo y el de mayo:

```graphql
query { expenseMonthPlan(monthKey: "2026-03") { monthKey items { name amount status dueDay } } }
```

Esperado: solo Renta.

```graphql
query { expenseMonthPlan(monthKey: "2026-05") { monthKey items { name amount status } } }
```

Esperado: Renta **y** Gym, las dos con `status: PENDING`.

3. Marca Renta pagada en marzo y vuelve a pedir marzo: `status: PAID` y `paidAt` con valor.
4. Da de baja Renta con `endFixedExpense(uuid: "<uuid>", activeToMonth: "2026-04")` y pide mayo: Renta ya no aparece; pide marzo: Renta sigue ahí, pagada.

Ese paso 4 es el criterio de aceptación §14.6 del spec.

- [ ] **Step 10: Comprobar que la entidad salió del SDL**

```bash
grep -n "MonthExpenseStatusEntity\|monthExpenseStatuses\|setExpenseStatus(" src/schema.gql
grep -n "ExpenseMonthPlan\|expenseMonthPlan\|setExpenseMonthStatus" src/schema.gql
```

Esperado: el primer grep no encuentra nada; el segundo encuentra los tipos y las dos operaciones.

- [ ] **Step 11: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 18: Query `incomeMonthPlan`

Espejo de la tarea 17 sobre ingresos. Se escribe completo a propósito.

**Files:**
- Create: `src/finance/income-month/types/income-month-plan.type.ts`, `src/finance/income-month/income-month.repository.ts`
- Modify: `src/finance/income-month/entities/month-income-status.entity.ts`, `src/finance/income-month/month-income-status.service.ts`, `src/finance/income-month/month-income-status.resolver.ts`, `src/finance/income-month/month-income-status.module.ts`

**Interfaces:**
- Consumes: lo mismo que la tarea 17, sobre `Income`.
- Produces: `IncomeMonthPlanItem` (`incomeUuid`, `name`, `amount: number`, `receiveDay: number | null`, `category: IncomeCategory`, `notes`, `notifyEnabled`, `status: IncomeMonthStatus`, `receivedAt: Date | null`), `IncomeMonthPlan`, `IncomeMonthRepository.findPlan(userId, monthKey)` exportado por el módulo, `MonthIncomeStatusService.plan()`, query `incomeMonthPlan(monthKey: String!): IncomeMonthPlan!`, mutation `setIncomeMonthStatus(...): IncomeMonthPlanItem!`. Lo consume la tarea 20.

- [ ] **Step 1: Escribir los tipos de salida**

```ts
// src/finance/income-month/types/income-month-plan.type.ts
import { Field, Float, ID, Int, ObjectType } from "@nestjs/graphql";

import { IncomeCategory, IncomeMonthStatus } from "@/common/enums";

/** Un ingreso tal como aplica a un mes concreto, con su estado de ese mes. */
@ObjectType()
export class IncomeMonthPlanItem {
  @Field(() => ID)
  incomeUuid!: string;

  @Field()
  name!: string;

  /** Monto congelado si el mes ya se marco; el vigente de la plantilla si no. */
  @Field(() => Float)
  amount!: number;

  @Field(() => Int, { nullable: true })
  receiveDay?: number | null;

  @Field(() => IncomeCategory)
  category!: IncomeCategory;

  @Field(() => String, { nullable: true })
  notes?: string | null;

  @Field()
  notifyEnabled!: boolean;

  @Field(() => IncomeMonthStatus)
  status!: IncomeMonthStatus;

  @Field(() => Date, { nullable: true })
  receivedAt?: Date | null;
}

@ObjectType()
export class IncomeMonthPlan {
  @Field()
  monthKey!: string;

  @Field(() => [IncomeMonthPlanItem])
  items!: IncomeMonthPlanItem[];
}
```

- [ ] **Step 2: Escribir el repositorio**

```ts
// src/finance/income-month/income-month.repository.ts
import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";

import { IncomeCategory, IncomeMonthStatus } from "@/common/enums";
import { monthEnd, monthStart } from "@/common/utils/month-window.util";

export interface IncomeMonthPlanRow {
  incomeUuid: string;
  name: string;
  amount: string;
  receiveDay: number | null;
  category: IncomeCategory;
  notes: string | null;
  notifyEnabled: boolean;
  status: IncomeMonthStatus;
  receivedAt: Date | null;
}

@Injectable()
export class IncomeMonthRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Ingresos vigentes en el mes, con el estado y el monto de ese mes. Misma
   * regla de vigencia que los gastos.
   */
  findPlan(userId: number, monthKey: string): Promise<IncomeMonthPlanRow[]> {
    return this.dataSource.query(
      `
      SELECT
        i.uuid                        AS "incomeUuid",
        i.name                        AS "name",
        COALESCE(s.amount, i.amount)  AS "amount",
        i."receiveDay"                AS "receiveDay",
        i.category                    AS "category",
        i.notes                       AS "notes",
        i."notifyEnabled"             AS "notifyEnabled",
        COALESCE(s.status, 'pending') AS "status",
        s."receivedAt"                AS "receivedAt"
      FROM incomes i
      LEFT JOIN month_income_status s
             ON s."incomeId" = i.id
            AND s."monthKey" = $2
      WHERE i."userId" = $1
        AND i."deletedAt" IS NULL
        AND i."activeFrom" <= $4::date
        AND (i."activeTo" IS NULL OR i."activeTo" >= $3::date)
      ORDER BY i."receiveDay" ASC NULLS LAST, i.name ASC
      `,
      [userId, monthKey, monthStart(monthKey), monthEnd(monthKey)],
    );
  }
}
```

- [ ] **Step 3: Añadir `plan()` al servicio y cambiar el retorno de `set()`**

En `src/finance/income-month/month-income-status.service.ts`:

1. Inyecta `private readonly planRepo: IncomeMonthRepository,` en el constructor.
2. Añade los imports:

```ts
import { IncomeMonthRepository, IncomeMonthPlanRow } from "./income-month.repository";
import { IncomeMonthPlan, IncomeMonthPlanItem } from "./types/income-month-plan.type";
```

3. Borra `list()` y añade:

```ts
  async plan(user: User, monthKey: string): Promise<IncomeMonthPlan> {
    if (!isMonthKey(monthKey)) {
      throw new BadRequestException("monthKey debe tener formato YYYY-MM");
    }
    const rows = await this.planRepo.findPlan(user.id, monthKey);
    return { monthKey, items: rows.map(toPlanItem) };
  }
```

4. Añade el mapeador al final del archivo, fuera de la clase:

```ts
const toPlanItem = (row: IncomeMonthPlanRow): IncomeMonthPlanItem => ({
  incomeUuid: row.incomeUuid,
  name: row.name,
  // numeric de Postgres llega como string
  amount: Number(row.amount),
  receiveDay: row.receiveDay,
  category: row.category,
  notes: row.notes,
  notifyEnabled: row.notifyEnabled,
  status: row.status,
  receivedAt: row.receivedAt,
});
```

5. Cambia la firma de `set()` a `Promise<IncomeMonthPlanItem>` y sustituye `return saved;` por:

```ts
    return {
      incomeUuid: income.uuid,
      name: income.name,
      amount: Number(saved.amount),
      receiveDay: income.receiveDay ?? null,
      category: income.category,
      notes: income.notes ?? null,
      notifyEnabled: income.notifyEnabled,
      status: saved.status,
      receivedAt: saved.receivedAt,
    };
```

- [ ] **Step 4: Sacar la entidad del schema público**

En `src/finance/income-month/entities/month-income-status.entity.ts`: borra el `@ObjectType()`, todos los `@Field(...)` y el import de `@nestjs/graphql`.

- [ ] **Step 5: Reescribir el resolver**

```ts
// src/finance/income-month/month-income-status.resolver.ts
import { Args, ID, Mutation, Query, Resolver } from "@nestjs/graphql";

import { CurrentUser } from "@/core/auth/decorators/user.decorators";
import { IncomeMonthStatus } from "@/common/enums";
import { User } from "@/core/users/entities/user.entity";

import { MonthIncomeStatusService } from "./month-income-status.service";
import { IncomeMonthPlan, IncomeMonthPlanItem } from "./types/income-month-plan.type";

@Resolver(() => IncomeMonthPlan)
export class MonthIncomeStatusResolver {
  constructor(private readonly svc: MonthIncomeStatusService) {}

  @Query(() => IncomeMonthPlan, { name: "incomeMonthPlan" })
  plan(@CurrentUser() user: User, @Args("monthKey") monthKey: string): Promise<IncomeMonthPlan> {
    return this.svc.plan(user, monthKey);
  }

  @Mutation(() => IncomeMonthPlanItem)
  setIncomeMonthStatus(
    @CurrentUser() user: User,
    @Args("incomeUuid", { type: () => ID }) incomeUuid: string,
    @Args("monthKey") monthKey: string,
    @Args("status", { type: () => IncomeMonthStatus }) status: IncomeMonthStatus,
  ): Promise<IncomeMonthPlanItem> {
    return this.svc.set(user, incomeUuid, monthKey, status);
  }
}
```

- [ ] **Step 6: Registrar y exportar el repositorio**

En `src/finance/income-month/month-income-status.module.ts`, añade `IncomeMonthRepository` a `providers` y a `exports`:

```ts
  providers: [MonthIncomeStatusResolver, MonthIncomeStatusService, IncomeMonthRepository],
  exports: [MonthIncomeStatusService, IncomeMonthRepository],
```

- [ ] **Step 7: Correr build y tests**

```bash
yarn build
yarn test
```

Esperado: todo verde.

- [ ] **Step 8: Verificar de punta a punta**

```bash
yarn start:dev
```

```graphql
query { incomeMonthPlan(monthKey: "2026-03") { monthKey items { name amount status receiveDay } } }
```

Esperado: los ingresos vigentes en marzo, con `status: PENDING`. Marca uno como recibido y vuelve a pedirlo:

```graphql
mutation { setIncomeMonthStatus(incomeUuid: "<uuid>", monthKey: "2026-03", status: RECEIVED) { name amount status receivedAt } }
```

Esperado: `status: RECEIVED` y `receivedAt` con valor.

- [ ] **Step 9: Comprobar el SDL**

```bash
grep -n "MonthIncomeStatusEntity\|monthIncomeStatuses\|setIncomeStatus(" src/schema.gql
grep -n "IncomeMonthPlan\|incomeMonthPlan\|setIncomeMonthStatus" src/schema.gql
```

Esperado: el primero sin resultados, el segundo con los tipos y las operaciones.

- [ ] **Step 10: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 19: uuid en el historial de Finanzas, renombrado y `SuccessResponse`

**Files:**
- Modify: `src/finance/history/history-finance.listener.ts`, `src/finance/history/history-finance.service.ts`, `src/finance/history/history-finance.resolver.ts`, `src/finance/expense-month/month-expense-status.service.ts`, `src/finance/income-month/month-income-status.service.ts`, `src/finance/fixed-expense/fixed-expenses.service.ts`, `src/finance/fixed-expense/fixed-expenses.resolver.ts`, `src/finance/income/incomes.service.ts`, `src/finance/income/incomes.resolver.ts`, `src/finance/analytics/analytics-finance.resolver.ts`

**Interfaces:**
- Consumes: `HistoryFinanceEntry.entityUuid` de la tarea 8; `SuccessResponse`, `ok()` de la tarea 1; `FINANCE_EVENTS` de la tarea 6.
- Produces: la superficie final del módulo Finanzas. Queries: `fixedExpenses`, `incomes`, `expenseMonthPlan`, `incomeMonthPlan`, `financeHistory`, `financeAnalytics`, `financeAnalyticsRange`. Mutations: `createFixedExpense`, `updateFixedExpense`, `endFixedExpense`, `deleteFixedExpense`, `setExpenseMonthStatus`, `createIncome`, `updateIncome`, `endIncome`, `deleteIncome`, `setIncomeMonthStatus`, `rebuildFinanceAnalytics`. Los eventos de estado mensual llevan `expenseUuid` / `incomeUuid`. Lo consume el plan del app.

- [ ] **Step 1: Añadir el uuid a los eventos de estado mensual**

En `src/finance/expense-month/month-expense-status.service.ts`, en el `this.events.emit(FINANCE_EVENTS.EXPENSE_STATUS_CHANGED, {...})`, añade:

```ts
      expenseUuid: expense.uuid,
```

En `src/finance/income-month/month-income-status.service.ts`, en el emit de `INCOME_STATUS_CHANGED`, añade:

```ts
      incomeUuid: income.uuid,
```

- [ ] **Step 2: Escribir el test que falla**

```ts
// src/finance/history/history-finance.listener.spec.ts
import { Test } from "@nestjs/testing";

import {
  ExpenseCategory,
  ExpenseMonthStatus,
  HistoryFinanceAction,
} from "@/common/enums";

import { HistoryFinanceListener } from "./history-finance.listener";
import { HistoryFinanceService } from "./history-finance.service";

describe("HistoryFinanceListener", () => {
  const insert = jest.fn().mockResolvedValue(undefined);
  let listener: HistoryFinanceListener;

  beforeEach(async () => {
    insert.mockClear();
    const moduleRef = await Test.createTestingModule({
      providers: [
        HistoryFinanceListener,
        { provide: HistoryFinanceService, useValue: { insert } },
      ],
    }).compile();
    listener = moduleRef.get(HistoryFinanceListener);
  });

  it("guarda el uuid del gasto al crearlo", async () => {
    await listener.onExpenseCreated({
      userId: 7,
      expense: {
        id: 1,
        uuid: "exp-uuid-1",
        name: "Renta",
        amount: "500",
        category: ExpenseCategory.HOUSING,
      },
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryFinanceAction.EXPENSE_CREATED,
        entityUuid: "exp-uuid-1",
        entityName: "Renta",
      }),
    );
  });

  it("guarda el uuid del gasto al marcarlo pagado", async () => {
    await listener.onExpenseStatus({
      userId: 7,
      expenseId: 1,
      expenseUuid: "exp-uuid-1",
      monthKey: "2026-03",
      prev: ExpenseMonthStatus.PENDING,
      next: ExpenseMonthStatus.PAID,
      name: "Renta",
      amount: 500,
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: HistoryFinanceAction.EXPENSE_MARKED_PAID,
        entityUuid: "exp-uuid-1",
        monthKey: "2026-03",
      }),
    );
  });
});
```

Antes de correrlo, comprueba los nombres reales de los manejadores del listener (pueden diferir de `onExpenseCreated` / `onExpenseStatus`):

```bash
grep -n "@OnEvent\|async on" src/finance/history/history-finance.listener.ts
```

Ajusta los nombres del test a los reales.

- [ ] **Step 3: Correr el test y verificar que falla**

```bash
yarn test src/finance/history/history-finance.listener.spec.ts
```

Esperado: FAIL de tipos (las interfaces de payload del listener no tienen `uuid` ni `expenseUuid`) o de aserción.

- [ ] **Step 4: Pasar los uuid en el listener**

En `src/finance/history/history-finance.listener.ts`:

1. Añade `uuid: string;` a las interfaces locales de payload de gasto e ingreso.
2. Añade `expenseUuid: string;` al tipo del payload de `expense.status.changed`, e `incomeUuid: string;` al de `income.status.changed`.
3. En cada manejador, añade el uuid a la llamada de `insert`, junto a `entityName`:
   - creación / actualización: `entityUuid: p.expense.uuid` (o `p.after.uuid` en la actualización).
   - borrado: `entityUuid: p.snapshot.uuid`.
   - cambio de estado: `entityUuid: p.expenseUuid` (e `p.incomeUuid` en el de ingresos).

- [ ] **Step 5: Ampliar la firma de `insert()`**

En `src/finance/history/history-finance.service.ts`, añade al tipo del parámetro de `insert()`:

```ts
  entityUuid?: string | null;
```

y al objeto que construye la fila:

```ts
      entityUuid: input.entityUuid ?? null,
```

- [ ] **Step 6: Correr el test y verificar que pasa**

```bash
yarn test src/finance/history
```

Esperado: PASS, 2 tests.

- [ ] **Step 7: Cambiar los dos `delete*` de Finanzas a `SuccessResponse`**

En `src/finance/fixed-expense/fixed-expenses.service.ts`, sustituye `remove` por:

```ts
  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const snapshot = await this.findOne(user, uuid);
    await this.repo.softDelete({ id: snapshot.id });
    this.events.emit(FINANCE_EVENTS.EXPENSE_DELETED, {
      userId: user.id,
      expenseId: snapshot.id,
      snapshot,
    });
    return ok(uuid);
  }
```

con el import:

```ts
import { SuccessResponse, ok } from "@/common/types/success-response.type";
```

Y en `src/finance/fixed-expense/fixed-expenses.resolver.ts`:

```ts
  @Mutation(() => SuccessResponse)
  deleteFixedExpense(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.svc.remove(user, uuid);
  }
```

Haz lo mismo en `src/finance/income/incomes.service.ts`:

```ts
  async remove(user: User, uuid: string): Promise<SuccessResponse> {
    const snapshot = await this.findOne(user, uuid);
    await this.repo.softDelete({ id: snapshot.id });
    this.events.emit(FINANCE_EVENTS.INCOME_DELETED, {
      userId: user.id,
      incomeId: snapshot.id,
      snapshot,
    });
    return ok(uuid);
  }
```

y en `src/finance/income/incomes.resolver.ts`:

```ts
  @Mutation(() => SuccessResponse)
  deleteIncome(
    @CurrentUser() user: User,
    @Args("uuid", { type: () => ID }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.svc.remove(user, uuid);
  }
```

- [ ] **Step 8: Renombrar historial y analíticas de Finanzas**

En `src/finance/history/history-finance.resolver.ts`:

```ts
  @Query(() => HistoryFinanceConnection, { name: "financeHistory" })
```

En `src/finance/analytics/analytics-finance.resolver.ts`:

```ts
  @Query(() => AnalyticsFinance, { name: "financeAnalytics", nullable: true })
```

```ts
  @Query(() => [AnalyticsFinance], { name: "financeAnalyticsRange" })
```

- [ ] **Step 9: Verificar build, tests y SDL**

```bash
yarn build
yarn test
yarn start:dev
```

Corta tras el arranque y comprueba:

```bash
grep -n "financeHistory\|financeAnalytics\|endFixedExpense\|endIncome" src/schema.gql
grep -n "historyFinance\|analyticsFinance" src/schema.gql
grep -n "deleteFixedExpense\|deleteIncome" src/schema.gql
```

Esperado: los nombres nuevos presentes, los viejos ausentes, y los dos `delete*` devolviendo `SuccessResponse!`.

- [ ] **Step 10: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

## Fase 5 — Analíticas

### Task 20: Partir el reconciliador por dominio y usar `completedAt`

Hoy `AnalyticsReconcileService` vive en el dominio Metas y su método `rebuildFinance` escribe en las tablas de Finanzas con SQL crudo. El guardia de la tarea 7 no lo detecta porque no hay import, pero es exactamente el acoplamiento que queremos eliminar.

**Files:**
- Modify: `src/goals/analytics/analytics-reconcile.service.ts` (se queda solo con Metas), `src/goals/analytics/analytics-goals.module.ts`, `src/goals/analytics/analytics-goals.resolver.ts`
- Create: `src/finance/analytics/analytics-reconcile.service.ts`
- Modify: `src/finance/analytics/analytics-finance.module.ts`, `src/finance/analytics/analytics-finance.resolver.ts`
- Modify: `src/module-boundaries.spec.ts` (añadir un test de tablas)

**Interfaces:**
- Consumes: `Goal.completedAt` de la tarea 8; `previousMonthKey` de la tarea 2; `SuccessResponse`, `ok()` de la tarea 1.
- Produces:
  - `GoalsAnalyticsReconcileService.rebuild(yearMonth: string): Promise<void>` en `src/goals/analytics/analytics-reconcile.service.ts`, con su propio `@Cron("0 5 1 * *")`.
  - `FinanceAnalyticsReconcileService.rebuild(yearMonth: string): Promise<void>` en `src/finance/analytics/analytics-reconcile.service.ts`, con su propio `@Cron("0 10 1 * *")`.
  - Mutation `rebuildFinanceAnalytics(yearMonth: String!): SuccessResponse!`.

  La tarea 21 rellena el cuerpo de `FinanceAnalyticsReconcileService`.

- [ ] **Step 1: Dejar el reconciliador de Metas solo con lo suyo**

En `src/goals/analytics/analytics-reconcile.service.ts`:

1. Renombra la clase a `GoalsAnalyticsReconcileService`.
2. Borra el método privado `rebuildFinance` completo.
3. Sustituye `rebuild` por:

```ts
  async rebuild(yearMonth: string): Promise<void> {
    await this.rebuildGoals(yearMonth);
  }
```

4. Sustituye el cron por uno que use el helper de mes:

```ts
  @Cron("0 5 1 * *", { timeZone: "UTC" })
  async monthly(): Promise<void> {
    const ym = previousMonthKey(currentMonthKey("UTC"));
    this.logger.log(`reconciliando analiticas de Metas para ${ym}`);
    try {
      await this.rebuild(ym);
    } catch (err) {
      // Un cron que relanza tumba el proceso: se loguea y se traga.
      this.logger.error(`fallo la reconciliacion de ${ym}`, err as Error);
    }
  }
```

con el import:

```ts
import { currentMonthKey, previousMonthKey } from "@/common/utils/month-window.util";
```

5. En la sub-query `gp` de `rebuildGoals`, cambia el criterio de mes de `updatedAt` a `completedAt`:

```sql
      gp AS (
        SELECT "userId", COUNT(*) AS completed
        FROM goals
        WHERE "completedAt" IS NOT NULL
          AND to_char("completedAt" AT TIME ZONE 'UTC', 'YYYY-MM') = $1
          AND "deletedAt" IS NULL
        GROUP BY "userId"
      ),
```

6. Propaga el nombre nuevo de la clase:

```bash
grep -rl 'AnalyticsReconcileService' src --include=*.ts | xargs sed -i 's|AnalyticsReconcileService|GoalsAnalyticsReconcileService|g'
```

- [ ] **Step 2: Crear el reconciliador de Finanzas**

```ts
// src/finance/analytics/analytics-reconcile.service.ts
import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { DataSource } from "typeorm";

import { currentMonthKey, previousMonthKey } from "@/common/utils/month-window.util";

@Injectable()
export class FinanceAnalyticsReconcileService {
  private readonly logger = new Logger(FinanceAnalyticsReconcileService.name);

  constructor(private readonly dataSource: DataSource) {}

  /** Diez minutos despues del de Metas, para no competir por la base. */
  @Cron("0 10 1 * *", { timeZone: "UTC" })
  async monthly(): Promise<void> {
    const ym = previousMonthKey(currentMonthKey("UTC"));
    this.logger.log(`reconciliando analiticas de Finanzas para ${ym}`);
    try {
      await this.rebuild(ym);
    } catch (err) {
      this.logger.error(`fallo la reconciliacion de ${ym}`, err as Error);
    }
  }

  async rebuild(yearMonth: string): Promise<void> {
    // El cuerpo lo escribe la tarea 21. Por ahora se mueve aqui, tal cual, el
    // SQL que estaba en el reconciliador de Metas.
    await this.rebuildFinance(yearMonth);
  }

  private async rebuildFinance(yearMonth: string): Promise<void> {
    // Pega aqui, sin cambios, el cuerpo del metodo rebuildFinance que borraste
    // de src/goals/analytics/analytics-reconcile.service.ts. La tarea 21 lo
    // reescribe para que calcule planned y las categorias.
  }
}
```

**Importante:** antes de borrar el método en el paso 1, cópialo. Si ya lo borraste, recupéralo con:

```bash
git show HEAD:src/goals/analytics/analytics-reconcile.service.ts | sed -n '/private async rebuildFinance/,/^  }$/p'
```

- [ ] **Step 3: Registrar el servicio nuevo en el módulo de Finanzas**

En `src/finance/analytics/analytics-finance.module.ts`, añade `FinanceAnalyticsReconcileService` a `providers` y a `exports`, con su import.

- [ ] **Step 4: Exponer `rebuildFinanceAnalytics`**

En `src/finance/analytics/analytics-finance.resolver.ts`, inyecta el reconciliador y añade la mutation:

```ts
  @Mutation(() => SuccessResponse, { name: "rebuildFinanceAnalytics" })
  async rebuild(@Args("yearMonth") yearMonth: string): Promise<SuccessResponse> {
    // Mismo gate que su gemela de Metas: herramienta de mantenimiento, no
    // operacion de usuario (security-use-guards).
    if (process.env.NODE_ENV === "production") {
      throw new ForbiddenException();
    }
    await this.reconcile.rebuild(yearMonth);
    return ok(undefined, `analiticas de Finanzas reconstruidas para ${yearMonth}`);
  }
```

Añade `ForbiddenException` al import de `@nestjs/common`.

con los imports de `SuccessResponse`, `ok` y `FinanceAnalyticsReconcileService`.

- [ ] **Step 5: Ajustar `rebuildGoalsAnalytics` para que solo reconstruya Metas**

En `src/goals/analytics/analytics-goals.resolver.ts`, comprueba que la mutation llama a `GoalsAnalyticsReconcileService.rebuild()`, que ya solo toca Metas. Actualiza el mensaje si hace falta. (En la tarea 13 quedó anotado que reconstruía los dos dominios; esto lo cierra.)

- [ ] **Step 6: Añadir al guardia un test de tablas cruzadas**

En `src/module-boundaries.spec.ts`, añade dentro del `describe`:

```ts
  it("ningun archivo de Metas escribe en tablas de Finanzas", () => {
    const financeTables = [
      "fixed_expenses",
      "incomes",
      "month_expense_status",
      "month_income_status",
      "history_finance",
      "analytics_finance",
    ];
    const offenders = collectTsFiles(join(SRC, "goals")).flatMap((file) => {
      const source = readFileSync(file, "utf8");
      return financeTables
        .filter((table) => source.includes(table))
        .map((table) => `${file} -> ${table}`);
    });
    expect(offenders).toEqual([]);
  });

  it("ningun archivo de Finanzas escribe en tablas de Metas", () => {
    const goalsTables = ["goals", "transactions", "history_goals", "analytics_goals"];
    const offenders = collectTsFiles(join(SRC, "finance")).flatMap((file) => {
      const source = readFileSync(file, "utf8");
      return goalsTables
        .filter((table) => new RegExp(`\\b${table}\\b`).test(source))
        .map((table) => `${file} -> ${table}`);
    });
    expect(offenders).toEqual([]);
  });
```

- [ ] **Step 7: Correr los tests y verificar que pasan**

```bash
yarn test src/module-boundaries.spec.ts
```

Esperado: PASS, 5 tests. Si el test de tablas de Finanzas falla señalando el reconciliador de Metas, es que el `rebuildFinance` no se movió del todo: quítale lo que quede.

- [ ] **Step 8: Verificar `goalsCompleted` con datos reales**

```bash
yarn start:dev
```

1. Crea una meta de 100 y abónale 100 (queda completada, con `completedAt` de hoy).
2. Edita su nombre (`updateGoal`), que antes movía el mes de "completada".
3. Reconstruye las analíticas del mes actual y consúltalas:

```graphql
mutation { rebuildGoalsAnalytics(yearMonth: "2026-09") { status message } }
```

```graphql
query { goalsAnalytics(yearMonth: "2026-09") { goalsCompleted goalsCreated activeGoals } }
```

Esperado: `goalsCompleted: 1`. La edición posterior ya no la reubica.

- [ ] **Step 9: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 21: `planned` y categorías calculados desde la vigencia

El defecto que arreglamos: hoy `totalExpensesPlanned` se suma **una sola vez**, en el mes en que se creó el gasto, y el recálculo mensual lo deja en cero. Como los gastos son recurrentes, el número no significa nada. Y `expensesByCategory` / `incomesByCategory` nunca se rellenan en el recálculo.

**Definición que fijamos aquí, porque el spec deja margen:** `planned` es la suma de lo **no omitido** del mes, que es exactamente el `total` que el app muestra en el resumen. Lo omitido va aparte, en `skipped`. Un gasto omitido no cuenta como planificado.

**Files:**
- Modify: `src/finance/expense-month/expense-month.repository.ts`, `src/finance/income-month/income-month.repository.ts`, `src/finance/analytics/analytics-finance.service.ts`, `src/finance/analytics/analytics-finance.listener.ts`, `src/finance/analytics/analytics-reconcile.service.ts`, `src/finance/analytics/analytics-finance.module.ts`
- Test: `src/finance/analytics/analytics-finance.service.spec.ts` (nuevo)

**Interfaces:**
- Consumes: `ExpenseMonthRepository` de la tarea 17, `IncomeMonthRepository` de la tarea 18, `FinanceAnalyticsReconcileService` de la tarea 20.
- Produces:
  - `ExpenseMonthRepository.findMonthTotals(userId, monthKey): Promise<MonthCategoryTotalRow[]>` con filas `{ category: string; status: string; total: string }`.
  - `IncomeMonthRepository.findMonthTotals(userId, monthKey)` con la misma forma.
  - `AnalyticsFinanceService.forMonth(user, yearMonth): Promise<AnalyticsFinance>` que devuelve la fila almacenada con `planned` y las categorías **recalculados en vivo**.
  - El listener deja de tocar `planned` y las categorías.

- [ ] **Step 1: Añadir la query de agregados a los dos repositorios**

Al final de `src/finance/expense-month/expense-month.repository.ts`, añade la interfaz y el método:

```ts
export interface MonthCategoryTotalRow {
  category: string;
  status: string;
  total: string;
}
```

y dentro de la clase `ExpenseMonthRepository`:

```ts
  /**
   * Totales del mes agrupados por categoria y estado, con la misma regla de
   * vigencia que findPlan. Es la fuente de planned, paid, skipped y del
   * desglose por categoria.
   */
  findMonthTotals(userId: number, monthKey: string): Promise<MonthCategoryTotalRow[]> {
    return this.dataSource.query(
      `
      SELECT
        e.category                          AS "category",
        COALESCE(s.status, 'pending')       AS "status",
        SUM(COALESCE(s.amount, e.amount))   AS "total"
      FROM fixed_expenses e
      LEFT JOIN month_expense_status s
             ON s."expenseId" = e.id
            AND s."monthKey" = $2
      WHERE e."userId" = $1
        AND e."deletedAt" IS NULL
        AND e."activeFrom" <= $4::date
        AND (e."activeTo" IS NULL OR e."activeTo" >= $3::date)
      GROUP BY e.category, COALESCE(s.status, 'pending')
      `,
      [userId, monthKey, monthStart(monthKey), monthEnd(monthKey)],
    );
  }
```

En `src/finance/income-month/income-month.repository.ts`, el espejo:

```ts
export interface MonthCategoryTotalRow {
  category: string;
  status: string;
  total: string;
}
```

```ts
  /**
   * Totales del mes agrupados por categoria y estado, con la misma regla de
   * vigencia que findPlan.
   */
  findMonthTotals(userId: number, monthKey: string): Promise<MonthCategoryTotalRow[]> {
    return this.dataSource.query(
      `
      SELECT
        i.category                          AS "category",
        COALESCE(s.status, 'pending')       AS "status",
        SUM(COALESCE(s.amount, i.amount))   AS "total"
      FROM incomes i
      LEFT JOIN month_income_status s
             ON s."incomeId" = i.id
            AND s."monthKey" = $2
      WHERE i."userId" = $1
        AND i."deletedAt" IS NULL
        AND i."activeFrom" <= $4::date
        AND (i."activeTo" IS NULL OR i."activeTo" >= $3::date)
      GROUP BY i.category, COALESCE(s.status, 'pending')
      `,
      [userId, monthKey, monthStart(monthKey), monthEnd(monthKey)],
    );
  }
```

- [ ] **Step 2: Escribir el test que falla**

```ts
// src/finance/analytics/analytics-finance.service.spec.ts
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { DataSource } from "typeorm";

import { User } from "@/core/users/entities/user.entity";
import { ExpenseMonthRepository } from "@/finance/expense-month/expense-month.repository";
import { IncomeMonthRepository } from "@/finance/income-month/income-month.repository";

import { AnalyticsFinance } from "./entities/analytics-finance.entity";
import { AnalyticsFinanceService } from "./analytics-finance.service";

const user = { id: 7, timezone: "UTC" } as User;

describe("AnalyticsFinanceService.forMonth", () => {
  let service: AnalyticsFinanceService;
  let repo: { findOne: jest.Mock };
  let expenseTotals: jest.Mock;
  let incomeTotals: jest.Mock;

  beforeEach(async () => {
    repo = { findOne: jest.fn().mockResolvedValue(null) };
    expenseTotals = jest.fn().mockResolvedValue([]);
    incomeTotals = jest.fn().mockResolvedValue([]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        AnalyticsFinanceService,
        { provide: getRepositoryToken(AnalyticsFinance), useValue: repo },
        { provide: DataSource, useValue: { query: jest.fn() } },
        { provide: ExpenseMonthRepository, useValue: { findMonthTotals: expenseTotals } },
        { provide: IncomeMonthRepository, useValue: { findMonthTotals: incomeTotals } },
      ],
    }).compile();

    service = moduleRef.get(AnalyticsFinanceService);
  });

  it("suma en planned todo lo no omitido", async () => {
    expenseTotals.mockResolvedValue([
      { category: "housing", status: "paid", total: "500.00" },
      { category: "food", status: "pending", total: "200.00" },
      { category: "entertainment", status: "skipped", total: "40.00" },
    ]);

    const result = await service.forMonth(user, "2026-03");

    expect(result.totalExpensesPlanned).toBe("700.00");
    expect(result.totalExpensesSkipped).toBe("40.00");
    expect(result.totalExpensesPaid).toBe("500.00");
  });

  it("deja fuera del desglose por categoria lo omitido", async () => {
    expenseTotals.mockResolvedValue([
      { category: "housing", status: "paid", total: "500.00" },
      { category: "entertainment", status: "skipped", total: "40.00" },
    ]);

    const result = await service.forMonth(user, "2026-03");

    expect(result.expensesByCategory).toEqual({ housing: 500 });
  });

  it("suma los ingresos recibidos y calcula el flujo neto", async () => {
    expenseTotals.mockResolvedValue([
      { category: "housing", status: "paid", total: "500.00" },
    ]);
    incomeTotals.mockResolvedValue([
      { category: "salary", status: "received", total: "1200.00" },
      { category: "freelance", status: "pending", total: "300.00" },
    ]);

    const result = await service.forMonth(user, "2026-03");

    expect(result.totalIncomesPlanned).toBe("1500.00");
    expect(result.totalIncomesReceived).toBe("1200.00");
    expect(result.netCashFlow).toBe("700.00");
    expect(result.incomesByCategory).toEqual({ salary: 1200, freelance: 300 });
  });

  it("devuelve ceros cuando el mes no tiene nada", async () => {
    const result = await service.forMonth(user, "2026-03");

    expect(result.totalExpensesPlanned).toBe("0.00");
    expect(result.netCashFlow).toBe("0.00");
    expect(result.expensesByCategory).toEqual({});
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

```bash
yarn test src/finance/analytics/analytics-finance.service.spec.ts
```

Esperado: FAIL, `service.forMonth is not a function`.

- [ ] **Step 4: Implementar `forMonth` en el servicio**

En `src/finance/analytics/analytics-finance.service.ts`, inyecta los dos repositorios de plan en el constructor:

```ts
    private readonly expenseMonth: ExpenseMonthRepository,
    private readonly incomeMonth: IncomeMonthRepository,
```

con sus imports, y añade:

```ts
  /**
   * Analiticas del mes. Los totales que dependen de un evento puntual (paid,
   * skipped, received) se leen de la fila almacenada; planned y el desglose por
   * categoria se recalculan en vivo, porque dependen de una ventana de fechas y
   * no de un evento: un gasto recurrente "aparece" en meses futuros sin que
   * nadie emita nada.
   */
  async forMonth(user: User, yearMonth: string): Promise<AnalyticsFinance> {
    if (!isMonthKey(yearMonth)) {
      throw new BadRequestException("yearMonth debe tener formato YYYY-MM");
    }

    const [stored, expenseRows, incomeRows] = await Promise.all([
      this.repo.findOne({ where: { userId: user.id, yearMonth } }),
      this.expenseMonth.findMonthTotals(user.id, yearMonth),
      this.incomeMonth.findMonthTotals(user.id, yearMonth),
    ]);

    const expenses = foldTotals(expenseRows, "skipped");
    const incomes = foldTotals(incomeRows, "skipped");

    const expensesPaid = sumWhere(expenseRows, "paid");
    const incomesReceived = sumWhere(incomeRows, "received");

    return {
      ...(stored ?? emptyRow(user.id, yearMonth)),
      totalExpensesPlanned: money(expenses.planned),
      totalExpensesPaid: money(expensesPaid),
      totalExpensesSkipped: money(expenses.excluded),
      totalIncomesPlanned: money(incomes.planned),
      totalIncomesReceived: money(incomesReceived),
      netCashFlow: money(incomesReceived - expensesPaid),
      expensesByCategory: expenses.byCategory,
      incomesByCategory: incomes.byCategory,
    } as AnalyticsFinance;
  }
```

y al final del archivo, fuera de la clase, los helpers puros:

```ts
const money = (value: number): string => value.toFixed(2);

const sumWhere = (rows: MonthCategoryTotalRow[], status: string): number =>
  rows.filter((row) => row.status === status).reduce((acc, row) => acc + Number(row.total), 0);

/**
 * Suma los totales dejando fuera un estado (el omitido) y devuelve tambien el
 * desglose por categoria de lo que si cuenta.
 */
const foldTotals = (
  rows: MonthCategoryTotalRow[],
  excludedStatus: string,
): { planned: number; excluded: number; byCategory: Record<string, number> } => {
  let planned = 0;
  let excluded = 0;
  const byCategory: Record<string, number> = {};

  for (const row of rows) {
    const total = Number(row.total);
    if (row.status === excludedStatus) {
      excluded += total;
      continue;
    }
    planned += total;
    byCategory[row.category] = (byCategory[row.category] ?? 0) + total;
  }

  return { planned, excluded, byCategory };
};

const emptyRow = (userId: number, yearMonth: string): Partial<AnalyticsFinance> => ({
  userId,
  yearMonth,
  updatedAt: new Date(),
});
```

Añade los imports que falten: `BadRequestException`, `isMonthKey`, `MonthCategoryTotalRow` (del repositorio de gastos), `User`.

- [ ] **Step 4b: Importar los módulos que proveen los repositorios del plan**

Sin esto Nest no arranca: `ExpenseMonthRepository` e `IncomeMonthRepository` los exportan sus propios módulos, y `AnalyticsFinanceModule` no los importa.

En `src/finance/analytics/analytics-finance.module.ts`, añade a `imports`:

```ts
  imports: [
    TypeOrmModule.forFeature([AnalyticsFinance]),
    MonthExpenseStatusModule,
    MonthIncomeStatusModule,
  ],
```

con sus imports:

```ts
import { MonthExpenseStatusModule } from "@/finance/expense-month/month-expense-status.module";
import { MonthIncomeStatusModule } from "@/finance/income-month/month-income-status.module";
```

Ambos están dentro de `src/finance/`, así que no se rompe ningún límite de dominio.

- [ ] **Step 5: Hacer que el resolver use `forMonth`**

El resolver actual tiene `one()` llamando a `svc.findOne(user.id, ym)` y `range()` llamando a `svc.range(user.id, from, to)`, con un helper privado `currentYm()`. Los tres desaparecen: `forMonth` y `forRange` reciben el `User` completo porque necesitan su `timezone`. **Borra `findOne`, `range` y `currentYm`** al sustituirlos — dejarlos sería código muerto con la firma vieja.

En `src/finance/analytics/analytics-finance.resolver.ts`, la query `financeAnalytics` debe llamar a `forMonth`, con el mes actual del usuario por defecto:

```ts
  @Query(() => AnalyticsFinance, { name: "financeAnalytics", nullable: true })
  forMonth(
    @CurrentUser() user: User,
    @Args("yearMonth", { nullable: true }) yearMonth?: string,
  ): Promise<AnalyticsFinance> {
    return this.svc.forMonth(user, yearMonth ?? currentMonthKey(user.timezone));
  }
```

con el import de `currentMonthKey`. Haz lo mismo con `financeAnalyticsRange`, que debe mapear el rango de meses sobre `forMonth`:

```ts
  @Query(() => [AnalyticsFinance], { name: "financeAnalyticsRange" })
  async range(
    @CurrentUser() user: User,
    @Args("from") from: string,
    @Args("to") to: string,
  ): Promise<AnalyticsFinance[]> {
    return this.svc.forRange(user, from, to);
  }
```

y añade `forRange` al servicio:

```ts
  /** Analiticas de cada mes del rango, ambos extremos incluidos. */
  async forRange(user: User, from: string, to: string): Promise<AnalyticsFinance[]> {
    if (!isMonthKey(from) || !isMonthKey(to)) {
      throw new BadRequestException("from y to deben tener formato YYYY-MM");
    }
    if (from > to) {
      throw new BadRequestException("from no puede ser posterior a to");
    }

    const months: string[] = [];
    let cursor = from;
    while (cursor <= to) {
      months.push(cursor);
      cursor = nextMonthKey(cursor);
    }

    return Promise.all(months.map((month) => this.forMonth(user, month)));
  }
```

Esto necesita un `nextMonthKey` que la tarea 2 no creó. Añádelo a `src/common/utils/month-window.util.ts`:

```ts
/** Mes siguiente a la clave dada. */
export const nextMonthKey = (monthKey: string): string => {
  const [year, month] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(year, month, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
```

Y aprovecha que tocas el archivo para **documentar la precondición** que la revisión de la tarea 2 sacó a la luz: `monthStart`, `monthEnd` y `previousMonthKey` no validan su entrada, así que `monthEnd("2026-13")` devuelve `"2026-13-31"` sin quejarse. Es deliberado — validar por fila en camino caliente es gasto, y todos los llamadores ya validan en la frontera — pero tiene que estar escrito. Añade como primera línea del archivo, antes de `MONTH_KEY_PATTERN`:

```ts
/**
 * Aritmetica de la ventana de un mes.
 *
 * PRECONDICION: `monthStart`, `monthEnd` y `previousMonthKey` NO validan su
 * entrada. Asumen un monthKey `YYYY-MM` real. Con uno invalido devuelven basura
 * sin lanzar: `monthEnd("2026-13")` da `"2026-13-31"`, que solo revienta mas
 * tarde, cuando Postgres lo casta a date.
 *
 * Validar es responsabilidad del llamador, en la frontera: todo resolver o
 * servicio que reciba un monthKey del cliente lanza `BadRequestException` si
 * `isMonthKey` falla, antes de pasarlo a estos helpers. Se hace asi, y no dentro
 * de cada funcion, porque los repositorios del plan mensual las invocan por fila.
 */
```

y su test en `src/common/utils/month-window.util.spec.ts`:

```ts
  describe("nextMonthKey", () => {
    it("suma un mes", () => {
      expect(nextMonthKey("2026-03")).toBe("2026-04");
    });

    it("salta de anio en diciembre", () => {
      expect(nextMonthKey("2026-12")).toBe("2027-01");
    });
  });
```

(añade `nextMonthKey` al import del spec).

- [ ] **Step 6: Quitar del listener los incrementos de `planned` y de categorías**

En `src/finance/analytics/analytics-finance.listener.ts`:

- En `onExpenseCreated`: borra las dos llamadas (`upsertDelta` con `totalExpensesPlanned` y `addCategoryDelta`). El manejador se queda sin cuerpo útil: **borra el manejador completo**, incluido su `@OnEvent`.
- En `onExpenseDeleted`: igual, borra el manejador completo.
- En `onIncomeCreated` y `onIncomeDeleted`: igual, bórralos.
- Deja intactos `onExpenseStatus` y `onIncomeStatus`: esos sí dependen de un evento puntual y su acumulado sigue siendo válido.

Si al terminar el listener se queda solo con esos dos manejadores, perfecto. Limpia los imports que queden huérfanos (`ExpenseCategory`, `IncomeCategory`, las interfaces de payload de creación).

- [ ] **Step 7: Reescribir el recálculo mensual de Finanzas**

En `src/finance/analytics/analytics-reconcile.service.ts`, sustituye el `rebuildFinance` que copiaste en la tarea 20 por una versión que persista lo que `forMonth` calcula. Inyecta el servicio y delega:

```ts
  constructor(
    private readonly dataSource: DataSource,
    private readonly svc: AnalyticsFinanceService,
  ) {}

  async rebuild(yearMonth: string): Promise<void> {
    // Un snapshot por usuario que tuvo actividad en el mes. forMonth ya sabe
    // calcular todo; aqui solo se persiste para que la lectura del historico no
    // tenga que recalcular meses viejos.
    const users: { id: number; timezone: string }[] = await this.dataSource.query(
      `SELECT id, timezone FROM users WHERE "deletedAt" IS NULL`,
    );

    for (const user of users) {
      const row = await this.svc.forMonth(user as never, yearMonth);
      await this.dataSource.query(
        `
        INSERT INTO analytics_finance (uuid, "userId", "yearMonth",
          "totalExpensesPlanned", "totalExpensesPaid", "totalExpensesSkipped",
          "totalIncomesPlanned", "totalIncomesReceived", "netCashFlow",
          "expensesByCategory", "incomesByCategory", "updatedAt")
        VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, NOW())
        ON CONFLICT ("userId", "yearMonth") DO UPDATE SET
          "totalExpensesPlanned" = EXCLUDED."totalExpensesPlanned",
          "totalExpensesPaid"    = EXCLUDED."totalExpensesPaid",
          "totalExpensesSkipped" = EXCLUDED."totalExpensesSkipped",
          "totalIncomesPlanned"  = EXCLUDED."totalIncomesPlanned",
          "totalIncomesReceived" = EXCLUDED."totalIncomesReceived",
          "netCashFlow"          = EXCLUDED."netCashFlow",
          "expensesByCategory"   = EXCLUDED."expensesByCategory",
          "incomesByCategory"    = EXCLUDED."incomesByCategory",
          "updatedAt"            = NOW();
        `,
        [
          user.id,
          yearMonth,
          row.totalExpensesPlanned,
          row.totalExpensesPaid,
          row.totalExpensesSkipped,
          row.totalIncomesPlanned,
          row.totalIncomesReceived,
          row.netCashFlow,
          JSON.stringify(row.expensesByCategory),
          JSON.stringify(row.incomesByCategory),
        ],
      );
    }
  }
```

Borra el `private async rebuildFinance` que quedó vacío.

- [ ] **Step 8: Correr los tests y verificar que pasan**

```bash
yarn test
```

Esperado: todo verde, incluidos los 4 tests nuevos de `AnalyticsFinanceService` y los 2 de `nextMonthKey`.

- [ ] **Step 9: Verificar la coherencia con lo que ve el app**

```bash
yarn start:dev
```

1. Crea dos gastos vigentes desde `2026-03`: Renta 500 (housing) y Netflix 40 (entertainment).
2. Marca Renta pagada en marzo y Netflix omitido en marzo.
3. Crea un ingreso Sueldo 1200 (salary) vigente desde `2026-03` y márcalo recibido.
4. Consulta las analíticas y el plan del mismo mes:

```graphql
query {
  financeAnalytics(yearMonth: "2026-03") {
    totalExpensesPlanned totalExpensesPaid totalExpensesSkipped
    totalIncomesPlanned totalIncomesReceived netCashFlow
    expensesByCategory incomesByCategory
  }
  expenseMonthPlan(monthKey: "2026-03") { items { name amount status } }
}
```

Esperado exacto: `totalExpensesPlanned: 500` (Netflix está omitido, no cuenta), `totalExpensesPaid: 500`, `totalExpensesSkipped: 40`, `totalIncomesPlanned: 1200`, `totalIncomesReceived: 1200`, `netCashFlow: 700`, `expensesByCategory: { "housing": 500 }`, `incomesByCategory: { "salary": 1200 }`.

5. Pide abril, donde nadie ha marcado nada:

```graphql
query { financeAnalytics(yearMonth: "2026-04") { totalExpensesPlanned totalExpensesPaid } }
```

Esperado: `totalExpensesPlanned: 540` (los dos gastos recurren y ninguno está omitido en abril) y `totalExpensesPaid: 0`. **Ese es el número que antes salía en cero** y es el criterio de aceptación §14.10 del spec.

- [ ] **Step 10: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

## Fase 6 — Notificaciones push

### Task 22: `timezone` en registro y perfil

**Files:**
- Modify: `src/core/auth/dto/register.input.ts`, `src/core/auth/services/auth.service.ts`, `src/core/users/dto/update-user.input.ts`, `src/core/users/users.service.ts`
- Test: `src/core/auth/services/auth.service.spec.ts` (añadir un caso)

**Interfaces:**
- Consumes: `User.timezone` de la tarea 8.
- Produces: `RegisterInput.timezone?: string` y `UpdateUserInput.timezone?: string`, ambos validados como nombre de zona IANA reconocido por el runtime. `AuthService.register()` persiste la zona; `UsersService.update()` la actualiza. Las tareas 14, 15, 21, 26 leen `user.timezone`.

- [ ] **Step 1: Escribir el test que falla**

Añade a `src/core/auth/services/auth.service.spec.ts`, dentro del `describe` de `register`:

```ts
  it("guarda la zona horaria recibida en el registro", async () => {
    await service.register({
      email: "zona@test.com",
      password: "password123",
      firstName: "Zona",
      lastName: "",
      currency: Currency.USD,
      timezone: "America/Guatemala",
    });

    expect(usersRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ timezone: "America/Guatemala" }),
    );
  });

  it("usa UTC cuando el registro no trae zona horaria", async () => {
    await service.register({
      email: "sinzona@test.com",
      password: "password123",
      firstName: "Sin",
      lastName: "",
      currency: Currency.USD,
    });

    expect(usersRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ timezone: "UTC" }),
    );
  });
```

Mira primero cómo está montado ese spec para usar los nombres reales de los mocks:

```bash
sed -n '1,80p' src/core/auth/services/auth.service.spec.ts
```

Adapta `usersRepo` al nombre que ya use el archivo; si el registro se hace dentro de `dataSource.transaction`, la aserción va contra el repositorio que devuelve el manager mockeado.

- [ ] **Step 2: Correr el test y verificar que falla**

```bash
yarn test src/core/auth/services/auth.service.spec.ts
```

Esperado: FAIL de tipos (`timezone` no existe en `RegisterInput`).

- [ ] **Step 3: Crear el validador de zona horaria**

Es la única validación que no cubre `class-validator` de serie y se usa en dos inputs, así que va a `common`:

```ts
// src/common/validators/is-time-zone.validator.ts
import { ValidationOptions, registerDecorator } from "class-validator";

/** true si el runtime reconoce la zona (nombre IANA valido). */
export const isValidTimeZone = (value: unknown): boolean => {
  if (typeof value !== "string" || value.length === 0) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

export const IsTimeZone = (options?: ValidationOptions) => (
  target: object,
  propertyName: string,
): void => {
  registerDecorator({
    name: "isTimeZone",
    target: target.constructor,
    propertyName,
    options: {
      message: "debe ser un nombre de zona horaria IANA valido, por ejemplo America/Guatemala",
      ...options,
    },
    validator: { validate: (value: unknown) => isValidTimeZone(value) },
  });
};
```

- [ ] **Step 4: Añadir el campo a los dos inputs**

En `src/core/auth/dto/register.input.ts`:

```ts
  /** Zona IANA del dispositivo, p. ej. America/Guatemala. Por defecto UTC. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;
```

En `src/core/users/dto/update-user.input.ts`, el mismo bloque. Añade en ambos:

```ts
import { IsTimeZone } from "@/common/validators/is-time-zone.validator";
```

- [ ] **Step 5: Persistirlo**

En `src/core/auth/services/auth.service.ts`, dentro del `create` del usuario, añade:

```ts
        timezone: input.timezone ?? "UTC",
```

En `src/core/users/users.service.ts`, en el `update`, añade a la lista de campos que se mezclan:

```ts
      timezone: input.timezone ?? before.timezone,
```

- [ ] **Step 6: Correr los tests y verificar que pasan**

```bash
yarn test src/core
```

Esperado: PASS, incluidos los dos nuevos.

- [ ] **Step 7: Verificar en el Playground**

```graphql
mutation { register(input: { email: "tz@test.com", password: "password123", firstName: "TZ", timezone: "America/Guatemala" }) { user { email timezone } } }
```

Esperado: `timezone: "America/Guatemala"`. Prueba también que `timezone: "Marte/Olympus"` devuelve error de validación.

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 23: Servicio de envío a Expo Push

**Files:**
- Create: `src/push-notifications/push-notifications.service.ts`, `src/push-notifications/push-notifications.module.ts`
- Modify: `.env.example`, `.env`, `src/config/env.validation.ts`, `src/app.module.ts`
- Test: `src/push-notifications/push-notifications.service.spec.ts`

**Interfaces:**
- Consumes: `PushToken` de la tarea 8.
- Produces:
  - `PushNotificationsService.send(userId: number, payload: { title: string; body: string; data?: Record<string, unknown> }): Promise<void>` — no lanza nunca; loguea y sigue.
  - `PushNotificationsService.register(userId: number, input: { token: string; platform: string; deviceName?: string | null }): Promise<PushToken>`
  - `PushNotificationsService.unregister(userId: number, token: string): Promise<boolean>` — `true` si borró algo.
  - `PushNotificationsModule`, que exporta el servicio y registra `PushToken` en TypeORM.

  Lo consumen las tareas 24, 25 y 26.

- [ ] **Step 1: Añadir la variable de entorno**

En `.env.example` y en `.env`, añade al final:

```
EXPO_PUSH_URL=https://exp.host/--/api/v2/push/send
```

En `src/config/env.validation.ts`, añade al esquema de joi:

```ts
  EXPO_PUSH_URL: Joi.string().uri().default("https://exp.host/--/api/v2/push/send"),
```

(Comprueba primero cómo se llama el objeto del esquema en ese archivo y añade la línea dentro.)

- [ ] **Step 2: Escribir el test que falla**

```ts
// src/push-notifications/push-notifications.service.spec.ts
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";

import { PushToken } from "./entities/push-token.entity";
import { PushNotificationsService } from "./push-notifications.service";

describe("PushNotificationsService", () => {
  let service: PushNotificationsService;
  let repo: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
  };
  let fetchMock: jest.Mock;

  beforeEach(async () => {
    repo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const moduleRef = await Test.createTestingModule({
      providers: [
        PushNotificationsService,
        { provide: getRepositoryToken(PushToken), useValue: repo },
        {
          provide: ConfigService,
          useValue: { get: () => "https://exp.host/--/api/v2/push/send" },
        },
      ],
    }).compile();

    service = moduleRef.get(PushNotificationsService);
  });

  it("no llama a Expo si el usuario no tiene tokens", async () => {
    await service.send(7, { title: "Hola", body: "Mundo" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("envia un mensaje por token registrado", async () => {
    repo.find.mockResolvedValue([
      { id: 1, token: "ExponentPushToken[aaa]" },
      { id: 2, token: "ExponentPushToken[bbb]" },
    ]);

    await service.send(7, { title: "Hola", body: "Mundo", data: { type: "test" } });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body);
    expect(body).toHaveLength(2);
    expect(body[0]).toMatchObject({
      to: "ExponentPushToken[aaa]",
      title: "Hola",
      body: "Mundo",
      data: { type: "test" },
    });
  });

  it("borra los tokens que Expo reporta como no registrados", async () => {
    repo.find.mockResolvedValue([
      { id: 1, token: "ExponentPushToken[aaa]" },
      { id: 2, token: "ExponentPushToken[bbb]" },
    ]);
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          data: [
            { status: "ok" },
            { status: "error", details: { error: "DeviceNotRegistered" } },
          ],
        }),
    });

    await service.send(7, { title: "Hola", body: "Mundo" });

    expect(repo.delete).toHaveBeenCalledWith({ token: "ExponentPushToken[bbb]" });
  });

  it("no lanza si Expo responde con error de red", async () => {
    repo.find.mockResolvedValue([{ id: 1, token: "ExponentPushToken[aaa]" }]);
    fetchMock.mockRejectedValue(new Error("ECONNREFUSED"));

    await expect(service.send(7, { title: "Hola", body: "Mundo" })).resolves.toBeUndefined();
  });

  it("refresca lastSeenAt si el token ya estaba registrado", async () => {
    repo.findOne.mockResolvedValue({
      id: 1,
      uuid: "push-1",
      userId: 7,
      token: "ExponentPushToken[aaa]",
      platform: "android",
    });

    await service.register(7, { token: "ExponentPushToken[aaa]", platform: "android" });

    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, userId: 7 }),
    );
  });

  it("reasigna el token si cambio de dueno", async () => {
    repo.findOne.mockResolvedValue({
      id: 1,
      uuid: "push-1",
      userId: 99,
      token: "ExponentPushToken[aaa]",
      platform: "android",
    });

    await service.register(7, { token: "ExponentPushToken[aaa]", platform: "android" });

    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ userId: 7 }));
  });
});
```

- [ ] **Step 2b: Correr el test y verificar que falla**

```bash
yarn test src/push-notifications/push-notifications.service.spec.ts
```

Esperado: FAIL, `Cannot find module './push-notifications.service'`.

- [ ] **Step 3: Escribir el servicio**

```ts
// src/push-notifications/push-notifications.service.ts
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { PushToken } from "./entities/push-token.entity";

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

interface ExpoTicket {
  status: string;
  details?: { error?: string };
}

@Injectable()
export class PushNotificationsService {
  private readonly logger = new Logger(PushNotificationsService.name);

  constructor(
    @InjectRepository(PushToken) private readonly repo: Repository<PushToken>,
    private readonly config: ConfigService,
  ) {}

  /**
   * Envia el mensaje a todos los dispositivos del usuario. No lanza nunca: un
   * push que falla no debe tumbar la operacion de dominio que lo disparo.
   */
  async send(userId: number, payload: PushPayload): Promise<void> {
    try {
      const tokens = await this.repo.find({ where: { userId } });
      if (tokens.length === 0) return;

      const messages = tokens.map((row) => ({
        to: row.token,
        sound: "default",
        title: payload.title,
        body: payload.body,
        data: payload.data ?? {},
      }));

      const response = await fetch(this.config.get<string>("EXPO_PUSH_URL") as string, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(messages),
      });

      if (!response.ok) {
        this.logger.warn(`Expo respondio ${response.status} para el usuario ${userId}`);
        return;
      }

      const result = (await response.json()) as { data?: ExpoTicket[] };
      await this.dropDeadTokens(tokens, result.data ?? []);
    } catch (err) {
      this.logger.error(`fallo el envio de push al usuario ${userId}`, err as Error);
    }
  }

  /**
   * Los tickets vienen en el mismo orden que los mensajes enviados, asi que el
   * indice identifica el token.
   */
  private async dropDeadTokens(tokens: PushToken[], tickets: ExpoTicket[]): Promise<void> {
    const dead = tokens.filter(
      (_, index) => tickets[index]?.details?.error === "DeviceNotRegistered",
    );
    for (const row of dead) {
      this.logger.log(`borrando token no registrado ${row.token}`);
      await this.repo.delete({ token: row.token });
    }
  }

  /**
   * Registra el token. Si ya existia se refresca y se reasigna al usuario
   * actual: el mismo dispositivo puede cambiar de cuenta.
   */
  async register(
    userId: number,
    input: { token: string; platform: string; deviceName?: string | null },
  ): Promise<PushToken> {
    const existing = await this.repo.findOne({ where: { token: input.token } });

    if (existing) {
      existing.userId = userId;
      existing.platform = input.platform;
      existing.deviceName = input.deviceName ?? existing.deviceName ?? null;
      return this.repo.save(existing);
    }

    return this.repo.save(
      this.repo.create({
        uuid: uuidv4(),
        userId,
        token: input.token,
        platform: input.platform,
        deviceName: input.deviceName ?? null,
      }),
    );
  }

  async unregister(userId: number, token: string): Promise<boolean> {
    const result = await this.repo.delete({ userId, token });
    return (result.affected ?? 0) > 0;
  }
}
```

- [ ] **Step 4: Escribir el módulo**

```ts
// src/push-notifications/push-notifications.module.ts
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";

import { PushToken } from "./entities/push-token.entity";
import { PushNotificationsService } from "./push-notifications.service";

@Module({
  imports: [TypeOrmModule.forFeature([PushToken])],
  providers: [PushNotificationsService],
  exports: [PushNotificationsService],
})
export class PushNotificationsModule {}
```

- [ ] **Step 5: Registrarlo en `AppModule`**

En `src/app.module.ts`, añade el import y la entrada en el array `imports`, después de `FinanceModule`:

```ts
import { PushNotificationsModule } from "./push-notifications/push-notifications.module";
```

```ts
    PushNotificationsModule,
```

- [ ] **Step 6: Actualizar el guardia de límites**

El test de la tarea 7 exige que `AppModule` importe exactamente tres módulos de dominio. Ahora son cuatro. En `src/module-boundaries.spec.ts`, actualiza la aserción:

```ts
    expect(domainImports.sort()).toEqual(
      [
        "./core/core.module",
        "./finance/finance.module",
        "./goals/goals.module",
        "./push-notifications/push-notifications.module",
      ].sort(),
    );
```

y amplía el filtro para que lo recoja:

```ts
    const domainImports = importsOf(join(SRC, "app.module.ts")).filter(
      (spec) =>
        spec.includes("/goals/") ||
        spec.includes("/finance/") ||
        spec.includes("/core/") ||
        spec.includes("/push-notifications/"),
    );
```

- [ ] **Step 7: Correr los tests y verificar que pasan**

```bash
yarn test
```

Esperado: todo verde, incluidos los 6 tests del servicio de push.

- [ ] **Step 8: Verificar que la app arranca con el módulo nuevo**

```bash
yarn start:dev
```

Esperado: arranca sin errores. El SDL no cambia todavía: el módulo aún no tiene resolver.

- [ ] **Step 9: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 24: Registrar y dar de baja tokens

**Files:**
- Create: `src/push-notifications/dto/register-push-token.input.ts`, `src/push-notifications/push-notifications.resolver.ts`
- Modify: `src/common/enums/index.ts`, `src/push-notifications/push-notifications.module.ts`

**Interfaces:**
- Consumes: `PushNotificationsService.register()` / `.unregister()` de la tarea 23; `SuccessResponse`, `ok()`, `noop()` de la tarea 1.
- Produces: enum GraphQL `PushPlatform` (`ANDROID` | `IOS`, valores `android` / `ios`), `RegisterPushTokenInput`, y las mutations `registerPushToken(input: RegisterPushTokenInput!): SuccessResponse!` y `unregisterPushToken(token: String!): SuccessResponse!`. Lo consume el plan del app.

- [ ] **Step 1: Añadir el enum de plataforma**

Al final de `src/common/enums/index.ts`:

```ts
export enum PushPlatform {
  ANDROID = "android",
  IOS = "ios",
}
registerEnumType(PushPlatform, { name: "PushPlatform" });
```

- [ ] **Step 2: Escribir el input**

```ts
// src/push-notifications/dto/register-push-token.input.ts
import { Field, InputType } from "@nestjs/graphql";
import { IsEnum, IsOptional, IsString, Matches, MaxLength } from "class-validator";

import { PushPlatform } from "@/common/enums";

@InputType()
export class RegisterPushTokenInput {
  @Field()
  @IsString()
  @Matches(/^Expo(nent)?PushToken\[.+\]$/, {
    message: "token debe tener el formato ExponentPushToken[...]",
  })
  token!: string;

  @Field(() => PushPlatform)
  @IsEnum(PushPlatform)
  platform!: PushPlatform;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceName?: string;
}
```

- [ ] **Step 3: Escribir el resolver**

```ts
// src/push-notifications/push-notifications.resolver.ts
import { Args, Mutation, Resolver } from "@nestjs/graphql";

import { SuccessResponse, noop, ok } from "@/common/types/success-response.type";
import { CurrentUser } from "@/core/auth/decorators/user.decorators";
import { User } from "@/core/users/entities/user.entity";

import { RegisterPushTokenInput } from "./dto/register-push-token.input";
import { PushNotificationsService } from "./push-notifications.service";

@Resolver()
export class PushNotificationsResolver {
  constructor(private readonly svc: PushNotificationsService) {}

  @Mutation(() => SuccessResponse)
  async registerPushToken(
    @CurrentUser() user: User,
    @Args("input") input: RegisterPushTokenInput,
  ): Promise<SuccessResponse> {
    const row = await this.svc.register(user.id, {
      token: input.token,
      platform: input.platform,
      deviceName: input.deviceName ?? null,
    });
    return ok(row.uuid);
  }

  @Mutation(() => SuccessResponse)
  async unregisterPushToken(
    @CurrentUser() user: User,
    @Args("token") token: string,
  ): Promise<SuccessResponse> {
    const removed = await this.svc.unregister(user.id, token);
    return removed ? ok() : noop("el token no estaba registrado para este usuario");
  }
}
```

- [ ] **Step 4: Registrar el resolver en el módulo**

En `src/push-notifications/push-notifications.module.ts`, añade `PushNotificationsResolver` a `providers`, con su import.

- [ ] **Step 5: Verificar build y tests**

```bash
yarn build
yarn test
```

Esperado: sin errores.

- [ ] **Step 6: Verificar en el Playground y en la base**

```bash
yarn start:dev
```

```graphql
mutation { registerPushToken(input: { token: "ExponentPushToken[prueba123]", platform: ANDROID, deviceName: "Pixel 7" }) { status uuid } }
```

Esperado: `status: "ok"` con un uuid.

```bash
psql -U postgres -h localhost -d goalslocal -c "SELECT \"userId\", token, platform, \"deviceName\" FROM push_tokens;"
```

Esperado: la fila. Es el criterio de aceptación §14.14 del spec.

Repite la misma mutation: debe seguir habiendo **una sola** fila (se refresca, no se duplica). Después:

```graphql
mutation { unregisterPushToken(token: "ExponentPushToken[prueba123]") { status } }
```

Esperado: `status: "ok"`. Repítelo: la segunda vez, `status: "noop"`.

- [ ] **Step 7: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 25: Push de meta completada

**Files:**
- Create: `src/push-notifications/push-notifications.listener.ts`
- Modify: `src/push-notifications/push-notifications.module.ts`
- Test: `src/push-notifications/push-notifications.listener.spec.ts`

**Interfaces:**
- Consumes: `GOALS_EVENTS.GOAL_COMPLETED` de la tarea 6; `PushNotificationsService.send()` de la tarea 23.
- Produces: un listener que, al completarse una meta, envía el push. **El módulo de push importa la constante de eventos de Metas, no su código**: es una cadena, no un provider, así que no crea acoplamiento de inyección. El guardia de la tarea 7 solo vigila `src/goals` y `src/finance`, no `src/push-notifications`, que es transversal por diseño.

- [ ] **Step 1: Escribir el test que falla**

```ts
// src/push-notifications/push-notifications.listener.spec.ts
import { Test } from "@nestjs/testing";

import { PushNotificationsListener } from "./push-notifications.listener";
import { PushNotificationsService } from "./push-notifications.service";

describe("PushNotificationsListener", () => {
  const send = jest.fn().mockResolvedValue(undefined);
  let listener: PushNotificationsListener;

  beforeEach(async () => {
    send.mockClear();
    const moduleRef = await Test.createTestingModule({
      providers: [
        PushNotificationsListener,
        { provide: PushNotificationsService, useValue: { send } },
      ],
    }).compile();
    listener = moduleRef.get(PushNotificationsListener);
  });

  it("envia el push de meta completada con el nombre de la meta", async () => {
    await listener.onGoalCompleted({
      userId: 7,
      goalId: 3,
      goal: { id: 3, uuid: "goal-uuid-1", name: "Laptop nueva" },
    });

    expect(send).toHaveBeenCalledWith(7, {
      title: "Meta completada",
      body: "Lograste tu meta: Laptop nueva",
      data: { type: "goal_completed", goalUuid: "goal-uuid-1" },
    });
  });

  it("no propaga el error si el envio falla", async () => {
    send.mockRejectedValue(new Error("boom"));

    await expect(
      listener.onGoalCompleted({
        userId: 7,
        goalId: 3,
        goal: { id: 3, uuid: "goal-uuid-1", name: "Laptop nueva" },
      }),
    ).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

```bash
yarn test src/push-notifications/push-notifications.listener.spec.ts
```

Esperado: FAIL, módulo no encontrado.

- [ ] **Step 3: Escribir el listener**

```ts
// src/push-notifications/push-notifications.listener.ts
import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";

import { GOALS_EVENTS } from "@/goals/events/goals.events";

import { PushNotificationsService } from "./push-notifications.service";

interface GoalCompletedPayload {
  userId: number;
  goalId: number;
  goal: { id: number; uuid: string; name: string };
}

@Injectable()
export class PushNotificationsListener {
  private readonly logger = new Logger(PushNotificationsListener.name);

  constructor(private readonly push: PushNotificationsService) {}

  @OnEvent(GOALS_EVENTS.GOAL_COMPLETED)
  async onGoalCompleted(payload: GoalCompletedPayload): Promise<void> {
    try {
      await this.push.send(payload.userId, {
        title: "Meta completada",
        body: `Lograste tu meta: ${payload.goal.name}`,
        data: { type: "goal_completed", goalUuid: payload.goal.uuid },
      });
    } catch (err) {
      // Un listener que relanza rompe la operacion que emitio el evento.
      this.logger.error("fallo el push de meta completada", err as Error);
    }
  }
}
```

- [ ] **Step 4: Registrar el listener**

En `src/push-notifications/push-notifications.module.ts`, añade `PushNotificationsListener` a `providers`, con su import.

- [ ] **Step 5: Correr los tests y verificar que pasan**

```bash
yarn test src/push-notifications
```

Esperado: PASS, 8 tests entre servicio y listener.

- [ ] **Step 6: Verificar de punta a punta con un token falso**

```bash
yarn start:dev
```

1. Registra un token falso: `registerPushToken(input: { token: "ExponentPushToken[falso]", platform: ANDROID })`.
2. Crea una meta de 50 y abónale 50.
3. Mira el log del servidor.

Esperado: el log muestra el intento de envío. Con un token falso, Expo responde `DeviceNotRegistered` y el servicio borra la fila — compruébalo:

```bash
psql -U postgres -h localhost -d goalslocal -c "SELECT count(*) FROM push_tokens;"
```

Esperado: `0`. Eso confirma de una vez el disparador, el envío y la limpieza. Lo que **no** se puede verificar aquí es la entrega real: eso necesita un dispositivo con dev client (criterio §14.15 del spec, que queda para la fase manual).

- [ ] **Step 7: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 26: Crons de recordatorio diario y gasto próximo

**Files:**
- Create: `src/push-notifications/push-reminders.repository.ts`, `src/push-notifications/push-reminders.service.ts`
- Modify: `src/push-notifications/push-notifications.module.ts`
- Test: `src/push-notifications/push-reminders.service.spec.ts`

**Interfaces:**
- Consumes: `PushNotificationsService.send()` de la tarea 23; `currentHourInZone`, `currentDayInZone`, `currentMonthKey`, `monthStart`, `monthEnd` de la tarea 2; `users.timezone` de la tarea 22.
- Produces:
  - `PushRemindersRepository.findUsersWithReminders(): Promise<ReminderUserRow[]>` con `{ id: number; timezone: string; reminderHour: number }`.
  - `PushRemindersRepository.findUpcomingExpenses(userId: number, monthKey: string, days: number[]): Promise<UpcomingExpenseRow[]>` con `{ name: string; dueDay: number }`.
  - `PushRemindersService.dailyReminderTick()` con `@Cron(CronExpression.EVERY_HOUR)` y `PushRemindersService.upcomingExpensesTick()` con `@Cron(CronExpression.EVERY_HOUR)`.

- [ ] **Step 1: Escribir el repositorio**

```ts
// src/push-notifications/push-reminders.repository.ts
import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";

export interface ReminderUserRow {
  id: number;
  timezone: string;
  reminderHour: number;
}

export interface UpcomingExpenseRow {
  name: string;
  dueDay: number;
}

@Injectable()
export class PushRemindersRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Usuarios con recordatorio activo. Devuelve la hora configurada como entero
   * para poder compararla con la hora local del usuario sin hacer aritmetica
   * de zonas en SQL.
   */
  findUsersWithReminders(): Promise<ReminderUserRow[]> {
    return this.dataSource.query(
      `
      SELECT u.id                                        AS "id",
             u.timezone                                  AS "timezone",
             EXTRACT(HOUR FROM uc."reminderTime")::int   AS "reminderHour"
      FROM users u
      JOIN users_config uc ON uc."userId" = u.id
      WHERE uc."remindersEnabled" = true
        AND u."deletedAt" IS NULL
      `,
    );
  }

  /**
   * Gastos con aviso activo cuyo dia de pago cae en alguno de los dias dados y
   * que estan vigentes en el mes indicado.
   */
  findUpcomingExpenses(
    userId: number,
    monthKey: string,
    days: number[],
  ): Promise<UpcomingExpenseRow[]> {
    return this.dataSource.query(
      `
      SELECT e.name AS "name", e."dueDay" AS "dueDay"
      FROM fixed_expenses e
      WHERE e."userId" = $1
        AND e."notifyEnabled" = true
        AND e."deletedAt" IS NULL
        AND e."dueDay" = ANY($2::int[])
        AND e."activeFrom" <= $4::date
        AND (e."activeTo" IS NULL OR e."activeTo" >= $3::date)
      ORDER BY e."dueDay" ASC
      `,
      [userId, days, `${monthKey}-01`, monthEndOf(monthKey)],
    );
  }
}

const monthEndOf = (monthKey: string): string => {
  const [year, month] = monthKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${monthKey}-${String(lastDay).padStart(2, "0")}`;
};
```

Sustituye ese `monthEndOf` local por el helper compartido: importa `monthEnd` y `monthStart` de `@/common/utils/month-window.util` y úsalos en los parámetros, borrando la función local. Se muestra aquí en línea solo para que veas qué cálculo hace falta.

Este repositorio lee tablas de Finanzas (`fixed_expenses`) desde un módulo transversal. Es aceptable y deliberado: el módulo de push no pertenece a ningún dominio. El guardia de la tarea 20 solo vigila que Metas no lea tablas de Finanzas y al revés.

- [ ] **Step 2: Escribir el test que falla**

```ts
// src/push-notifications/push-reminders.service.spec.ts
import { Test } from "@nestjs/testing";

import { PushNotificationsService } from "./push-notifications.service";
import { PushRemindersRepository } from "./push-reminders.repository";
import { PushRemindersService } from "./push-reminders.service";

describe("PushRemindersService", () => {
  const send = jest.fn().mockResolvedValue(undefined);
  const findUsersWithReminders = jest.fn().mockResolvedValue([]);
  const findUpcomingExpenses = jest.fn().mockResolvedValue([]);
  let service: PushRemindersService;

  beforeEach(async () => {
    send.mockClear();
    findUsersWithReminders.mockClear();
    findUpcomingExpenses.mockClear();

    const moduleRef = await Test.createTestingModule({
      providers: [
        PushRemindersService,
        { provide: PushNotificationsService, useValue: { send } },
        {
          provide: PushRemindersRepository,
          useValue: { findUsersWithReminders, findUpcomingExpenses },
        },
      ],
    }).compile();

    service = moduleRef.get(PushRemindersService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("dailyReminderTick", () => {
    it("avisa al usuario cuya hora local coincide con su recordatorio", async () => {
      // 02:00Z son las 20:00 en America/Guatemala
      jest.useFakeTimers().setSystemTime(new Date("2026-04-01T02:00:00Z"));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: "America/Guatemala", reminderHour: 20 },
      ]);

      await service.dailyReminderTick();

      expect(send).toHaveBeenCalledWith(7, {
        title: "Recordatorio",
        body: "¿Avanzaste hoy en tus metas?",
        data: { type: "daily_reminder" },
      });
    });

    it("no avisa si la hora local no coincide", async () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-04-01T02:00:00Z"));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: "America/Guatemala", reminderHour: 9 },
      ]);

      await service.dailyReminderTick();

      expect(send).not.toHaveBeenCalled();
    });

    it("respeta zonas distintas en el mismo tick", async () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-04-01T02:00:00Z"));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: "America/Guatemala", reminderHour: 20 },
        { id: 8, timezone: "UTC", reminderHour: 2 },
        { id: 9, timezone: "UTC", reminderHour: 20 },
      ]);

      await service.dailyReminderTick();

      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls.map((call) => call[0]).sort()).toEqual([7, 8]);
    });
  });

  describe("upcomingExpensesTick", () => {
    it("manda un solo push con el nombre cuando hay un gasto", async () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-04-10T15:00:00Z"));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: "UTC", reminderHour: 9 },
      ]);
      findUpcomingExpenses.mockResolvedValue([{ name: "Renta", dueDay: 11 }]);

      await service.upcomingExpensesTick();

      expect(send).toHaveBeenCalledWith(7, {
        title: "Gastos proximos",
        body: "Renta vence pronto",
        data: { type: "upcoming_expenses" },
      });
    });

    it("resume cuando hay varios gastos", async () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-04-10T15:00:00Z"));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: "UTC", reminderHour: 9 },
      ]);
      findUpcomingExpenses.mockResolvedValue([
        { name: "Renta", dueDay: 10 },
        { name: "Internet", dueDay: 11 },
      ]);

      await service.upcomingExpensesTick();

      expect(send).toHaveBeenCalledWith(7, {
        title: "Gastos proximos",
        body: "Tienes 2 gastos que vencen pronto",
        data: { type: "upcoming_expenses" },
      });
    });

    it("no manda nada si no hay gastos proximos", async () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-04-10T15:00:00Z"));
      findUsersWithReminders.mockResolvedValue([
        { id: 7, timezone: "UTC", reminderHour: 9 },
      ]);
      findUpcomingExpenses.mockResolvedValue([]);

      await service.upcomingExpensesTick();

      expect(send).not.toHaveBeenCalled();
    });
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

```bash
yarn test src/push-notifications/push-reminders.service.spec.ts
```

Esperado: FAIL, módulo no encontrado.

- [ ] **Step 4: Escribir el servicio**

```ts
// src/push-notifications/push-reminders.service.ts
import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";

import {
  currentDayInZone,
  currentHourInZone,
  currentMonthKey,
} from "@/common/utils/month-window.util";

import { PushNotificationsService } from "./push-notifications.service";
import { PushRemindersRepository } from "./push-reminders.repository";

/** Hora local a la que se avisa de los gastos que vencen. */
const UPCOMING_EXPENSES_HOUR = 9;

@Injectable()
export class PushRemindersService {
  private readonly logger = new Logger(PushRemindersService.name);

  constructor(
    private readonly push: PushNotificationsService,
    private readonly repo: PushRemindersRepository,
  ) {}

  /**
   * Corre cada hora y avisa solo a los usuarios cuya hora local coincide con su
   * reminderTime. Filtrar por zona en TS y no en SQL evita depender de la tabla
   * de zonas de Postgres y hace el calculo testeable con relojes falsos.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async dailyReminderTick(): Promise<void> {
    try {
      const users = await this.repo.findUsersWithReminders();
      const now = new Date();

      for (const user of users) {
        if (currentHourInZone(user.timezone, now) !== user.reminderHour) continue;

        await this.push.send(user.id, {
          title: "Recordatorio",
          body: "¿Avanzaste hoy en tus metas?",
          data: { type: "daily_reminder" },
        });
      }
    } catch (err) {
      this.logger.error("fallo el tick de recordatorio diario", err as Error);
    }
  }

  /**
   * Corre cada hora, pero solo actua a las 9 de la manana locales de cada
   * usuario, y avisa de los gastos que vencen hoy o manana.
   */
  @Cron(CronExpression.EVERY_HOUR)
  async upcomingExpensesTick(): Promise<void> {
    try {
      const users = await this.repo.findUsersWithReminders();
      const now = new Date();

      for (const user of users) {
        if (currentHourInZone(user.timezone, now) !== UPCOMING_EXPENSES_HOUR) continue;

        const today = currentDayInZone(user.timezone, now);
        const monthKey = currentMonthKey(user.timezone, now);
        const expenses = await this.repo.findUpcomingExpenses(user.id, monthKey, [
          today,
          today + 1,
        ]);

        if (expenses.length === 0) continue;

        await this.push.send(user.id, {
          title: "Gastos proximos",
          body:
            expenses.length === 1
              ? `${expenses[0].name} vence pronto`
              : `Tienes ${expenses.length} gastos que vencen pronto`,
          data: { type: "upcoming_expenses" },
        });
      }
    } catch (err) {
      this.logger.error("fallo el tick de gastos proximos", err as Error);
    }
  }
}
```

Nota sobre `today + 1`: en el último día del mes eso da 32, que simplemente no coincide con ningún `dueDay` y por tanto no avisa del día 1 del mes siguiente. Es una limitación conocida y aceptada; arreglarla exige decidir qué significa "mañana" cruzando el mes, y no vale la pena aquí.

- [ ] **Step 5: Registrar el servicio y el repositorio**

En `src/push-notifications/push-notifications.module.ts`, añade `PushRemindersService` y `PushRemindersRepository` a `providers`, con sus imports.

- [ ] **Step 6: Correr los tests y verificar que pasan**

```bash
yarn test src/push-notifications
```

Esperado: PASS, 14 tests en el módulo.

- [ ] **Step 7: Verificar que los crons quedan registrados**

```bash
yarn start:dev
```

Esperado: arranca sin errores y el log de Nest muestra que `PushRemindersService` se instanció. No esperes a que dispare un cron: eso ya está cubierto por los tests con reloj falso.

- [ ] **Step 8: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

## Fase 7 — Cierre

### Task 27: e2e de los criterios de aceptación

Un solo test que recorre el flujo completo contra el servidor real. Es lo que demuestra que los dos módulos funcionan juntos sin acoplarse.

**Files:**
- Create: `test/integration.e2e-spec.ts`
- Modify: `test/smoke.e2e-spec.ts` (los nombres de operación cambiaron)

**Interfaces:**
- Consumes: toda la superficie de las tareas 13, 17, 18, 19, 21, 22, 24.
- Produces: la verificación automatizada de los criterios §14.2 a §14.10 del spec.

- [ ] **Step 1: Arreglar el smoke test existente**

`test/smoke.e2e-spec.ts` usa los nombres viejos (`addTransaction`, `historyGoals`, `analyticsGoals`). Actualízalos:

```bash
sed -i 's|addTransaction|createGoalTransaction|g; s|historyGoals|goalsHistory|g; s|analyticsGoals|goalsAnalytics|g; s|AddTransactionInput|CreateGoalTransactionInput|g' test/smoke.e2e-spec.ts
```

Después revísalo a mano: si asertaba sobre `deleteGoal` devolviendo `true`, ahora devuelve `{ status: "ok" }`.

```bash
yarn test:e2e
```

Esperado: verde. Si falla, arregla las aserciones antes de seguir.

- [ ] **Step 2: Escribir el e2e de integración**

```ts
// test/integration.e2e-spec.ts
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";

import { AppModule } from "@/app.module";

describe("Integracion Metas + Finanzas (e2e)", () => {
  let app: INestApplication;
  let token: string;

  const gql = (query: string, variables?: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post("/graphql")
      .set("Authorization", `Bearer ${token}`)
      .send({ query, variables });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    // La MISMA configuracion que produccion.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    const email = `integracion-${Date.now()}@test.com`;
    const res = await request(app.getHttpServer())
      .post("/graphql")
      .send({
        query: `
          mutation ($input: RegisterInput!) {
            register(input: $input) { accessToken user { uuid timezone } }
          }
        `,
        variables: {
          input: {
            email,
            password: "password123",
            firstName: "Integracion",
            timezone: "America/Guatemala",
          },
        },
      });
    token = res.body.data.register.accessToken;
    expect(res.body.data.register.user.timezone).toBe("America/Guatemala");
  });

  afterAll(async () => {
    await app.close();
  });

  describe("modulo Metas", () => {
    let goalUuid: string;

    it("crea una meta y registra un abono con el uuid de la meta", async () => {
      const created = await gql(
        `mutation ($input: CreateGoalInput!) { createGoal(input: $input) { uuid status completedAt } }`,
        { input: { name: "Laptop", targetAmount: 100 } },
      );
      goalUuid = created.body.data.createGoal.uuid;
      expect(created.body.data.createGoal.status).toBe("PENDING");
      expect(created.body.data.createGoal.completedAt).toBeNull();

      const deposited = await gql(
        `mutation ($input: CreateGoalTransactionInput!) {
           createGoalTransaction(input: $input) { uuid goalUuid amount }
         }`,
        { input: { goalUuid, amount: 100, type: "DEPOSIT" } },
      );
      expect(deposited.body.data.createGoalTransaction.goalUuid).toBe(goalUuid);
    });

    it("marca la meta completada con completedAt", async () => {
      const res = await gql(`query ($uuid: ID!) { goal(uuid: $uuid) { status completedAt } }`, {
        uuid: goalUuid,
      });
      expect(res.body.data.goal.status).toBe("COMPLETED");
      expect(res.body.data.goal.completedAt).not.toBeNull();
    });

    it("expone el historial con los uuid publicos y paginacion por cursor", async () => {
      const res = await gql(`
        query {
          goalsHistory(pagination: { first: 10 }) {
            pageInfo { hasNextPage endCursor }
            edges { node { action goalName goalUuid transactionUuid } }
          }
        }
      `);
      const actions = res.body.data.goalsHistory.edges.map(
        (edge: { node: { action: string } }) => edge.node.action,
      );
      expect(actions).toContain("GOAL_CREATED");
      expect(actions).toContain("DEPOSIT");

      const deposit = res.body.data.goalsHistory.edges.find(
        (edge: { node: { action: string } }) => edge.node.action === "DEPOSIT",
      );
      expect(deposit.node.goalUuid).toBe(goalUuid);
      expect(deposit.node.transactionUuid).not.toBeNull();
    });
  });

  describe("modulo Finanzas", () => {
    let expenseUuid: string;

    it("crea un gasto vigente desde el mes indicado", async () => {
      const res = await gql(
        `mutation ($input: CreateFixedExpenseInput!) {
           createFixedExpense(input: $input) { uuid activeFrom activeTo }
         }`,
        {
          input: {
            name: "Renta",
            amount: 500,
            category: "HOUSING",
            activeFromMonth: "2026-03",
          },
        },
      );
      expenseUuid = res.body.data.createFixedExpense.uuid;
      expect(res.body.data.createFixedExpense.activeFrom).toBe("2026-03-01");
      expect(res.body.data.createFixedExpense.activeTo).toBeNull();
    });

    it("no lo incluye en meses anteriores a su vigencia", async () => {
      const res = await gql(
        `query { expenseMonthPlan(monthKey: "2026-02") { items { name } } }`,
      );
      expect(res.body.data.expenseMonthPlan.items).toEqual([]);
    });

    it("lo incluye en el mes de inicio y en los siguientes", async () => {
      const marzo = await gql(
        `query { expenseMonthPlan(monthKey: "2026-03") { items { name amount status } } }`,
      );
      expect(marzo.body.data.expenseMonthPlan.items).toEqual([
        { name: "Renta", amount: 500, status: "PENDING" },
      ]);

      const mayo = await gql(
        `query { expenseMonthPlan(monthKey: "2026-05") { items { name status } } }`,
      );
      expect(mayo.body.data.expenseMonthPlan.items).toHaveLength(1);
    });

    it("congela el monto del mes ya pagado cuando sube la plantilla", async () => {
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

    it("al darlo de baja desaparece de los meses siguientes y se queda en los anteriores", async () => {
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
        { name: "Renta", amount: 500, status: "PAID" },
      ]);
    });

    it("rechaza fijar el estado de un mes fuera de la vigencia", async () => {
      const res = await gql(
        `mutation ($uuid: ID!) {
           setExpenseMonthStatus(expenseUuid: $uuid, monthKey: "2026-07", status: PAID) { status }
         }`,
        { uuid: expenseUuid },
      );
      expect(res.body.errors?.[0]?.message).toContain("no esta vigente");
    });

    it("las analiticas del mes coinciden con el plan", async () => {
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

    it("deja fuera de planned lo omitido", async () => {
      const gym = await gql(
        `mutation ($input: CreateFixedExpenseInput!) {
           createFixedExpense(input: $input) { uuid }
         }`,
        {
          input: {
            name: "Gym",
            amount: 40,
            category: "HEALTH",
            activeFromMonth: "2026-03",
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

  describe("separacion de dominios", () => {
    it("el schema no mezcla los dos dominios en una sola operacion", async () => {
      const res = await request(app.getHttpServer())
        .post("/graphql")
        .set("Authorization", `Bearer ${token}`)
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
      expect(names).not.toContain("transactions");
      expect(names).not.toContain("historyGoals");
      expect(names).not.toContain("historyFinance");
      expect(names).not.toContain("monthExpenseStatuses");
      expect(names).not.toContain("monthIncomeStatuses");

      // Nombres nuevos, con dominio explicito.
      expect(names).toContain("goalTransactions");
      expect(names).toContain("goalsHistory");
      expect(names).toContain("financeHistory");
      expect(names).toContain("expenseMonthPlan");
      expect(names).toContain("incomeMonthPlan");
    });
  });
});
```

- [ ] **Step 3: Correr el e2e y verificar que pasa**

Necesita Postgres arriba y las migraciones aplicadas:

```bash
yarn test:e2e
```

Esperado: PASS. Si falla el test de analíticas porque hay datos de las pruebas manuales anteriores, limpia la base y vuelve a correr:

```bash
psql -U postgres -h localhost -d goalslocal -c "TRUNCATE users CASCADE;"
yarn seed:achievements
yarn test:e2e
```

- [ ] **Step 4: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

---

### Task 28: README y verificación final

**Files:**
- Modify: `README.md`
- Modify: `src/database/seeds/backfill-history.seed.ts` (rutas de import)

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: el repo listo para que empiece el plan del app.

- [ ] **Step 1: Comprobar que los seeds siguen funcionando**

`backfill-history.seed.ts` importa entidades por ruta y esas rutas cambiaron.

```bash
yarn seed:backfill-history
```

Si falla con un error de módulo no encontrado, arregla sus imports a las rutas nuevas (`@/goals/goal/entities/goal.entity`, `@/goals/transaction/entities/transaction.entity`, `@/goals/history/entities/history-goal.entity`, y los equivalentes de Finanzas) y añade los uuid al insertado, ya que ahora existen esas columnas.

- [ ] **Step 2: Actualizar el README**

Sustituye la sección "Arquitectura" y "Módulos" del `README.md` por:

```markdown
## Arquitectura

Dos modulos de dominio independientes, mas lo compartido:

```
AppModule
├── CoreModule                auth, users, users-config
├── GoalsModule               ── METAS ──
│   ├── goal/                 metas
│   ├── transaction/          abonos y retiros
│   ├── history/              audit log (history_goals)
│   └── analytics/            agregados mensuales (analytics_goals)
├── FinanceModule             ── FINANZAS ──
│   ├── fixed-expense/        plantillas de gasto con vigencia
│   ├── income/               plantillas de ingreso con vigencia
│   ├── expense-month/        estado por mes + query del plan
│   ├── income-month/         idem para ingresos
│   ├── history/              audit log (history_finance)
│   └── analytics/            agregados mensuales (analytics_finance)
└── PushNotificationsModule   Expo Push: meta completada, recordatorio, gasto proximo
```

Los dominios no se importan entre si. Se comunican, cuando hace falta, por eventos
con prefijo (`goals.*`, `finance.*`). `src/module-boundaries.spec.ts` falla si alguien
rompe esa regla.

`achievements` y `user-achievements` existen pero estan fuera de uso: el calculo de
logros vive en la app.

### Gastos e ingresos: plantilla + vigencia

Un gasto fijo es una plantilla que se repite. Aplica al mes `M` si
`activeFrom <= fin de M` y (`activeTo` es nulo o `activeTo >= inicio de M`).

- **Alta**: `createFixedExpense(input: { ..., activeFromMonth: "2026-03" })`. Por
  defecto, el mes actual en la zona del usuario.
- **Baja**: `endFixedExpense(uuid, activeToMonth: "2026-06")`. Desaparece de julio en
  adelante y sigue en los meses anteriores. Con `activeToMonth: null` se reactiva.
- **Borrado**: `deleteFixedExpense(uuid)` lo quita de todos los meses. Es para el caso
  "me equivoque al crearlo", no para dar de baja.
- **Estado del mes**: `setExpenseMonthStatus(expenseUuid, monthKey, status)`. Al fijarlo
  por primera vez se **congela el monto**: subir la plantilla despues no reescribe los
  meses ya marcados.
- **Lectura**: `expenseMonthPlan(monthKey)` devuelve lo que aplica a ese mes con su
  estado y su monto. Sustituye a la antigua `monthExpenseStatuses`.
```

Actualiza también la tabla de variables de entorno añadiendo `EXPO_PUSH_URL`, y la lista de scripts si cambió algo.

- [ ] **Step 3: Verificación final completa**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
yarn lint
yarn build
yarn test
yarn test:e2e
```

Esperado: los cinco en verde. Después:

```bash
yarn migrations:generate src/database/migrations/Deriva
```

Esperado: `No changes in database schema were found`. Si genera algo, bórralo y arregla la entidad.

- [ ] **Step 4: Comprobar a mano la lista de operaciones del schema**

```bash
sed -n '/^type Query/,/^}/p' src/schema.gql
sed -n '/^type Mutation/,/^}/p' src/schema.gql
```

Contrástalo con §5 del spec. Debe haber exactamente estas y ninguna más de dominio:

- Core: `me`, `myConfig`, `health`; `register`, `login`, `refreshToken`, `logout`, `changePassword`, `updateMe`, `updateMyConfig`, `registerPushToken`, `unregisterPushToken`
- Metas: `goals`, `goal`, `goalTransactions`, `goalsHistory`, `goalsAnalytics`, `goalsAnalyticsRange`; `createGoal`, `updateGoal`, `deleteGoal`, `createGoalTransaction`, `deleteGoalTransaction`, `rebuildGoalsAnalytics`
- Finanzas: `fixedExpenses`, `incomes`, `expenseMonthPlan`, `incomeMonthPlan`, `financeHistory`, `financeAnalytics`, `financeAnalyticsRange`; `createFixedExpense`, `updateFixedExpense`, `endFixedExpense`, `deleteFixedExpense`, `setExpenseMonthStatus`, `createIncome`, `updateIncome`, `endIncome`, `deleteIncome`, `setIncomeMonthStatus`, `rebuildFinanceAnalytics`
- Fuera de uso pero presentes: `achievements`, `myAchievements`, `unlockAchievement`

Si sobra o falta algo, arréglalo antes de cerrar.

- [ ] **Step 5: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
```

Deja los cambios en el arbol de trabajo, sin commitear: **los commits los hace el usuario**. Antes de pasar a la tarea siguiente, comprueba que el diff es solo lo de esta tarea:

```bash
git status --short
```

- [ ] **Step 6: Dejar el schema listo para el plan del app**

El plan del app genera sus tipos desde este schema, así que debe quedar commiteado y al día:

```bash
yarn start:dev
```

Corta tras el arranque y comprueba:

```bash
git status --short src/schema.gql
```

Esperado: sin cambios pendientes. Si los hay, commitéalos:

```bash
```

---

## Self-Review

Revisión del plan contra el spec, hecha con ojos frescos.

**1. Cobertura del spec**

| Sección del spec | Tarea que lo implementa |
|---|---|
| §3.1 regla de independencia | 7 (guardia de imports), 20 (guardia de tablas) |
| §3.2 estructura del backend | 3, 4, 5, 23 |
| §4.1 vigencia en gastos e ingresos | 8 (columnas), 14, 15 (comportamiento) |
| §4.2 monto congelado | 8 (columna), 16 (comportamiento) |
| §4.3 correlación de identificadores | 10 (`goalUuid`), 12 (historial Metas), 19 (historial Finanzas), 17/18 (`expenseUuid`/`incomeUuid` vía plan) |
| §4.4 `goals.completedAt` | 8 (columna), 11 (comportamiento), 20 (uso en analíticas) |
| §4.5 `users.timezone` | 8 (columna), 22 (entrada y persistencia) |
| §4.6 `push_tokens` | 8 (entidad), 9 (migración), 24 (registro) |
| §5.1 superficie core | 22 (timezone), 24 (push tokens); `logout` y `changePassword` → **ver hueco 1** |
| §5.2 superficie Metas | 13 |
| §5.3 superficie Finanzas | 14, 15, 17, 18, 19, 20 |
| §5.4 `SuccessResponse` | 1 (tipo), 13, 19, 20, 24 (uso) |
| §6.1 regla del plan del mes | 2 (aritmética), 17, 18 (SQL) |
| §6.2 fijar estado del mes | 16 |
| §6.3 analíticas | 20 (`completedAt`, split), 21 (`planned` y categorías) |
| §6.4 push | 23, 24, 25, 26 |
| §14 criterios de aceptación | 27 (§14.2–§14.10 automatizados), 24 (§14.14), 25 (§14.15 parcial), 28 (§14.16–§14.17) |

| §5.1 `logout` y `changePassword` | 29 |
| Reglas NestJS: `arch-use-repository-pattern` | 30 |
| Reglas NestJS: `error-use-exception-filters` | 31 |
| Reglas NestJS: `devops-graceful-shutdown`, `error-handle-async-errors` | 32 |

**Hueco 1 encontrado y corregido:** el spec §5.1 exige que `logout` y `changePassword` devuelvan `SuccessResponse`, y ninguna tarea lo hacía → Task 29.

**Huecos 2, 3 y 4, del contraste con `backend/nestjs-best-practices/rules/`:** no había repositorios por entidad (`arch-use-repository-pattern`, HIGH), ni ningún `@Catch()` ni `useGlobalFilters` (`error-use-exception-filters`, HIGH), ni `enableShutdownHooks()` ni manejadores de `unhandledRejection` (`devops-graceful-shutdown` y `error-handle-async-errors`) → Fase 8, tareas 30, 31 y 32.

**Reglas verificadas como ya cumplidas, sin tarea:** `di-prefer-constructor-injection`, `di-scope-awareness`, `security-validate-all-input`, `security-use-guards`, `security-rate-limiting` (auth ya lleva `@Throttle` 10/min), `devops-use-config-module`, `devops-use-logging` (salvo el `console.log` de `main.ts`, que arregla la tarea 32) y `db-use-migrations`. El detalle y la justificación de las que no aplican está en la sección "Reglas NestJS: qué lee cada tarea".

**Huecos conscientes, no defectos:** los criterios §14.1, §14.11, §14.12 y §14.13 del spec son del lado app y los cubre el plan del app. El §14.15 (recibir el push de verdad) necesita dispositivo físico y queda como verificación manual.

**2. Placeholders**

Revisado. La única instrucción que no lleva código literal es el Step 2 de la Task 20, donde se pide mover un método existente; se compensa con el comando `git show` que lo recupera textualmente. El Step 1 de la Task 19 y el Step 1 de la Task 22 piden inspeccionar nombres reales antes de escribir el test, que es deliberado: esos archivos tienen nombres que no pude verificar al escribir el plan.

**3. Consistencia de tipos**

- `SuccessResponse` / `ok()` / `noop()`: definidos en la Task 1, usados con la misma firma en 13, 19, 20, 24, 29.
- `monthStart` / `monthEnd` / `isMonthKey` / `isActiveInMonth` / `currentMonthKey` / `currentHourInZone` / `currentDayInZone` / `previousMonthKey`: definidos en la Task 2. `nextMonthKey` se añade en la Task 21 y **se declara allí explícitamente**, con su test.
- `GoalsService` → `GoalService`: renombrado en la Task 4 y usado con el nombre nuevo después.
- `AnalyticsReconcileService` → `GoalsAnalyticsReconcileService` y `FinanceAnalyticsReconcileService`: Task 20.
- `MonthCategoryTotalRow`: se declara **dos veces**, una en cada repositorio (Task 21). Es intencional: duplicar una interfaz de tres campos es preferible a que un dominio importe del otro.
- `set()` de los servicios de estado mensual: devuelve la entidad en la Task 16 y el ítem del plan en las Tasks 17/18. El cambio está señalado con los tests que hay que ajustar.

---

### Task 29: `SuccessResponse` en `logout` y `changePassword`

Cierra el hueco que encontró el self-review: §5.1 del spec los pide y ninguna tarea los cubría.

**Files:**
- Modify: `src/core/auth/resolvers/auth.resolver.ts`, `src/core/auth/services/auth.service.ts`
- Test: `src/core/auth/services/auth.service.spec.ts`

**Interfaces:**
- Consumes: `SuccessResponse`, `ok()` de la tarea 1.
- Produces: `AuthService.logout()` y `AuthService.changePassword()` devolviendo `SuccessResponse`; las mutations `logout: SuccessResponse!` y `changePassword(input: ChangePasswordInput!): SuccessResponse!`.

- [ ] **Step 1: Escribir los tests que fallan**

Añade a `src/core/auth/services/auth.service.spec.ts`:

```ts
  it("logout devuelve ok", async () => {
    const result = await service.logout(user);

    expect(result.status).toBe("ok");
  });

  it("changePassword devuelve ok", async () => {
    const result = await service.changePassword(user, {
      currentPassword: "password123",
      newPassword: "password456",
    });

    expect(result.status).toBe("ok");
  });
```

Usa el `user` y los mocks que ya monta ese spec; si `logout` necesita un refresh token activo, prepáralo como lo hacen los tests existentes.

- [ ] **Step 2: Correr los tests y verificar que fallan**

```bash
yarn test src/core/auth/services/auth.service.spec.ts
```

Esperado: FAIL, `result.status` es `undefined` (hoy devuelven `true`).

- [ ] **Step 3: Cambiar los dos métodos del servicio**

En `src/core/auth/services/auth.service.ts`, cambia la firma de `logout` a `Promise<SuccessResponse>` y su `return true;` por `return ok();`. Lo mismo con `changePassword`: firma `Promise<SuccessResponse>` y `return ok(undefined, "contrasena actualizada");`.

Añade el import:

```ts
import { SuccessResponse, ok } from "@/common/types/success-response.type";
```

- [ ] **Step 4: Cambiar el resolver**

En `src/core/auth/resolvers/auth.resolver.ts`:

```ts
  @Mutation(() => SuccessResponse)
  logout(@CurrentUser() user: User): Promise<SuccessResponse> {
    return this.auth.logout(user);
  }

  @Mutation(() => SuccessResponse)
  changePassword(
    @CurrentUser() user: User,
    @Args("input") input: ChangePasswordInput,
  ): Promise<SuccessResponse> {
    return this.auth.changePassword(user, input);
  }
```

con el import de `SuccessResponse`.

- [ ] **Step 5: Correr los tests y verificar que pasan**

```bash
yarn test src/core
```

Esperado: PASS.

- [ ] **Step 6: Verificar el SDL**

```bash
yarn start:dev
```

Corta y comprueba:

```bash
grep -n "logout\|changePassword" src/schema.gql
```

Esperado: las dos devuelven `SuccessResponse!`. Con esto, las siete mutations que el spec §5.4 lista ya no devuelven `Boolean`:

```bash
grep -nE "^  (logout|changePassword|delete[A-Za-z]+|rebuild[A-Za-z]+).*Boolean" src/schema.gql
```

Esperado: ninguna coincidencia.

- [ ] **Step 7: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

Sin commitear.

---

## Fase 8 — Cumplimiento de las reglas NestJS

Estas tres tareas cierran los huecos que salieron al contrastar el backend con `backend/nestjs-best-practices/rules/`. No son opcionales: una es de categoría CRÍTICA y dos son ALTAS.

### Task 30: Repositorios por entidad

**Reglas:** `arch-use-repository-pattern` (HIGH), `di-prefer-constructor-injection` (CRITICAL), `test-use-testing-module` (MEDIUM-HIGH).

Hoy los servicios inyectan `Repository<T>` de TypeORM directamente y llevan dentro la lógica de consulta (`createQueryBuilder`, `findOne`, `softDelete`). La regla pide que el acceso a datos viva en un repositorio propio: el servicio queda con lógica de negocio y los tests se montan con un repositorio mockeado en vez de con el doble de TypeORM.

Las tareas 17, 18 y 21 ya crearon repositorios para las queries del plan mensual. Esta tarea extiende el patrón a las cuatro entidades con CRUD.

**Files:**
- Create: `src/goals/goal/goal.repository.ts`, `src/goals/transaction/transaction.repository.ts`, `src/finance/fixed-expense/fixed-expense.repository.ts`, `src/finance/income/income.repository.ts`
- Modify: los cuatro servicios y módulos correspondientes, y los specs de las tareas 10, 11, 14 y 15

**Interfaces:**
- Consumes: las entidades de la tarea 8.
- Produces:
  - `GoalRepository` con `findByUuid(uuid: string): Promise<Goal | null>`, `findAllByUser(userId: number, filter?: GoalListFilter): Promise<Goal[]>`, `create(data: DeepPartial<Goal>): Goal`, `save(goal: Goal): Promise<Goal>`, `softDelete(id: number): Promise<void>`.
  - `TransactionRepository` con `findByUuid`, `findByUserWithGoal(userId: number, goalUuid?: string): Promise<Transaction[]>`, `create`, `save`, `softDelete`.
  - `FixedExpenseRepository` con `findByUuid`, `findAllByUser(userId: number, activeOnOrAfter: string | null): Promise<FixedExpense[]>`, `create`, `save`, `softDelete`.
  - `IncomeRepository` con el espejo de gastos.

  Cada repositorio se declara en `providers` **y** en `exports` de su módulo.

- [ ] **Step 1: Leer la regla**

```bash
cat ../../nestjs-best-practices/rules/arch-use-repository-pattern.md
```

(desde la raíz del backend: `cat nestjs-best-practices/rules/arch-use-repository-pattern.md`)

Fíjate en el ejemplo correcto: el repositorio expone métodos con nombre de dominio (`findActiveWithMinOrders`), no primitivas de ORM. El servicio nunca ve un `QueryBuilder`.

- [ ] **Step 2: Escribir el repositorio de metas**

```ts
// src/goals/goal/goal.repository.ts
import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DeepPartial, Repository } from "typeorm";

import { GoalCategory, GoalStatus } from "@/common/enums";

import { Goal } from "./entities/goal.entity";

export interface GoalListFilter {
  status?: GoalStatus;
  category?: GoalCategory;
}

@Injectable()
export class GoalRepository {
  constructor(@InjectRepository(Goal) private readonly repo: Repository<Goal>) {}

  findByUuid(uuid: string): Promise<Goal | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  findAllByUser(userId: number, filter?: GoalListFilter): Promise<Goal[]> {
    return this.repo.find({
      where: {
        userId,
        ...(filter?.status ? { status: filter.status } : {}),
        ...(filter?.category ? { category: filter.category } : {}),
      },
      order: { createdAt: "DESC" },
    });
  }

  create(data: DeepPartial<Goal>): Goal {
    return this.repo.create(data);
  }

  save(goal: Goal): Promise<Goal> {
    return this.repo.save(goal);
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }
}
```

- [ ] **Step 3: Hacer que `GoalService` use el repositorio**

En `src/goals/goal/goal.service.ts`, sustituye la inyección de `@InjectRepository(Goal)` por:

```ts
  constructor(
    private readonly goals: GoalRepository,
    private readonly events: EventEmitter2,
  ) {}
```

y cambia cada uso: `this.repo.findOne({ where: { uuid } })` → `this.goals.findByUuid(uuid)`; `this.repo.find({...})` → `this.goals.findAllByUser(user.id, filter)`; `this.repo.create(...)` → `this.goals.create(...)`; `this.repo.save(...)` → `this.goals.save(...)`; `this.repo.softDelete({ id: goal.id })` → `this.goals.softDelete(goal.id)`.

`this.repo.merge(before, {...})` no tiene equivalente de dominio: sustitúyelo por `Object.assign(before, {...})`, que hace lo mismo sin depender del ORM.

Quita los imports de `InjectRepository` y `Repository`, que quedan huérfanos.

- [ ] **Step 4: Registrar el repositorio en el módulo de metas**

En `src/goals/goal/goal.module.ts`, añade `GoalRepository` a `providers` y a `exports`. `TypeOrmModule.forFeature([Goal])` se queda: es lo que le da al repositorio su `Repository<Goal>`.

- [ ] **Step 5: Escribir el repositorio de transacciones**

```ts
// src/goals/transaction/transaction.repository.ts
import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DeepPartial, Repository } from "typeorm";

import { Transaction } from "./entities/transaction.entity";

@Injectable()
export class TransactionRepository {
  constructor(@InjectRepository(Transaction) private readonly repo: Repository<Transaction>) {}

  findByUuid(uuid: string): Promise<Transaction | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  /**
   * Transacciones del usuario con su meta cargada, opcionalmente filtradas por
   * meta. El join va aqui para que el servicio no tenga que saber que el uuid
   * de la meta vive en otra tabla (db-avoid-n-plus-one).
   */
  findByUserWithGoal(userId: number, goalUuid?: string): Promise<Transaction[]> {
    const qb = this.repo
      .createQueryBuilder("tx")
      .innerJoinAndSelect("tx.goal", "goal")
      .where("tx.userId = :userId", { userId })
      .orderBy("tx.createdAt", "DESC");

    if (goalUuid) {
      qb.andWhere("goal.uuid = :goalUuid", { goalUuid });
    }

    return qb.getMany();
  }

  create(data: DeepPartial<Transaction>): Transaction {
    return this.repo.create(data);
  }

  save(tx: Transaction): Promise<Transaction> {
    return this.repo.save(tx);
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }
}
```

- [ ] **Step 6: Hacer que `TransactionsService` use el repositorio**

En `src/goals/transaction/transactions.service.ts`:

1. Sustituye `@InjectRepository(Transaction) private readonly txRepo` por `private readonly transactions: TransactionRepository`.
2. Sustituye el cuerpo de `list()` por:

```ts
  async list(user: User, goalUuid?: string): Promise<Transaction[]> {
    const rows = await this.transactions.findByUserWithGoal(user.id, goalUuid);
    return rows.map((tx) => ({ ...tx, goalUuid: tx.goal.uuid }));
  }
```

3. En `deleteOne()`: `this.txRepo.findOne({ where: { uuid } })` → `this.transactions.findByUuid(uuid)`, y `this.txRepo.softDelete({ id: tx.id })` → `this.transactions.softDelete(tx.id)`.

**Ojo con `add()`:** ese método usa `dataSource.transaction` y los repositorios del `manager`, no el repositorio inyectado. **Déjalo como está.** `db-use-transactions` exige que todas las operaciones de una transacción pasen por el mismo `manager`; usar ahí `TransactionRepository` escribiría fuera de la transacción y dejaría la meta y el abono desincronizados si algo falla. Es la excepción correcta al patrón, así que déjala explicada en el código:

```ts
      // Dentro de dataSource.transaction se usan los repositorios del manager,
      // no TransactionRepository: escribir fuera del manager dejaria la meta y
      // el abono en transacciones distintas (db-use-transactions).
```

- [ ] **Step 7: Registrar el repositorio de transacciones**

En `src/goals/transaction/transactions.module.ts`, añade `TransactionRepository` a `providers` y a `exports`.

- [ ] **Step 8: Escribir el repositorio de gastos fijos**

```ts
// src/finance/fixed-expense/fixed-expense.repository.ts
import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DeepPartial, Repository } from "typeorm";

import { FixedExpense } from "./entities/fixed-expense.entity";

@Injectable()
export class FixedExpenseRepository {
  constructor(@InjectRepository(FixedExpense) private readonly repo: Repository<FixedExpense>) {}

  findByUuid(uuid: string): Promise<FixedExpense | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  /**
   * Gastos del usuario. Si se pasa una fecha, excluye los que ya estaban dados
   * de baja antes de ella.
   */
  findAllByUser(userId: number, activeOnOrAfter: string | null): Promise<FixedExpense[]> {
    const qb = this.repo
      .createQueryBuilder("e")
      .where("e.userId = :userId", { userId })
      .orderBy("e.createdAt", "DESC");

    if (activeOnOrAfter) {
      qb.andWhere('(e."activeTo" IS NULL OR e."activeTo" >= :date)', { date: activeOnOrAfter });
    }

    return qb.getMany();
  }

  create(data: DeepPartial<FixedExpense>): FixedExpense {
    return this.repo.create(data);
  }

  save(expense: FixedExpense): Promise<FixedExpense> {
    return this.repo.save(expense);
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }
}
```

- [ ] **Step 9: Hacer que `FixedExpensesService` use el repositorio**

En `src/finance/fixed-expense/fixed-expenses.service.ts`, sustituye la inyección y reescribe `list()`:

```ts
  list(user: User, includeEnded: boolean): Promise<FixedExpense[]> {
    return this.expenses.findAllByUser(
      user.id,
      includeEnded ? null : monthStart(currentMonthKey(user.timezone)),
    );
  }
```

Cambia el resto de usos igual que en metas. Fíjate en el reparto: la decisión de **qué** excluir se queda en el servicio, porque es negocio; el **cómo** consultarlo se va al repositorio.

- [ ] **Step 10: Repositorio e integración de ingresos**

```ts
// src/finance/income/income.repository.ts
import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { DeepPartial, Repository } from "typeorm";

import { Income } from "./entities/income.entity";

@Injectable()
export class IncomeRepository {
  constructor(@InjectRepository(Income) private readonly repo: Repository<Income>) {}

  findByUuid(uuid: string): Promise<Income | null> {
    return this.repo.findOne({ where: { uuid } });
  }

  /**
   * Ingresos del usuario. Si se pasa una fecha, excluye los que ya estaban
   * dados de baja antes de ella.
   */
  findAllByUser(userId: number, activeOnOrAfter: string | null): Promise<Income[]> {
    const qb = this.repo
      .createQueryBuilder("i")
      .where("i.userId = :userId", { userId })
      .orderBy("i.createdAt", "DESC");

    if (activeOnOrAfter) {
      qb.andWhere('(i."activeTo" IS NULL OR i."activeTo" >= :date)', { date: activeOnOrAfter });
    }

    return qb.getMany();
  }

  create(data: DeepPartial<Income>): Income {
    return this.repo.create(data);
  }

  save(income: Income): Promise<Income> {
    return this.repo.save(income);
  }

  async softDelete(id: number): Promise<void> {
    await this.repo.softDelete({ id });
  }
}
```

Intégralo igual en `src/finance/income/incomes.service.ts` y regístralo en `src/finance/income/incomes.module.ts`.

- [ ] **Step 10b: Sacar el ORM también de los servicios de estado mensual**

`month-expense-status.service.ts` y `month-income-status.service.ts` también inyectan `@InjectRepository(...)`, así que entran en el alcance de la regla. Sin esto, la verificación del paso 13 falla.

Añade a `src/finance/expense-month/expense-month.repository.ts`, dentro de la clase:

```ts
  /** Fila de estado de un gasto en un mes, si existe. */
  findStatusRow(expenseId: number, monthKey: string): Promise<MonthExpenseStatusEntity | null> {
    return this.statusRepo.findOne({ where: { expenseId, monthKey } });
  }

  create(data: DeepPartial<MonthExpenseStatusEntity>): MonthExpenseStatusEntity {
    return this.statusRepo.create(data);
  }

  saveStatus(row: MonthExpenseStatusEntity): Promise<MonthExpenseStatusEntity> {
    return this.statusRepo.save(row);
  }
```

lo que obliga a inyectar también el repositorio de TypeORM en ese repositorio propio:

```ts
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(MonthExpenseStatusEntity)
    private readonly statusRepo: Repository<MonthExpenseStatusEntity>,
  ) {}
```

con los imports de `InjectRepository`, `Repository`, `DeepPartial` y la entidad.

Después, en `src/finance/expense-month/month-expense-status.service.ts`, sustituye las dos inyecciones de TypeORM por:

```ts
  constructor(
    private readonly months: ExpenseMonthRepository,
    private readonly expenses: FixedExpenseRepository,
    private readonly events: EventEmitter2,
  ) {}
```

y cambia los usos dentro de `set()`: `this.expensesRepo.findOne({ where: { uuid: expenseUuid } })` → `this.expenses.findByUuid(expenseUuid)`; `this.repo.findOne({ where: { expenseId: expense.id, monthKey } })` → `this.months.findStatusRow(expense.id, monthKey)`; `this.repo.create(...)` → `this.months.create(...)`; `this.repo.save(row)` → `this.months.saveStatus(row)`.

Para que `FixedExpenseRepository` esté disponible, en `src/finance/expense-month/month-expense-status.module.ts` añade `FixedExpensesModule` a `imports`.

Haz exactamente lo mismo en el lado de ingresos: `findStatusRow(incomeId, monthKey)`, `create`, `saveStatus` en `IncomeMonthRepository`; `IncomeRepository` inyectado en `MonthIncomeStatusService`; e `IncomesModule` en los `imports` de `MonthIncomeStatusModule`.

Actualiza también el mock del spec de la tarea 16: pasa de `getRepositoryToken(MonthExpenseStatusEntity)` y `getRepositoryToken(FixedExpense)` a `ExpenseMonthRepository` (con `findStatusRow`, `create`, `saveStatus`, `findPlan`, `findMonthTotals`) y `FixedExpenseRepository` (con `findByUuid`).

- [ ] **Step 11: Actualizar los tests para mockear el repositorio propio**

Los specs de las tareas 10, 11, 14 y 15 mockean `getRepositoryToken(Entidad)`. Ahora deben mockear el repositorio propio, que es más simple y es justo la ganancia que busca la regla. En `src/finance/fixed-expense/fixed-expenses.service.spec.ts`, sustituye el provider por:

```ts
        {
          provide: FixedExpenseRepository,
          useValue: repo,
        },
```

con el mock redefinido así:

```ts
    repo = {
      findByUuid: jest.fn().mockResolvedValue(null),
      findAllByUser: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockImplementation((v: unknown) => v),
      save: jest.fn().mockImplementation((v: unknown) => Promise.resolve(v)),
      softDelete: jest.fn().mockResolvedValue(undefined),
    };
```

Y sustituye el `describe("list")` completo, que ya no inspecciona un query builder sino la llamada al repositorio:

```ts
  describe("list", () => {
    it("excluye por defecto los gastos ya dados de baja", async () => {
      jest.useFakeTimers().setSystemTime(new Date("2026-04-15T12:00:00Z"));

      await service.list(user, false);

      expect(repo.findAllByUser).toHaveBeenCalledWith(7, "2026-04-01");

      jest.useRealTimers();
    });

    it("los incluye cuando se pide includeEnded", async () => {
      await service.list(user, true);

      expect(repo.findAllByUser).toHaveBeenCalledWith(7, null);
    });
  });
```

En los tests de `end()`, cambia `repo.findOne.mockResolvedValue(...)` por `repo.findByUuid.mockResolvedValue(...)`.

Haz el equivalente en los specs de metas, transacciones e ingresos. **Respeta `di-liskov-substitution`**: el mock devuelve la misma forma que el real — `findByUuid` devuelve la entidad o `null`, nunca `undefined`.

- [ ] **Step 12: Verificar**

```bash
yarn build
yarn test
yarn test:e2e
```

Esperado: todo verde.

- [ ] **Step 13: Comprobar que ningún servicio toca el ORM directamente**

```bash
grep -rn "InjectRepository\|createQueryBuilder" src --include=*.service.ts
```

Esperado: **ninguna coincidencia**. Si aparece un servicio, le falta su repositorio. La excepción de `transactions.service.ts` (paso 6) usa `dataSource.transaction` y `m.getRepository(...)`, que no coincide con ninguno de los dos patrones del grep.

```bash
grep -rln "InjectRepository\|DataSource" src --include=*.repository.ts
```

Esperado: seis archivos — los cuatro de esta tarea más los dos del plan mensual (tareas 17 y 18), que usan `DataSource` porque su query es SQL crudo.

- [ ] **Step 14: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

Sin commitear.

---

### Task 38: Repositorios para historial y analíticas

Esta tarea salió de la verificación de la Task 30, que reveló un error en mi propia expectativa: su paso 13 daba por hecho que ningún servicio quedaría tocando el ORM, pero la Task 30 solo convertía seis. De los diez restantes, **cuatro tienen consultas complejas de verdad** y son el caso exacto que describe `arch-use-repository-pattern`:

| Servicio | Qué consulta compleja tiene dentro |
|---|---|
| `src/goals/history/history-goals.service.ts` | Paginación por cursor con `createQueryBuilder` |
| `src/finance/history/history-finance.service.ts` | Idem |
| `src/goals/analytics/analytics-goals.service.ts` | `createQueryBuilder` + un `dataSource.query` de upsert |
| `src/finance/analytics/analytics-finance.service.ts` | `dataSource.query` de upsert con deltas |

**Los que quedan fuera, y por qué.** `users` (26 líneas), `users-config` (37) y `push-notifications` (136, sin una sola consulta compleja) hacen CRUD simple: la regla apunta a encapsular consultas complejas, no a envolver cada `findOne` en una capa. `auth` es core y su complejidad es de tokens, no de SQL. `achievements` y `user-achievements` están fuera del alcance de todo el plan.

**Reglas:** `arch-use-repository-pattern` (HIGH), `perf-optimize-database`.

**Files:**
- Create: `src/goals/history/history-goals.repository.ts`, `src/finance/history/history-finance.repository.ts`, `src/goals/analytics/analytics-goals.repository.ts`, `src/finance/analytics/analytics-finance.repository.ts`
- Modify: los cuatro servicios y sus cuatro módulos

**Interfaces:**
- Consumes: las entidades y los enums que ya usan esos servicios.
- Produces: cuatro repositorios, cada uno registrado en `providers` de su módulo. Los servicios dejan de inyectar `Repository<T>` y `DataSource`.

- [ ] **Step 1: Leer la regla y los cuatro servicios**

```bash
cat nestjs-best-practices/rules/arch-use-repository-pattern.md
```

Lee los cuatro servicios enteros y anota, para cada uno, qué métodos tienen lógica de negocio y qué métodos son puro acceso a datos. La frontera del refactor es esa: **lo que construye SQL baja al repositorio; lo que decide algo se queda en el servicio.**

- [ ] **Step 2: Mover la paginación por cursor a su repositorio**

Para cada uno de los dos servicios de historial, crea su repositorio con los métodos que hoy construyen la query. El nombre del método describe el dominio, no el ORM: `findPage(userId, filter, pagination)`, no `buildQuery`. El servicio se queda decidiendo cómo se codifica el cursor y cómo se arma la `Connection`, que es lógica de presentación del contrato GraphQL, no de base de datos.

- [ ] **Step 3: Mover el SQL de las analíticas a su repositorio**

Para los dos servicios de analíticas, los `dataSource.query` con sus upserts bajan al repositorio. `AnalyticsFinanceService` se queda con `forMonth()` y `forRange()`, que son las que deciden qué es `planned` y cómo se dobla el desglose por categoría — eso es negocio y no se mueve.

Ojo: `AnalyticsFinanceService` ya inyecta `ExpenseMonthRepository` e `IncomeMonthRepository`. **Se quedan**, solo se le añade el suyo.

- [ ] **Step 4: Registrar los cuatro repositorios**

Cada uno a los `providers` de su módulo. Ninguno necesita exportarse: solo los usa su propio servicio.

- [ ] **Step 5: Verificar que no se perdió comportamiento**

```bash
yarn build
```

Y con el servidor arriba, comprobar que las cuatro superficies siguen respondiendo igual que antes del refactor: `goalsHistory` y `financeHistory` con paginación (pide dos páginas y comprueba que el cursor avanza y no repite), `goalsAnalytics` y `financeAnalytics` con los números del mes, y `rebuildGoalsAnalytics` / `rebuildFinanceAnalytics` sin error.

- [ ] **Step 6: Comprobar el estado final del patrón**

```bash
grep -rln "InjectRepository\|createQueryBuilder\|dataSource.query" src --include=*.service.ts
```

Esperado: **exactamente cinco archivos** — `achievements`, `user-achievements`, `core/auth`, `core/users`, `core/users-config` y `push-notifications`, que son los que esta tarea deja fuera a propósito. Ni uno de `goals/` ni de `finance/`.

- [ ] **Step 7: Punto de control**

```bash
git status --short
```

Sin commitear.

---

### Task 31: Filtro global de excepciones

**Reglas:** `error-use-exception-filters` (HIGH), `error-throw-http-exceptions` (HIGH), `security-sanitize-output` (HIGH).

No hay ningún `@Catch()` en el proyecto y `main.ts` no llama a `useGlobalFilters`. Lo único que existe es el `formatError` de Apollo en `app.module.ts`, que aplana el mensaje pero no loguea el stack ni distingue los errores del ORM. Consecuencia concreta: un `QueryFailedError` por índice único duplicado llega al cliente como error interno genérico y sin log útil — y registrarse con un correo ya usado es exactamente ese caso.

**Files:**
- Create: `src/common/filters/query-failed.filter.ts`, `src/common/filters/all-exceptions.filter.ts`
- Modify: `src/app.module.ts`
- Test: `src/common/filters/query-failed.filter.spec.ts`

**Interfaces:**
- Consumes: nada.
- Produces: dos filtros registrados vía `APP_FILTER`. `QueryFailedFilter` traduce la violación de restricción única a `ConflictException`; `AllExceptionsFilter` loguea con stack y devuelve un mensaje genérico para lo no contemplado.

- [ ] **Step 1: Leer las reglas**

```bash
cat nestjs-best-practices/rules/error-use-exception-filters.md
cat nestjs-best-practices/rules/security-sanitize-output.md
```

- [ ] **Step 2: Escribir el test que falla**

```ts
// src/common/filters/query-failed.filter.spec.ts
import { ArgumentsHost, ConflictException } from "@nestjs/common";
import { QueryFailedError } from "typeorm";

import { QueryFailedFilter } from "./query-failed.filter";

const host = {} as ArgumentsHost;

describe("QueryFailedFilter", () => {
  const filter = new QueryFailedFilter();

  it("traduce la violacion de restriccion unica a conflicto", () => {
    const error = new QueryFailedError("INSERT ...", [], {
      code: "23505",
      detail: 'Key ("email")=(a@b.com) already exists.',
    } as never);

    const result = filter.catch(error, host);

    expect(result).toBeInstanceOf(ConflictException);
  });

  it("no filtra el SQL ni el detalle crudo al cliente", () => {
    const error = new QueryFailedError("INSERT INTO users (passwordHash) VALUES ...", [], {
      code: "23505",
      detail: 'Key ("email")=(secreto@b.com) already exists.',
    } as never);

    const result = filter.catch(error, host);

    expect(result.message).not.toContain("INSERT");
    expect(result.message).not.toContain("secreto@b.com");
    expect(result.message).not.toContain("passwordHash");
  });

  it("devuelve el error tal cual si no es una violacion de unicidad", () => {
    const error = new QueryFailedError("SELECT ...", [], { code: "42703" } as never);

    const result = filter.catch(error, host);

    expect(result).toBe(error);
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

```bash
yarn test src/common/filters/query-failed.filter.spec.ts
```

Esperado: FAIL, `Cannot find module './query-failed.filter'`.

- [ ] **Step 4: Escribir el filtro del ORM**

```ts
// src/common/filters/query-failed.filter.ts
import { ArgumentsHost, Catch, ConflictException } from "@nestjs/common";
import { GqlExceptionFilter } from "@nestjs/graphql";
import { QueryFailedError } from "typeorm";

/** Codigo de Postgres para violacion de restriccion unica. */
const UNIQUE_VIOLATION = "23505";

/**
 * Traduce los errores del ORM a excepciones de dominio: un duplicado es un
 * conflicto del cliente, no un fallo del servidor.
 *
 * Nunca se refleja el SQL ni el `detail` de Postgres, que llevan valores del
 * usuario y nombres de columna (security-sanitize-output).
 */
@Catch(QueryFailedError)
export class QueryFailedFilter implements GqlExceptionFilter {
  catch(exception: QueryFailedError, _host: ArgumentsHost): Error {
    const code = (exception.driverError as { code?: string } | undefined)?.code;

    if (code === UNIQUE_VIOLATION) {
      return new ConflictException("El registro ya existe");
    }

    return exception;
  }
}
```

Nota: en GraphQL un `GqlExceptionFilter` **devuelve** el error en vez de escribir una respuesta HTTP; Apollo lo serializa. Por eso `catch` retorna en lugar de usar `response.status()`.

- [ ] **Step 5: Escribir el filtro de último recurso**

```ts
// src/common/filters/all-exceptions.filter.ts
import {
  ArgumentsHost,
  Catch,
  HttpException,
  InternalServerErrorException,
  Logger,
} from "@nestjs/common";
import { GqlExceptionFilter } from "@nestjs/graphql";

/**
 * Red de seguridad: lo que no sea una HttpException se loguea con su stack y se
 * devuelve como error interno generico, sin detalles.
 */
@Catch()
export class AllExceptionsFilter implements GqlExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, _host: ArgumentsHost): Error {
    if (exception instanceof HttpException) {
      return exception;
    }

    this.logger.error(
      exception instanceof Error ? exception.message : "excepcion no identificada",
      exception instanceof Error ? exception.stack : undefined,
    );

    return new InternalServerErrorException("Ocurrio un error inesperado");
  }
}
```

- [ ] **Step 6: Registrarlos globalmente**

En `src/app.module.ts`, en el array `providers`, junto al guard que ya está:

```ts
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_FILTER, useClass: QueryFailedFilter },
```

con los imports:

```ts
import { APP_FILTER, APP_GUARD } from "@nestjs/core";

import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { QueryFailedFilter } from "./common/filters/query-failed.filter";
```

**El orden importa:** Nest aplica los filtros del array de derecha a izquierda, así que el más específico va **después**. `QueryFailedFilter` detrás de `AllExceptionsFilter`, no delante.

- [ ] **Step 7: Correr los tests y verificar que pasan**

```bash
yarn test src/common/filters
```

Esperado: PASS, 3 tests.

- [ ] **Step 8: Verificar de punta a punta**

```bash
yarn start:dev
```

Registra un usuario y vuelve a registrarlo con el mismo correo:

```graphql
mutation { register(input: { email: "duplicado@test.com", password: "password123", firstName: "Dup" }) { accessToken } }
```

Esperado la segunda vez: un error con `extensions.code` de conflicto y mensaje legible. Comprueba que la respuesta **no** contiene el SQL, ni el nombre del índice, ni el correo. Y mira el log del servidor: debe haber una línea con el stack.

- [ ] **Step 9: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

Sin commitear.

---

### Task 32: Apagado ordenado y red de seguridad para errores async

**Reglas:** `devops-graceful-shutdown` (LOW-MEDIUM), `error-handle-async-errors` (HIGH), `perf-async-hooks` (HIGH), `devops-use-logging` (LOW-MEDIUM).

`main.ts` no llama a `enableShutdownHooks()`: al reiniciar el proceso se corta la conexión a Postgres en seco y las peticiones en vuelo se pierden. Y no hay red de seguridad para promesas sin manejar — con los crons y los listeners que añade esta entrega, un `.catch()` olvidado tumbaría el proceso sin dejar rastro.

**Files:**
- Modify: `src/main.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `main.ts` con `enableShutdownHooks()`, manejadores de `unhandledRejection` y `uncaughtException`, y sin `console.log`.

- [ ] **Step 1: Leer las reglas**

```bash
cat nestjs-best-practices/rules/devops-graceful-shutdown.md
cat nestjs-best-practices/rules/error-handle-async-errors.md
```

- [ ] **Step 2: Añadir la red de seguridad y el apagado ordenado**

En `src/main.ts`, justo después de `const config = app.get(ConfigService);`:

```ts
  // Cierra la conexion a la base y los crons cuando llega SIGTERM/SIGINT, en
  // vez de cortarlos en seco (devops-graceful-shutdown).
  app.enableShutdownHooks();

  const logger = new Logger("bootstrap");

  // Nest captura los errores de los resolvers, NO los del trabajo en segundo
  // plano. Sin esto, una promesa sin manejar en un cron o un listener tumba el
  // proceso sin dejar rastro (error-handle-async-errors).
  process.on("unhandledRejection", (reason) => {
    logger.error(
      "promesa sin manejar",
      reason instanceof Error ? reason.stack : String(reason),
    );
  });

  process.on("uncaughtException", (error: Error) => {
    logger.error("excepcion no capturada", error.stack);
    // Un estado corrupto no se repara en caliente: se cierra ordenado y que el
    // supervisor reinicie.
    void app.close().finally(() => process.exit(1));
  });
```

Cambia el import de `@nestjs/common` para incluir `Logger`:

```ts
import { Logger, ValidationPipe } from "@nestjs/common";
```

- [ ] **Step 3: Quitar el `console.log` final**

`devops-use-logging` prohíbe `console.log`. En `src/main.ts`, sustituye:

```ts
  // eslint-disable-next-line no-console
  console.log(`metasapp-be listening on http://localhost:${port}/graphql`);
```

por:

```ts
  logger.log(`goals-backend escuchando en http://localhost:${port}/graphql`);
```

- [ ] **Step 4: Comprobar que no queda ningún `console`**

```bash
grep -rn "console\.log\|console\.error\|console\.warn" src
```

Esperado: solo los de `src/database/seeds/*.ts`, que son scripts de CLI y ahí `console` es lo correcto. Si aparece alguno en `src/goals`, `src/finance`, `src/core`, `src/common` o `src/push-notifications`, sustitúyelo por `Logger`.

- [ ] **Step 5: Verificar el apagado ordenado**

```bash
yarn start:dev
```

Espera el arranque y corta con `Ctrl+C`. Esperado: el log muestra el cierre de Nest antes de que el proceso termine, no un corte abrupto.

- [ ] **Step 6: Verificación final del plan completo**

```bash
yarn lint
yarn build
yarn test
yarn test:e2e
```

Esperado: los cuatro en verde.

```bash
yarn migrations:generate src/database/migrations/Deriva
```

Esperado: `No changes in database schema were found`. Si genera un archivo, bórralo y arregla la entidad culpable.

Repasa la tabla "Reglas NestJS: qué lee cada tarea" y confirma que no queda incumplida ninguna regla `arch-*`, `di-*`, `error-*`, `security-*` ni `perf-*`. Las dos deudas conscientes que quedan anotadas son `micro-use-health-checks` (llega con el despliegue) y `perf-use-caching` (solo si el `planned` del mes en curso da problemas de latencia).

- [ ] **Step 7: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

Sin commitear. Aquí acaba la implementación del backend: el schema queda listo para generar los tipos del app.

---

## Fase 10 — Migraciones por entidad

### Task 39: Partir `InitSchema` en una migración por tabla

**Corrige un error de este plan.** El plan mandaba regenerar un `InitSchema` monolítico. La convención del autor —visible en `trainme/backend/src/database/migrations`— es **una migración por tabla**, y es la correcta: con una monolítica no se puede revertir una tabla sin tirar el esquema entero, el historial no cuenta cómo evolucionó el modelo, y en producción cualquier cambio obliga a reescribir un archivo ya ejecutado. Ver §12 del spec.

**Reglas:** `db-use-migrations`.

**Files:**
- Delete: `src/database/migrations/1790062888077-InitSchema.ts`
- Create: 17 migraciones, en el orden de dependencias de abajo

**Formato, copiado de `trainme`:**

```ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class addUsers1674046542139 implements MigrationInterface {
  name = 'addUsers1674046542139';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "users" (...)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "users"`);
  }
}
```

Archivo `<timestamp>-<snake_case>.ts`; clase en camelCase + el mismo timestamp; `name` idéntico a la clase. Cada migración lleva **su tabla, sus índices y sus FKs** hacia tablas ya creadas, y su `down()` las revierte en orden inverso.

**Orden, que es lo que hace que las FKs encuentren sus tablas:**

| # | Migración | FKs que crea |
|---|---|---|
| 1 | `create_extensions` | — (`citext`, `pgcrypto`; TypeORM no las genera) |
| 2 | `add_users` | — |
| 3 | `add_achievements` | — |
| 4 | `add_users_config` | → `users` |
| 5 | `add_refresh_tokens` | → `users` |
| 6 | `add_push_tokens` | → `users` |
| 7 | `add_goals` | → `users` |
| 8 | `add_transactions` | → `users`, → `goals` |
| 9 | `add_fixed_expenses` | → `users` |
| 10 | `add_month_expense_status` | → `fixed_expenses` |
| 11 | `add_incomes` | → `users` |
| 12 | `add_month_income_status` | → `incomes` |
| 13 | `add_history_goals` | — |
| 14 | `add_history_finance` | — |
| 15 | `add_analytics_goals` | — |
| 16 | `add_analytics_finance` | — |
| 17 | `add_user_achievements` | → `achievements` |

**La verificación que lo demuestra:** recrear la base desde cero con las 17 y comprobar que (a) `migrations:generate` no detecta deriva, y (b) **los 13 e2e siguen pasando**. Si el esquema resultante fuera distinto al del monolito, los e2e lo notarían.

---

## Fase 9 — Tests

Esta fase existe porque los tests se aplazaron. Ahora se escriben todos de golpe, contra código que ya funciona (verificado a mano en cada tarea). El orden va de lo que más riesgo cubre a lo que menos, para que si hay que parar a mitad, lo parado sea lo barato.

**De dónde sale cada test:** el código ya está escrito en los bloques de test de las tareas 2, 10, 11, 12, 14, 15, 16, 19, 21, 22, 23, 25, 26, 27, 29, 30 y 31 de este mismo plan. No lo reinventes: recupéralo de ahí. Lo único que puede haber cambiado es un nombre de método o una firma que se decidió durante la implementación — ajústalo a lo que el código hace hoy, no al revés, salvo que el test revele un bug (en cuyo caso el bug se arregla).

**Tarea preliminar obligatoria:** el spec `src/auth/services/auth.service.spec.ts` está obsoleto. `AuthService.register` llama a `configs.createDefault(u, tx)` pasando el `EntityManager` de la transacción — correcto y deliberado, lo exige `db-use-transactions` — pero la aserción del test espera un solo argumento. Se corrige añadiendo el segundo:

```ts
    expect(usersConfigService.createDefault).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, email: "a@b.c", uuid: expect.any(String) }),
      // El manager de la transaccion se propaga a proposito: users_config debe
      // escribirse dentro de la misma transaccion que el usuario.
      expect.objectContaining({ getRepository: expect.any(Function) }),
    );
```

### Task 33: Tests de la aritmética de meses y vigencia

**Reglas:** `test-use-testing-module`.

El más importante de todos y el primero: todo el módulo de Finanzas descansa en estas ocho funciones, y sus errores de borde (fin de mes, año bisiesto, cambio de año, medianoche en otra zona) son invisibles a simple vista.

**Files:**
- Create: `src/common/utils/month-window.util.spec.ts`

- [ ] **Step 1: Recuperar el test de la tarea 2 del plan**

El bloque completo está en el Step 1 de la Task 2. Son 20 tests sobre `monthStart`, `monthEnd`, `isMonthKey`, `isActiveInMonth`, `currentMonthKey`, `currentHourInZone`, `currentDayInZone` y `previousMonthKey`.

- [ ] **Step 2: Añadir los dos tests de `nextMonthKey`**

Esa función se añadió en la Task 21 y su test está en el Step 5 de esa tarea. Acuérdate de incluir `nextMonthKey` en el import del spec.

- [ ] **Step 3: Correr y verificar**

```bash
yarn test src/common/utils/month-window.util.spec.ts
```

Esperado: PASS, 22 tests. **Si alguno falla, es un bug real en la implementación**, no en el test: la implementación se verificó a mano pero a mano no se cubren todos los bordes. Arregla `month-window.util.ts` y vuelve a correr.

- [ ] **Step 4: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

### Task 34: Tests de las reglas de Finanzas

**Reglas:** `test-use-testing-module`, `di-liskov-substitution`.

**Files:**
- Create: `src/finance/fixed-expense/fixed-expenses.service.spec.ts`, `src/finance/income/incomes.service.spec.ts`, `src/finance/expense-month/month-expense-status.service.spec.ts`, `src/finance/analytics/analytics-finance.service.spec.ts`

- [ ] **Step 1: Recuperar los cuatro bloques de test**

- Gastos: Step 1 de la Task 14, **con las modificaciones del Step 11 de la Task 30** (mockea `FixedExpenseRepository`, no `getRepositoryToken`, y `findByUuid` en vez de `findOne`).
- Ingresos: Step 1 de la Task 15, con la misma adaptación al repositorio.
- Estado mensual: Step 1 de la Task 16, **con las modificaciones del Step 4 de la Task 17** (`amount` es `number`, no `"500.00"`) **y del Step 10b de la Task 30** (mockea `ExpenseMonthRepository` y `FixedExpenseRepository`).
- Analíticas: Step 2 de la Task 21.

- [ ] **Step 2: Correr y verificar**

```bash
yarn test src/finance
```

Esperado: PASS. Los tests que más importan son los de la Task 16 — el congelado del monto — y los de la Task 21 — que `planned` deja fuera lo omitido.

**Respeta `di-liskov-substitution`:** cada mock devuelve la misma forma que el repositorio real. `findByUuid` devuelve la entidad o `null`, nunca `undefined`.

- [ ] **Step 3: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

### Task 35: Tests del módulo Metas

**Files:**
- Create: `src/goals/transaction/transactions.service.spec.ts`, `src/goals/history/history-goals.listener.spec.ts`, `src/finance/history/history-finance.listener.spec.ts`

- [ ] **Step 1: Recuperar los bloques**

- Transacciones: Step 1 de la Task 10 (con el ajuste del Step 5 de esa misma tarea, el del query builder) más los tres tests de `completedAt` del Step 1 de la Task 11, más la adaptación al repositorio del Step 11 de la Task 30.
- Historial de Metas: Step 2 de la Task 12.
- Historial de Finanzas: Step 2 de la Task 19.

- [ ] **Step 2: Correr y verificar**

```bash
yarn test src/goals src/finance/history
```

Esperado: PASS.

- [ ] **Step 3: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

### Task 36: Tests de push, core, filtros y límites de módulo

**Files:**
- Create: `src/push-notifications/push-notifications.service.spec.ts`, `src/push-notifications/push-notifications.listener.spec.ts`, `src/push-notifications/push-reminders.service.spec.ts`, `src/common/filters/query-failed.filter.spec.ts`, `src/module-boundaries.spec.ts`
- Modify: `src/auth/services/auth.service.spec.ts` (la corrección preliminar de arriba, más los tests de timezone del Step 1 de la Task 22 y los de `logout`/`changePassword` del Step 1 de la Task 29)

- [ ] **Step 1: Recuperar los bloques**

- Servicio de push: Step 2 de la Task 23 (6 tests, incluido el borrado de tokens muertos).
- Listener de push: Step 1 de la Task 25.
- Crons: Step 2 de la Task 26 (los de zona horaria son los que importan).
- Filtro del ORM: Step 2 de la Task 31.
- Límites de módulo: Step 1 de la Task 7, **con la actualización del Step 6 de la Task 23** (AppModule importa cuatro módulos, no tres) y **los dos tests de tablas del Step 6 de la Task 20**.
- Auth: la corrección preliminar más los cuatro tests nuevos.

- [ ] **Step 2: Correr la suite completa**

```bash
yarn test
```

Esperado: todo verde. Si el guardia de límites de módulo falla, **no relajes el test**: es que la reestructura dejó un acoplamiento y hay que quitarlo.

- [ ] **Step 3: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

### Task 37: e2e de los criterios de aceptación

**Reglas:** `test-e2e-supertest`.

**Files:**
- Create: `test/integration.e2e-spec.ts`
- Modify: `test/smoke.e2e-spec.ts`

- [ ] **Step 1: Arreglar el smoke test**

Usa los nombres viejos de operación. Aplica lo del Step 1 de la Task 27:

```bash
sed -i 's|addTransaction|createGoalTransaction|g; s|historyGoals|goalsHistory|g; s|analyticsGoals|goalsAnalytics|g; s|AddTransactionInput|CreateGoalTransactionInput|g' test/smoke.e2e-spec.ts
```

Después revísalo a mano: las aserciones sobre `deleteGoal` devolviendo `true` ahora reciben `{ status: "ok" }`.

- [ ] **Step 2: Escribir el e2e de integración**

El bloque completo está en el Step 2 de la Task 27. Recuerda que las aserciones de analíticas comparan **números**, no cadenas: los campos son `@Field(() => Float)`.

- [ ] **Step 3: Correr con base limpia**

```bash
psql -U postgres -h localhost -d goalslocal -c "TRUNCATE users CASCADE;"
yarn seed:achievements
yarn test:e2e
```

Esperado: PASS. Este test es el que demuestra los criterios de aceptación §14.2 a §14.10 del spec — sobre todo el §14.5 (el monto de marzo no se reescribe) y el §14.6 (la baja no borra el pasado).

- [ ] **Step 4: Verificación final del plan completo**

```bash
yarn lint
yarn build
yarn test
yarn test:e2e
```

Esperado: los cuatro en verde. Con esto el backend queda cerrado.

- [ ] **Step 5: Punto de control**

```bash
npx prettier --write <solo los archivos que tocaste en esta tarea>
git status --short
```

Sin commitear.

