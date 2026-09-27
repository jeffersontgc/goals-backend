# GoalsPay — Integración App ↔ Backend al 100% (Design Spec)

- **Fecha**: 2026-09-21
- **Autor**: Jefferson + Claude
- **Estado**: Pendiente de review del usuario
- **App**: `goalspay/app` (Expo SDK 54, RN 0.81, React 19, hoy 100% local)
- **Backend**: `goalspay/backend` (NestJS 11 + GraphQL code-first + PostgreSQL + TypeORM)
- **Plataforma**: Android (iOS a futuro)
- **Sustituye a**: `2026-05-20-mobile-backend-integration-design.md` (nunca implementado; sus rutas y decisiones quedaron obsoletas)

---

## 1. Objetivo

Conectar la app móvil al backend GraphQL como fuente de verdad, eliminando la persistencia local de dominio. En el camino, corregir los huecos del modelo del backend que hoy impiden esa conexión y reestructurar backend y app en **dos módulos de dominio independientes** — Metas y Finanzas — que es como la app ya se presenta al usuario (el selector de modo).

La base de datos no está en producción, así que el esquema se puede rehacer desde cero. Pero **una migración por entidad**, nunca una monolítica: es la convención del repo `trainme` del mismo autor y es la correcta. Ver §12.

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Separación de dominios | Dos módulos independientes (Metas / Finanzas) en backend y app, con operaciones GraphQL propias y sin dependencias cruzadas |
| Cliente GraphQL | Apollo Client + `@graphql-codegen`, **con el patrón de `trainme`**: hooks generados, documentos `.graphql` por feature, tipos derivados del schema generado. Ver §7.8 |
| Caché | **Ninguna.** `fetchPolicy: 'no-cache'`, igual que `trainme`. El app no funciona sin conexión, ni para leer |
| Estado global | **Ninguno. Zustand se elimina del proyecto.** Lo de sesión va en un contexto de React; lo efímero en `useState` |
| Escrituras | Mutación → comprobar resultado → `refetch()`. Sin optimismo, porque no hay caché que revertir |
| Tokens | `expo-secure-store` |
| Login | Puerta de autenticación obligatoria antes de la app |
| Datos locales al primer login | Se borran (con confirmación si hay datos) |
| Identificadores | `id` → `uuid` en toda la app |
| Enums | La app pasa a MAYÚSCULAS, igual que el backend |
| Gastos/ingresos | Plantilla recurrente + estado por mes, con vigencia `activeFrom` / `activeTo` |
| Monto de meses ya marcados | Congelado en el registro mensual |
| Logros | **Fuera de alcance.** El cálculo sigue en la app; los módulos del backend quedan sin tocar y sin consumir |
| Racha | Se sigue calculando en la app desde las transacciones |
| Notificaciones | Push desde el backend vía Expo Push API (meta completada, recordatorio diario, gasto próximo). Se eliminan las locales programadas |
| Google Drive | Eliminado |
| Export/import local | Eliminado |
| Widget Android | Se mantiene funcionando, con fuente de datos nueva |
| Migraciones | **Una por entidad**, en orden de dependencias. Nunca una monolítica. Ver §12 |
| Tests | Backend: unitarios de las reglas nuevas + e2e. App: `tsc --noEmit` (no hay runner) |

## 3. Separación en dos módulos

### 3.1 Regla

Metas y Finanzas no se importan entre sí en el backend. Cada uno tiene sus entidades, servicios, resolvers, historial, analíticas y eventos. Lo compartido (autenticación, usuario, configuración, push) vive en `core` y en módulos transversales, y ninguno de los dos dominios depende del otro.

Una pantalla de la app **sí** puede leer de los dos (el Dashboard de Metas muestra el disponible del mes, que sale de Finanzas). Eso se resuelve ejecutando las operaciones de cada módulo desde la pantalla, no acoplando los módulos entre sí.

### 3.2 Backend

```
src/
├── core/
│   ├── auth/                  register, login, refreshToken, logout, changePassword
│   ├── users/                 me, updateMe
│   └── users-config/          myConfig, updateMyConfig
├── goals/                     ── MÓDULO METAS ──
│   ├── goals.module.ts        agrupador: lo único que importa AppModule
│   ├── goal/
│   ├── transaction/
│   ├── history/
│   ├── analytics/
│   └── events/goals.events.ts nombres de eventos del dominio (goals.*)
├── finance/                   ── MÓDULO FINANZAS ──
│   ├── finance.module.ts      agrupador
│   ├── fixed-expense/
│   ├── income/
│   ├── expense-month/
│   ├── income-month/
│   ├── history/
│   ├── analytics/
│   └── events/finance.events.ts (finance.*)
├── push-notifications/        escucha eventos de ambos dominios; ninguno lo conoce
├── achievements/              SE QUEDAN SIN TOCAR (fuera de alcance)
├── user-achievements/         idem
├── common/                    enums, guards, decoradores, paginación, SuccessResponse
├── config/
└── database/                  migrations + seeds
```

Los eventos se renombran con prefijo de dominio: `goal.created` → `goals.goal.created`, `expense.status.changed` → `finance.expense.status.changed`. Así el listener de un dominio nunca puede capturar por accidente un evento del otro.

### 3.3 App

Se sigue la organización de `trainme/frontend/apps/institutions`: **los documentos `.graphql` viven todos bajo `src/graphql/`, agrupados por feature**, y un único archivo generado los sirve a toda la app.

```
codegen.yml                    en la raíz del app
src/
├── graphql/
│   ├── auth/                  authMutations.graphql
│   ├── session/               sessionQueries.graphql · sessionMutations.graphql
│   ├── goals/                 goalsQueries.graphql · goalsMutations.graphql
│   ├── finance/               financeQueries.graphql · financeMutations.graphql
│   ├── push/                  pushMutations.graphql
│   └── generated/schema.ts    gitignored, lo escribe el codegen
├── lib/
│   ├── apollo.tsx             makeClient con authLink + errorLink, sin caché
│   ├── auth-storage.ts        tokens en expo-secure-store
│   └── storage.ts             las dos claves de AsyncStorage (logros, widget)
├── context/
│   └── session.tsx            SessionProvider + useSession(): me + myConfig
├── features/
│   ├── auth/                  LoginScreen, RegisterScreen, AuthGate
│   ├── goals/                 components/ · screens/   (ya existen)
│   ├── finance/               components/ · screens/   (ya existen)
│   └── settings/              components/ · screens/   (ya existen)
├── shared/                    Layout, Tabs, pickers, splash, onboarding
├── utils/                     helpers puros (se quedan)
└── widget/
```

**Un solo archivo generado, no uno por módulo.** Es lo que hace `trainme` y simplifica: el codegen no necesita saber de módulos, y los tipos compartidos (enums, escalares) no se duplican. La separación entre Metas y Finanzas ya está garantizada en el backend; en el app la dan las carpetas de documentos y de features.

**`src/store/` desaparece**, y con él la dependencia `zustand`.

## 4. Backend — cambios de modelo de datos

Todo se añade a `src/database/migrations/1779322615852-InitSchema.ts`.

### 4.1 `fixed_expenses` e `incomes` — vigencia

| Columna | Tipo | Notas |
|---|---|---|
| `activeFrom` | `date NOT NULL` | Primer día del mes desde el que aplica. Por defecto el mes actual; el formulario permite elegir otro |
| `activeTo` | `date NULL` | Baja definitiva. `NULL` = sigue vigente. Se guarda como último día del mes final |

Índices nuevos: `(userId, activeFrom)` y `(userId, activeTo)`.

El borrado (soft-delete) se mantiene para el caso "me equivoqué al crearlo": quita el ítem de todos los meses, que es lo correcto para un error. Dar de baja algo que sí existió se hace con `activeTo`.

### 4.2 `month_expense_status` y `month_income_status` — monto congelado

| Columna | Tipo | Notas |
|---|---|---|
| `amount` | `numeric(14,2) NOT NULL` | Monto vigente en el instante en que se fijó el estado |

Al marcar pagado / recibido / omitido se copia el monto de la plantilla. Los meses sin marcar usan el monto vigente de la plantilla. Así, subir la renta en junio no reescribe lo que se pagó en marzo.

### 4.3 Correlación de identificadores

| Tabla / tipo | Cambio |
|---|---|
| `Transaction` (tipo GraphQL) | Expone `goalUuid: ID!`, poblado por el servicio, que ya hace el join |
| `history_goals` | Columnas nuevas `goalUuid uuid NULL` y `transactionUuid uuid NULL`. Los `goalId` / `transactionId` internos dejan de exponerse en GraphQL |
| `history_finance` | Columna nueva `entityUuid uuid NULL`. El `entityId` interno deja de exponerse |

Los uuid se escriben como parte del snapshot del historial, junto a `goalName` / `entityName`, para que el feed siga siendo legible cuando la entidad ya no existe.

### 4.4 `goals`

| Columna | Tipo | Para qué |
|---|---|---|
| `completedAt` | `timestamptz NULL` | Hoy "metas completadas en marzo" se deduce de `updatedAt`: editar una meta ya completada la recuenta en otro mes. Se fija cuando la meta pasa a completada y se limpia si deja de estarlo |

Índice nuevo: `(userId, completedAt)`.

### 4.5 `users`

| Columna | Tipo | Para qué |
|---|---|---|
| `timezone` | `text NOT NULL DEFAULT 'UTC'` | Nombre IANA (`America/Guatemala`). El recordatorio diario y el corte de mes se calculan en la zona del usuario |

La app lo envía en el registro usando `expo-localization` y lo puede cambiar en Ajustes.

### 4.6 `push_tokens` — tabla nueva

| Columna | Tipo | Notas |
|---|---|---|
| `id` | `serial PK` | |
| `uuid` | `uuid UNIQUE` | |
| `userId` | `int FK → users ON DELETE CASCADE` | |
| `token` | `text UNIQUE` | `ExponentPushToken[...]` |
| `platform` | `text` | `android` \| `ios` |
| `deviceName` | `text NULL` | |
| `createdAt` | `timestamptz` | |
| `lastSeenAt` | `timestamptz` | Se refresca en cada registro |

Índice: `(userId)`.

### 4.7 Sin cambios

`users_config`, `analytics_goals`, `analytics_finance`, `refresh_tokens`, `achievements`, `user_achievements` no cambian de esquema. Lo que cambia en las analíticas es **cómo se calculan** (§6.3), no sus columnas.

## 5. Backend — superficie GraphQL

Operaciones separadas por módulo, con nombres que no se pueden confundir.

### 5.1 Core (compartido)

```graphql
type Query {
  me: User!
  myConfig: UsersConfig!
  health: String!
}

type Mutation {
  register(input: RegisterInput!): AuthPayload!
  login(input: LoginInput!): AuthPayload!
  refreshToken(refreshToken: String!): AuthPayload!
  logout: SuccessResponse!
  changePassword(input: ChangePasswordInput!): SuccessResponse!
  updateMe(input: UpdateUserInput!): User!
  updateMyConfig(input: UpdateUsersConfigInput!): UsersConfig!
  registerPushToken(input: RegisterPushTokenInput!): SuccessResponse!
  unregisterPushToken(token: String!): SuccessResponse!
}
```

`RegisterInput` gana `timezone: String` (opcional, default `UTC`). `UpdateUserInput` gana `timezone`.

### 5.2 Módulo Metas

```graphql
type Query {
  goals(filter: GoalFilter): [Goal!]!
  goal(uuid: ID!): Goal
  goalTransactions(goalUuid: ID): [Transaction!]!
  goalsHistory(filter: GoalsHistoryFilter, pagination: CursorPaginationInput): GoalsHistoryConnection!
  goalsAnalytics(yearMonth: String): AnalyticsGoals
  goalsAnalyticsRange(from: String!, to: String!): [AnalyticsGoals!]!
}

type Mutation {
  createGoal(input: CreateGoalInput!): Goal!
  updateGoal(uuid: ID!, input: UpdateGoalInput!): Goal!
  deleteGoal(uuid: ID!): SuccessResponse!
  createGoalTransaction(input: CreateGoalTransactionInput!): Transaction!
  deleteGoalTransaction(uuid: ID!): SuccessResponse!
  rebuildGoalsAnalytics(yearMonth: String!): SuccessResponse!
}
```

`Goal` gana `completedAt: DateTime`. `Transaction` gana `goalUuid: ID!`.

`goalTransactions` sin `goalUuid` devuelve **todas** las transacciones del usuario, sin paginar. Es deliberado: es lo que permite que la racha se siga calculando en la app. Si algún día ese volumen molesta, la salida es mover la racha al servidor, no paginar esta query en silencio.

### 5.3 Módulo Finanzas

```graphql
type Query {
  fixedExpenses(includeEnded: Boolean = false): [FixedExpense!]!
  incomes(includeEnded: Boolean = false): [Income!]!
  expenseMonthPlan(monthKey: String!): ExpenseMonthPlan!
  incomeMonthPlan(monthKey: String!): IncomeMonthPlan!
  financeHistory(filter: FinanceHistoryFilter, pagination: CursorPaginationInput): FinanceHistoryConnection!
  financeAnalytics(yearMonth: String): AnalyticsFinance
  financeAnalyticsRange(from: String!, to: String!): [AnalyticsFinance!]!
}

type Mutation {
  createFixedExpense(input: CreateFixedExpenseInput!): FixedExpense!
  updateFixedExpense(uuid: ID!, input: UpdateFixedExpenseInput!): FixedExpense!
  endFixedExpense(uuid: ID!, activeToMonth: String): FixedExpense!
  deleteFixedExpense(uuid: ID!): SuccessResponse!
  setExpenseMonthStatus(expenseUuid: ID!, monthKey: String!, status: ExpenseMonthStatus!): ExpenseMonthPlanItem!

  createIncome(input: CreateIncomeInput!): Income!
  updateIncome(uuid: ID!, input: UpdateIncomeInput!): Income!
  endIncome(uuid: ID!, activeToMonth: String): Income!
  deleteIncome(uuid: ID!): SuccessResponse!
  setIncomeMonthStatus(incomeUuid: ID!, monthKey: String!, status: IncomeMonthStatus!): IncomeMonthPlanItem!

  rebuildFinanceAnalytics(yearMonth: String!): SuccessResponse!
}
```

El plan del mes es la pieza central del módulo:

```graphql
type ExpenseMonthPlanItem {
  expenseUuid: ID!
  name: String!
  amount: Float!                 # congelado si ya se fijó estado; vigente si no
  dueDay: Int
  category: ExpenseCategory!
  notes: String
  notifyEnabled: Boolean!
  status: ExpenseMonthStatus!    # PENDING | PAID | SKIPPED
  paidAt: DateTime
}

type ExpenseMonthPlan {
  monthKey: String!
  items: [ExpenseMonthPlanItem!]!
}
```

`IncomeMonthPlanItem` es el espejo, con `receiveDay`, `status: IncomeMonthStatus` (`PENDING | RECEIVED | SKIPPED`) y `receivedAt`.

`FixedExpense` e `Income` ganan `activeFrom: String!` y `activeTo: String` (ambos `YYYY-MM-DD`). `CreateFixedExpenseInput` y `CreateIncomeInput` ganan `activeFrom: String` (opcional; por defecto el primer día del mes actual en la zona del usuario).

La vigencia se maneja por operaciones dedicadas, no por el update genérico: `updateFixedExpense` **no** acepta `activeFrom` ni `activeTo`. Dar de baja es `endFixedExpense(uuid, activeToMonth)` — **el argumento es un MES `YYYY-MM`, no una fecha**; el servidor lo convierte al último día de ese mes. Pasar un mes anterior a `activeFrom` es error de entrada. Reactivar algo dado de baja se hace con `endFixedExpense` y `activeToMonth` vacío — se modela como la misma operación para que solo haya un camino que toque la vigencia.

`MonthExpenseStatusEntity` y `MonthIncomeStatusEntity` **desaparecen del schema público**, igual que las queries `monthExpenseStatuses` / `monthIncomeStatuses`. Las tablas siguen existiendo como almacenamiento. Que la mutation de estado devuelva el mismo `ExpenseMonthPlanItem` que la query permite a Apollo actualizar la caché sin refetch.

### 5.4 `SuccessResponse`

```graphql
type SuccessResponse {
  status: String!        # "ok" | "noop"
  message: String
  uuid: ID
}
```

Reemplaza los `Boolean!` de `logout`, `changePassword`, los cuatro `delete*` y los dos `rebuild*Analytics`. Los `create*` / `update*` / `end*` / `set*` siguen devolviendo la entidad, para que el app pueda comprobar el resultado antes de hacer `refetch`.

El app comprueba el éxito con `res.data?.deleteGoal.status === 'ok'`, con una constante `OK` en `utils/constants`, igual que `trainme`.

### 5.5 Códigos de error que el cliente puede distinguir

El app decide qué mensaje mostrar leyendo `extensions.code`, así que el backend garantiza estos y no los deja al azar de la tabla de mapeo del driver:

| Código | Cuándo |
|---|---|
| `UNAUTHENTICATED` | Token ausente, inválido o caducado. Es el que dispara el refresh en el `errorLink` |
| `FORBIDDEN` | El recurso existe pero es de otro usuario |
| `NOT_FOUND` | El uuid no existe |
| `BAD_REQUEST` | Validación de entrada: mes mal formado, baja anterior al inicio, zona horaria inexistente |
| `CONFLICT` | Violación de restricción única |
| `INTERNAL_SERVER_ERROR` | Todo lo demás. El mensaje al cliente es genérico y el detalle solo va al log |

**Cómo se garantizan, porque no sale gratis.** La tabla `apolloPredefinedExceptions` de `@nestjs/apollo` solo mapea unos pocos estados HTTP a códigos GraphQL: el 404, el 403 y el 409 **no** están, así que un `NotFoundException` lanzado desde un service llega al cliente como `INTERNAL_SERVER_ERROR` con el mensaje correcto pero el código inútil. Eso rompería el `errorLink` del app, que decide qué mostrar por el código.

Por eso el mapeo no se delega al driver: `AllExceptionsFilter` convierte toda `HttpException` en un `GraphQLError` con el código derivado de su `getStatus()`, y `QueryFailedFilter` emite `CONFLICT` explícitamente. Un solo sitio, y cubre cualquier excepción que lance cualquier service.

### 5.6 Las dos mutations de reconstrucción están cerradas en producción

`rebuildGoalsAnalytics` y `rebuildFinanceAnalytics` reescriben los agregados de cualquier mes de cualquier usuario. Son herramientas de mantenimiento, no operaciones de usuario, y mientras no haya roles el gate es el entorno: ambas lanzan `ForbiddenException` si `NODE_ENV === "production"`. El `rebuildAnalytics` original ya lo hacía y esa protección se mantiene.

## 6. Backend — reglas de negocio

### 6.1 Qué entra en el plan de un mes

Un gasto fijo aplica al mes `M` si:

- `activeFrom <= último día de M`, y
- `activeTo IS NULL` o `activeTo >= primer día de M`, y
- `deletedAt IS NULL`.

El estado sale de `month_expense_status` por `(expenseId, monthKey)`; si no hay fila, el estado es `PENDING` y el monto es el vigente de la plantilla. Los ingresos siguen exactamente la misma regla de vigencia sobre sus propias columnas `activeFrom` / `activeTo`.

Esta regla vive en un único sitio del backend y la consumen tanto `expenseMonthPlan` como el recálculo de analíticas.

### 6.2 Fijar el estado de un mes

`setExpenseMonthStatus` inserta o actualiza la fila de `(expenseId, monthKey)`, y al crearla copia el monto vigente de la plantilla en `amount`. Fijar el mismo estado dos veces no cambia nada. `paidAt` se rellena al pasar a `PAID` y se limpia al salir de ese estado.

Rechaza con error de entrada si el mes no está dentro de la vigencia del gasto.

### 6.3 Analíticas mensuales

Se corrigen tres cosas:

1. `totalExpensesPlanned` y `totalIncomesPlanned` dejan de sumarse solo en el mes de creación. Se calculan desde la vigencia: la suma de lo que aplica a ese mes según §6.1, con el monto congelado donde exista y el vigente donde no.
2. El recálculo mensual (`@Cron('0 5 1 * *')`) pasa a recomputar también `planned`, `expensesByCategory` e `incomesByCategory`, que hoy quedan en `{}`.
3. `goalsCompleted` pasa a agrupar por `completedAt` en vez de `updatedAt`.

Los incrementos en vivo por evento se mantienen para `paid`, `skipped`, `received`, depósitos y retiros. Para `planned` no hay incremento en vivo: se recalcula al leer el mes en curso, porque depende de una ventana de fechas y no de un evento puntual.

### 6.4 Push notifications

Módulo transversal que escucha eventos de ambos dominios y envía por Expo Push API:

| Disparador | Origen | Mensaje |
|---|---|---|
| Meta completada | evento `goals.goal.completed` | "¡Meta completada! Lograste tu meta: {nombre}" |
| Recordatorio diario | cron por hora, para usuarios con `remindersEnabled` cuya `reminderTime` cae en la hora actual **de su `timezone`** | "¿Avanzaste hoy en tus metas?" |
| Gasto próximo | cron diario, gastos con `notifyEnabled` cuyo `dueDay` es hoy o mañana y están vigentes este mes | "{nombre} vence pronto" o "Tienes N gastos que vencen pronto" |

Los tokens que Expo reporta como `DeviceNotRegistered` se borran. Los envíos son fire-and-forget con `.catch()` y log; un fallo de push nunca tumba la operación de dominio.

## 7. App — arquitectura

### 7.1 Puerta de entrada

```
App.tsx
  └─ ApolloProvider
      └─ AuthGate                     lee SecureStore al montar
          ├─ sin token  → LoginScreen / RegisterScreen
          └─ con token  → bloqueo biométrico → onboarding → MainNavigator
```

El bloqueo biométrico se mantiene tal cual, incluido el re-bloqueo al volver del fondo. Se ejecuta después de la puerta de autenticación.

### 7.2 Cadena de links de Apollo

`errorLink → authLink → httpLink`

- `authLink` pone `Authorization: Bearer <accessToken>` leyendo de SecureStore.
- `errorLink`, ante `UNAUTHENTICATED`, intenta `refreshToken` **una sola vez** y reintenta la operación. Varias queries en paralelo comparten una única promesa de refresh. Si el refresh falla: se borra SecureStore, se limpia la caché y el `AuthGate` vuelve al login.
- Cualquier otro error de GraphQL se traduce a un mensaje en español por `extensions.code` y sale como Toast.

### 7.3 URL del backend

`EXPO_PUBLIC_API_URL`, con valor por defecto según plataforma: en emulador Android `http://10.0.2.2:3000/graphql`. Para dispositivo físico se pone la IP de la LAN en `.env.local`.

### 7.4 Sin caché, igual que `trainme`

Decisión del usuario: el app **no guarda copia local de los datos**. El cliente va con `fetchPolicy: 'no-cache'` y `errorPolicy: 'all'` por defecto, como `trainme/frontend/apps/institutions/lib/apollo.tsx`. No se usa `apollo3-cache-persist`.

**Lo que esto implica, dicho claro para que nadie se sorprenda después:**

- Sin conexión el app no muestra nada, ni siquiera para consultar. Es el precio aceptado.
- Cada montaje de pantalla vuelve a pedir sus datos al servidor, con su estado de carga.
- No hay datos rancios nunca.

### 7.5 Contexto de sesión, porque no hay caché

Sin caché, si cada pantalla pidiera `me` y `myConfig` por su cuenta, el tema y la moneda se recargarían en cada navegación. Se replica el patrón de `trainme`, donde el componente de referencia hace `const { user, institution } = useAuth()`:

**`SessionProvider`** ejecuta `me` y `myConfig` una vez tras la autenticación y los expone con `useSession()`. Las pantallas leen de ahí el usuario, la moneda, el tema, el modo y el idioma. Cuando Ajustes cambia algo con `updateMe` o `updateMyConfig`, el provider hace `refetch` y toda la app se entera.

Es el único sitio donde se guarda algo en memoria, y es de sesión: se pierde al cerrar la app, que es lo correcto.

### 7.6 Sin Zustand

Decisión del usuario: **se elimina Zustand del proyecto**, incluida la dependencia. Nada de estado global de dominio.

Las dos únicas cosas que necesitan sobrevivir localmente van a AsyncStorage directamente, con un helper de cuatro líneas cada una:

| Qué | Dónde | Por qué no es del servidor |
|---|---|---|
| Marca de "este logro ya lo notifiqué" | `goalspay-achievements-notified` | Los logros se calculan en el app y esto solo evita repetir el aviso |
| Blob del widget Android | `goalspay-widget-v1` | El widget se refresca con la app cerrada y no puede hacer queries autenticadas |

El estado efímero de UI (la animación del cambio de modo, el modal abierto, el texto de un filtro) se queda en `useState` de su componente, que es donde debe estar.

### 7.7 Escrituras: mutación y refetch

Sin caché no hay nada que actualizar optimistamente ni que revertir. Se sigue el flujo de `trainme`: se ejecuta la mutación, se comprueba el resultado, y se hace `refetch()` de las queries afectadas.

```tsx
const [createGoal] = useCreateGoalMutation();

const onSubmit = async (values: GoalFormValues) => {
  try {
    const res = await createGoal({ variables: { input: values } });
    if (res.data?.createGoal) {
      await refetch();
      toast.success(t('goal_created'));
    }
  } catch {
    toast.error(t('error'));
  }
};
```

Para las mutations que devuelven `SuccessResponse`, la comprobación es `res.data?.deleteGoal.status === 'ok'`. `trainme` tiene una constante `OK` en `utils/constants` para eso; se replica.

### 7.8 El patrón de consumo, copiado de `trainme`

La referencia es `trainme/frontend/apps/institutions`, en concreto `components/instructor/community/index.tsx` y sus documentos en `graphql/instructor/community/`.

**Codegen.** `codegen.yml` en la raíz del app, leyendo el SDL **desde archivo**, no por introspección — así no hace falta levantar el backend ni Postgres para generar tipos. Es la misma decisión que `trainme` documenta en su propio `codegen.yml`:

```yaml
overwrite: true
# SDL del backend. No se usa introspección para no depender de tener el backend
# levantado (y con Postgres vivo) sólo para generar tipos. El archivo lo escribe
# Nest al arrancar, por `autoSchemaFile`, y está commiteado.
schema: "../backend/src/schema.gql"
documents: "src/**/*.graphql"
generates:
  src/graphql/generated/schema.ts:
    plugins:
      - "typescript"
      - "typescript-operations"
      - "typescript-react-apollo"
  ./graphql.schema.json:
    plugins:
      - "introspection"
```

**El script.** `trainme` es un monorepo con cuatro apps, así que su raíz orquesta con turbo (`"codegen:institutions": "yarn turbo run codegen --filter=institutions"`) y cada app tiene el comando real (`"codegen": "graphql-codegen --config ../../codegen.yml"`). Este app **no es un monorepo**, así que se queda solo con el comando real:

```json
"scripts": {
  "codegen": "graphql-codegen --config codegen.yml"
}
```

**Las dependencias** van en `devDependencies` del app, con las mismas versiones mayores que usa `trainme`:

```
@graphql-codegen/cli
@graphql-codegen/introspection
@graphql-codegen/typescript
@graphql-codegen/typescript-operations
@graphql-codegen/typescript-react-apollo
```

más `@apollo/client` y `graphql` en `dependencies`.

**`src/graphql/generated/` y `graphql.schema.json` van al `.gitignore`**, igual que en `trainme`: son artefactos, se regeneran con `yarn codegen`.

**Los documentos se agrupan por feature, no uno por operación.** Dos archivos por carpeta, queries y mutations:

```
src/graphql/
├── auth/            authMutations.graphql
├── session/         sessionQueries.graphql · sessionMutations.graphql
├── goals/           goalsQueries.graphql · goalsMutations.graphql
├── finance/         financeQueries.graphql · financeMutations.graphql
├── push/            pushMutations.graphql
└── generated/       schema.ts          (gitignored)
```

**Las operaciones van nombradas**, porque de ahí sale el nombre del hook: `query goals { ... }` genera `useGoalsQuery`.

**El consumo en la pantalla**, tal cual el de referencia:

```tsx
import {
  useGoalsQuery,
  useCreateGoalMutation,
  useDeleteGoalMutation,
} from 'graphql/generated/schema';

const { data, loading, refetch } = useGoalsQuery({
  fetchPolicy: 'no-cache',
});

const [createGoal] = useCreateGoalMutation();
const [deleteGoal] = useDeleteGoalMutation();
```

`skip` para no disparar antes de tener lo que la variable necesita, exactamente como `skip: !tenantUuid` en el de referencia.

**Los tipos se derivan del schema generado**, con el patrón de `helpers.ts`:

```ts
import type { GoalsQuery, ExpenseMonthPlanQuery } from 'graphql/generated/schema';

export type Goal = NonNullable<GoalsQuery['goals']>[number];
export type ExpenseMonthPlanItem =
  NonNullable<ExpenseMonthPlanQuery['expenseMonthPlan']>['items'][number];
```

**Nunca se escribe un tipo de dominio a mano.** Si un tipo no sale del schema generado, es que la query no pidió ese campo.

## 8. App — tipos y enums

**`src/types/index.ts` se borra entero.** No se reduce: desaparece. Hoy declara `Goal`, `Transaction`, `FixedExpense`, `Income`, `User`, `MonthState`, `MonthIncomeState`, `AppTheme`, los ocho enums y el `StoreState` de Zustand. Todo eso viene ahora del schema generado o deja de existir.

Lo único que sobrevive de esa carpeta es `src/types/navigation.ts`, que son las rutas de React Navigation y no tienen nada que ver con el backend.

La tabla de abajo es la referencia de qué sustituye a qué, para el refactor pantalla por pantalla:

| Antes | Después |
|---|---|
| `Goal.id`, `Transaction.id`, `FixedExpense.id`, `Income.id` | `uuid` |
| `Transaction.goalId` | `Transaction.goalUuid` |
| `MonthState` / `MonthIncomeState` (mapas de ids por mes) | Se eliminan: el plan del mes llega con el estado dentro de cada ítem |
| `"pending"`, `"deposit"`, `"housing"`, `"salary"`, `"light"`, `"goals"`, `"es"`, `"modern"` | `"PENDING"`, `"DEPOSIT"`, `"HOUSING"`, `"SALARY"`, `"LIGHT"`, `"GOALS"`, `"ES"`, `"MODERN"` |
| `User` sin identidad | `User` con `uuid`, `email`, `timezone` |
| `FixedExpense` / `Income` sin vigencia | `activeFrom`, `activeTo` |

`tsc --noEmit` es lo que garantiza que no quede ningún uso viejo: cada literal en minúsculas y cada `.id` roto sale como error de compilación.

## 9. App — pantalla por pantalla

### 9.1 Módulo Metas

| Pantalla | Operaciones | Cálculo que se queda en la app |
|---|---|---|
| Inicio (Dashboard) | `goals`, `goalTransactions`, y del módulo Finanzas `expenseMonthPlan` + `incomeMonthPlan` del mes actual para la tarjeta de disponible | `computeStreak`, `computePace`, `useAvailableSummary` |
| Metas | `goals`, `createGoal`, `updateGoal`, `deleteGoal` | — |
| Historial | `goalsHistory` con paginación por cursor, `goalTransactions(goalUuid)` | `computeGoalStats` |
| Analíticas | `goalsAnalyticsRange` (últimos 6 meses de depósitos), `goals` (distribución por categoría) | agregación por categoría desde `goals` |
| Modal de depósito | `createGoalTransaction` | — |

### 9.2 Módulo Finanzas

| Pantalla | Operaciones | Cálculo que se queda en la app |
|---|---|---|
| Inicio Finanzas | `expenseMonthPlan` + `incomeMonthPlan` del mes actual | `computeMonthSummary`, `computeMonthIncomeSummary` |
| Gastos | `fixedExpenses`, `expenseMonthPlan` por mes visible, `create/update/end/deleteFixedExpense`, `setExpenseMonthStatus` | resúmenes por mes |
| Ingresos | espejo de Gastos con las operaciones de ingresos | idem |

La lista de meses a mostrar se calcula en la app a partir del `activeFrom` más antiguo, igual que hoy pero usando la vigencia en vez de `createdAt`.

### 9.3 Ajustes y personalización

`me` + `myConfig` para leer; `updateMe` (nombre, apellido, moneda, zona) y `updateMyConfig` (tema, modo, idioma, biometría, recordatorios, onboarding) para escribir. El cambio de modo Metas/Finanzas persiste en `appMode`.

El `appMode` decide **qué pantallas son alcanzables**, no qué operaciones puede ejecutar una pantalla. Cada pantalla pide lo que necesita para pintarse: el Dashboard de Metas pide el plan del mes de Finanzas porque su tarjeta de disponible lo necesita, y eso es correcto. Lo que no ocurre es que un módulo del backend consulte al otro.

Desaparecen de esta pantalla la sección de respaldo en Google Drive y el export/import local. Aparece el cierre de sesión y el cambio de contraseña.

## 10. Widget Android

El widget lee hoy el JSON de `golspay-storage`, que se vacía. Se le da una fuente propia: tras cada lectura de metas, la app escribe en AsyncStorage un blob mínimo bajo la clave `goalspay-widget-v1` con `totalSaved`, `goalsCount` y `currency`. El manejador del widget pasa a leer esa clave.

Es la opción más simple y la única que funciona cuando el widget se refresca con la app cerrada: el widget no puede ejecutar queries autenticadas por su cuenta.

## 11. Qué se elimina

- `src/services/googleDrive.ts`, `useGoogleDriveSync`, `CloudBackupSection`, `DriveBackupsModal`
- `useLocalBackup` y su sección en Ajustes
- `useExpenseReminders` y `useIncomeReminders` (las reemplaza el push del backend)
- **Zustand entero**: `src/store/` completo (`useStore.ts` y las cuatro slices) y la dependencia `zustand` del `package.json`. Los 24 archivos que hoy hacen `useStore()` pasan a hooks generados o al contexto de sesión
- **`src/types/index.ts` entero**, salvo `navigation.ts` que se queda
- `uuid` y `react-native-get-random-values`: los uuid los genera el backend, el app ya no inventa ninguno
- `src/screens/GoalFormScreen.tsx`, que hoy es código muerto: no está en el navegador ni lo referencia nadie

## 12. Fuera de alcance

- Logros: ni motor en el backend ni cambios de catálogo. Los módulos `achievements` y `user-achievements` quedan intactos y sin consumir; la app sigue calculándolos local
- Cola de escrituras offline
- Suscripciones GraphQL / sincronización multidispositivo en vivo
- iOS (el push queda preparado, sin probar)
- Despliegue a producción
- Tests automatizados en la app (no hay runner)
- Observabilidad (Sentry, métricas)

## 12. Migraciones: una por entidad

**La convención es la del repo `trainme` del mismo autor** (`trainme/backend/src/database/migrations`), y es obligatoria:

- **Un archivo por tabla.** Nunca un `InitSchema` monolítico con todas dentro.
- **Nombre:** `<timestamp>-<snake_case>.ts`, con verbo descriptivo — `add_users.ts`, `add_goals.ts`, `create_extensions.ts`.
- **Clase:** el mismo nombre en camelCase más el timestamp, y la propiedad `name` idéntica a la clase: `export class addUsers1674046542139 { name = 'addUsers1674046542139'; }`.
- **Contenido:** la tabla, sus tipos enum si los tiene, sus índices y sus claves foráneas hacia tablas ya creadas.
- **`down()` acotado:** revierte solo lo de esa migración, en orden inverso.
- **Los cambios posteriores son migraciones nuevas**, no ediciones de las existentes: `add_settings_to_institution.ts`, `fix_fields_courses.ts`.

**Por qué, para que nadie lo "simplifique" después.** Con una migración monolítica no se puede revertir una tabla sin tirar el esquema entero, el historial no cuenta cómo evolucionó el modelo, y en cuanto la base llega a producción cualquier cambio obliga a reescribir un archivo ya ejecutado — que es justo lo que las migraciones existen para evitar.

**Orden de dependencias** para que las FKs encuentren sus tablas:

```
create_extensions   (citext, pgcrypto — TypeORM no las genera)
add_users
add_users_config · add_refresh_tokens · add_push_tokens
add_goals
add_transactions
add_fixed_expenses  →  add_month_expense_status
add_incomes         →  add_month_income_status
add_history_goals · add_history_finance
add_analytics_goals · add_analytics_finance
add_achievements    →  add_user_achievements
```

## 13. Riesgos

| Riesgo | Mitigación |
|---|---|
| El renombrado de operaciones rompe usos silenciosamente | El schema es generado y `tsc --noEmit` cubre todos los usos tipados de la app |
| Refresh de token en paralelo | Una única promesa compartida en `errorLink` |
| La reestructuración en dos módulos rompe la inyección de dependencias | Cada dominio expone un módulo agrupador; `AppModule` importa dos, no catorce. Se verifica con el arranque y el e2e |
| El recálculo de `planned` en cada lectura del mes en curso cuesta | Es una sola consulta agregada con índices por `(userId, activeFrom)` y `(userId, monthKey)`; si molesta, se cachea por `(userId, monthKey)` |
| El widget queda vacío tras el login | El blob se escribe en la primera lectura de metas; hasta entonces el widget muestra ceros, que es el estado correcto para una cuenta nueva |
| Codegen exige el backend levantado | **No lo exige**: el schema se lee del archivo `backend/src/schema.gql`, que está commiteado. Es la misma decisión de `trainme` y su motivo |
| Datos locales del usuario actual se pierden al primer login | Diálogo de confirmación si detecta datos en `golspay-storage` |
| **Sin caché, el app no sirve sin conexión** | Aceptado explícitamente por el usuario. Cada pantalla muestra su estado de carga y su estado de error. **Todas las pantallas necesitan los tres estados** —cargando, error y vacío—, no solo el camino feliz, porque ahora fallar es un caso normal |
| **Sin caché, `me` y `myConfig` se pedirían en cada pantalla** | `SessionProvider` los trae una vez y los sirve por contexto (§7.5). Si una pantalla llama a `useMeQuery` directamente, es un defecto |
| **Sin caché, el Dashboard pide todas las transacciones en cada montaje** | Lo necesita para la racha. Aceptable hoy; si con el uso crece demasiado, la salida es mover la racha al servidor, no paginar esa query en silencio |

## 14. Criterios de aceptación

Con el backend en `localhost:3000` y un emulador Android:

1. Abrir la app sin sesión lleva al login.
2. Registrarse con correo, contraseña, nombre, moneda y zona entra a la app con la configuración por defecto ya creada.
3. Crear una meta, abonar y ver Inicio actualizado sin refetch manual.
4. Crear un gasto fijo eligiendo el mes de inicio; aparece en ese mes y en los siguientes, no en los anteriores.
5. Marcar el gasto como pagado en marzo, luego subirle el monto a la plantilla: marzo sigue mostrando el monto con el que se pagó; abril muestra el nuevo.
6. Dar de baja un gasto con `activeTo`: desaparece de los meses siguientes y sigue en los anteriores con su estado.
7. Omitir un gasto un mes con el check y ver el disponible del mes recalculado.
8. El historial de ambos módulos pagina por cursor y sus entradas se pueden abrir por uuid.
9. Analíticas de Metas muestra los últimos 6 meses de depósitos desde el servidor.
10. Analíticas de Finanzas muestra `planned`, `paid`, `skipped` y el desglose por categoría coherentes con lo que se ve en Gastos.
11. Cerrar sesión, volver a entrar y ver los datos servidos por el backend.
12. Borrar el refresh token a mano fuerza el regreso al login en la siguiente query.
13. Apagar el servidor: las mutations fallan con Toast y revierten; las lecturas ya cargadas siguen visibles desde la caché.
14. Conceder permiso de notificaciones registra el token (`select * from push_tokens`).
15. Completar una meta dispara el push de meta completada.
16. `yarn tsc --noEmit` en la app y `yarn test` + `yarn test:e2e` en el backend pasan.
17. Ninguna operación del schema devuelve datos de los dos dominios a la vez, y ningún archivo de `src/goals/` importa de `src/finance/` ni al revés (verificable con un grep en CI). Que una pantalla de la app ejecute operaciones de ambos módulos sí está permitido.
