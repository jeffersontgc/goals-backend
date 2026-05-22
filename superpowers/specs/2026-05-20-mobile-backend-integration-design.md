# Mobile ↔ Backend Integration — Design Spec

- **Fecha**: 2026-05-20
- **Autor**: Jefferson + Claude
- **Estado**: Aprobado (pendiente review final del usuario)
- **App**: `app-mobile/` (Expo SDK 54, React Native 0.81, React 19)
- **Backend**: `goals-backend/` (NestJS 11 + GraphQL code-first, ya operativo)
- **Plataforma inicial**: Android (iOS planeado para más adelante)

## 1. Objetivo

Conectar la mobile-app (hoy 100% local con Zustand + AsyncStorage `golspay-storage`) al backend GraphQL `goals-backend`. La integración usa Apollo Client como cache normalizado, autenticación JWT con refresh + rotación, y un gate de auth obligatorio antes de mostrar la app.

La app se reescribe para consumir el backend como **fuente de verdad** de los datos remotos. Zustand queda solo para UI state efímero. Google Drive backup/restore se elimina porque el sync remoto lo reemplaza.

## 2. Stack y decisiones clave

| Tema | Decisión |
|---|---|
| Patrón de sync | Offline-first + sync en background con optimistic updates |
| Cliente GraphQL | Apollo Client (`@apollo/client`) — espejo del patrón usado en `trainme/frontend/apps/institutions` |
| Code generation | `@graphql-codegen` con plugins `typescript`, `typescript-operations`, `typescript-react-apollo` |
| Persistencia de cache | `apollo3-cache-persist` con AsyncStorage (clave separada del store) |
| Tokens JWT | `expo-secure-store` (Keychain/EncryptedSharedPreferences) |
| Estado UI efímero | Zustand slim (theme transición, biometric flag local) |
| Datos persistidos local | Apollo cache persistida; `golspay-storage` se mantiene para widget Android (slim) |
| Login flow | Auth gate obligatorio: Splash → Auth → Biometric → Onboarding → App |
| Datos existentes al login | Borrar local + clear cache, empezar de cero desde backend |
| Offline queue | Optimistic + retry simple; falla permanente → revert + Toast |
| Modelos | Renombrar `id` → `uuid` en toda la app |
| Enums | Cambiar app a MAYÚSCULAS (matching backend) |
| Google Drive | Eliminado completamente |
| URL backend | `EXPO_PUBLIC_API_URL` con default platform-aware (Android emu `10.0.2.2`, device LAN IP via `.env.local`) |
| Deploy producción | Fuera de scope |
| iOS | Fuera de scope (planeado a futuro) |
| Tests | Frontend sin runner; `tsc --noEmit` post-codegen. Backend: smoke e2e existente + 1 nuevo test para nuevos campos |

## 3. Backend — cambios mínimos

### 3.1 Exponer FK uuids como GraphQL fields

`Transaction` no expone a qué meta pertenece. `MonthExpenseStatusEntity` y `MonthIncomeStatusEntity` no exponen el uuid de su expense/income. Se añaden field-resolvers:

```ts
// transactions.resolver.ts
@ResolveField(() => ID)
async goalUuid(@Parent() tx: Transaction): Promise<string> {
  // Carga el goal vía DataLoader o eager-load; devuelve goal.uuid
}
```

Similar para `MonthExpenseStatusEntity.expenseUuid` y `MonthIncomeStatusEntity.incomeUuid`.

**Implementación**: añadir `@Field(() => ID) goalUuid!: string` al ObjectType, poblado en el service (que ya hace el join) — preferible a un ResolveField extra para evitar N+1 sin DataLoader.

### 3.2 `SuccessResponse` para mutations Boolean

```ts
// src/common/types/success-response.type.ts
@ObjectType()
export class SuccessResponse {
  @Field(() => String) status!: string;           // "ok" | "noop"
  @Field(() => String, { nullable: true }) message?: string;
  @Field(() => ID, { nullable: true }) uuid?: string;
}
```

Aplicado a:

| Mutation | Antes | Después |
|---|---|---|
| `deleteGoal(uuid)` | `Boolean!` | `SuccessResponse!` |
| `deleteTransaction(uuid)` | `Boolean!` | `SuccessResponse!` |
| `deleteFixedExpense(uuid)` | `Boolean!` | `SuccessResponse!` |
| `deleteIncome(uuid)` | `Boolean!` | `SuccessResponse!` |
| `logout` | `Boolean!` | `SuccessResponse!` |
| `changePassword(input)` | `Boolean!` | `SuccessResponse!` |
| `rebuildAnalytics(yearMonth)` | `Boolean!` | `SuccessResponse!` |

Los `create*`/`update*`/`add*`/`set*` siguen devolviendo la entidad (Apollo cache la necesita para actualizar listas sin refetch).

### 3.3 Verificaciones (sin cambios de código)

- Queries `fixedExpenses` / `incomes` ya filtran por user y excluyen soft-deleted: verificar.
- Schema introspection ya habilitada en dev por `GRAPHQL_INTROSPECTION=true`.
- CORS no es relevante para RN (no browser); se deja la config actual.

### 3.4 No cambia

- Auth flow / refresh rotation / reuse detection
- History / Analytics listeners y cron
- Achievements catalog
- Migraciones (los uuids son joins, no nuevas columnas)

## 4. Frontend — arquitectura general

```
App.tsx
  ├─ ApolloProvider (makeClient con authLink + errorLink + httpLink)
  └─ AuthGate (lee SecureStore en mount)
      ├─ no token        → AuthStack (LoginScreen / RegisterScreen)
      └─ token presente  → MainStack (Biometric → Onboarding → MainNavigator)
```

### 4.1 Apollo link chain

```
errorLink → authLink → httpLink → backend
```

- **`authLink`**: lee `accessToken` de SecureStore y lo pone en `Authorization: Bearer ...`
- **`errorLink`**:
  - Si recibe `UNAUTHENTICATED`: intenta `refreshToken` mutation con el refresh almacenado (singleton promise para evitar race entre queries simultáneas)
    - Éxito → guarda nuevos tokens en SecureStore, reintenta query original 1 vez
    - Falla → borra SecureStore, `apolloClient.clearStore()`, emite evento `session-expired` que el AuthGate escucha
  - Otros errores GraphQL → Toast con mensaje amigable mapeado por `extensions.code`

### 4.2 Cache persistence

- `apollo3-cache-persist` con AsyncStorage
- Clave: `apollo-cache-v1` (separada de `golspay-storage`)
- `maxSize: 1MB`, eviction LRU
- Restauración en cold start antes del primer `client.query()`

### 4.3 SecureStore wrappers

```ts
// src/lib/auth-storage.ts
export const authStorage = {
  getAccessToken: () => SecureStore.getItemAsync("accessToken"),
  setAccessToken: (t: string) => SecureStore.setItemAsync("accessToken", t),
  getRefreshToken: () => SecureStore.getItemAsync("refreshToken"),
  setRefreshToken: (t: string) => SecureStore.setItemAsync("refreshToken", t),
  clear: () => Promise.all([
    SecureStore.deleteItemAsync("accessToken"),
    SecureStore.deleteItemAsync("refreshToken"),
  ]),
};
```

### 4.4 URL detection

```ts
// src/lib/platform-url.ts
export const apiUrl = (() => {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv;
  if (Platform.OS === "android" && __DEV__) return "http://10.0.2.2:4000/graphql";
  return "http://localhost:4000/graphql"; // iOS sim fallback
})();
```

## 5. Estructura de archivos (app)

```
app-mobile/
├── .env.development              # NUEVO: EXPO_PUBLIC_API_URL
├── codegen.yml                   # NUEVO: config @graphql-codegen
├── babel.config.js               # modificar si codegen lo pide
└── src/
    ├── graphql/                  # NUEVO
    │   ├── auth/
    │   │   ├── RegisterMutation.graphql
    │   │   ├── LoginMutation.graphql
    │   │   ├── RefreshTokenMutation.graphql
    │   │   ├── LogoutMutation.graphql
    │   │   └── ChangePasswordMutation.graphql
    │   ├── users/
    │   │   ├── GetMe.graphql
    │   │   ├── GetMyConfig.graphql
    │   │   ├── UpdateMeMutation.graphql
    │   │   └── UpdateMyConfigMutation.graphql
    │   ├── goals/
    │   │   ├── GetGoals.graphql
    │   │   ├── GetGoal.graphql
    │   │   ├── CreateGoalMutation.graphql
    │   │   ├── UpdateGoalMutation.graphql
    │   │   └── DeleteGoalMutation.graphql
    │   ├── transactions/
    │   │   ├── GetTransactions.graphql
    │   │   ├── AddTransactionMutation.graphql
    │   │   └── DeleteTransactionMutation.graphql
    │   ├── finance/
    │   │   ├── GetFixedExpenses.graphql
    │   │   ├── GetIncomes.graphql
    │   │   ├── GetMonthExpenseStatuses.graphql
    │   │   ├── GetMonthIncomeStatuses.graphql
    │   │   ├── CreateFixedExpenseMutation.graphql
    │   │   ├── UpdateFixedExpenseMutation.graphql
    │   │   ├── DeleteFixedExpenseMutation.graphql
    │   │   ├── CreateIncomeMutation.graphql
    │   │   ├── UpdateIncomeMutation.graphql
    │   │   ├── DeleteIncomeMutation.graphql
    │   │   ├── SetExpenseStatusMutation.graphql
    │   │   └── SetIncomeStatusMutation.graphql
    │   ├── history/
    │   │   ├── HistoryGoals.graphql
    │   │   └── HistoryFinance.graphql
    │   ├── analytics/
    │   │   ├── AnalyticsGoals.graphql
    │   │   ├── AnalyticsGoalsRange.graphql
    │   │   ├── AnalyticsFinance.graphql
    │   │   └── AnalyticsFinanceRange.graphql
    │   ├── achievements/
    │   │   ├── GetAchievements.graphql
    │   │   ├── GetMyAchievements.graphql
    │   │   └── UnlockAchievementMutation.graphql
    │   └── generated/             # gitignored
    │       └── schema.ts          # output del codegen
    ├── lib/
    │   ├── apollo.tsx             # NUEVO
    │   ├── auth-storage.ts        # NUEVO
    │   ├── platform-url.ts        # NUEVO
    │   └── adapters/              # NUEVO
    │       ├── month-status-to-monthstate.ts
    │       ├── user-achievements.ts
    │       └── users-config-to-app-shape.ts
    ├── features/
    │   └── auth/                  # NUEVO
    │       ├── LoginScreen.tsx
    │       ├── RegisterScreen.tsx
    │       ├── AuthGate.tsx
    │       └── useAuth.ts
    ├── store/
    │   ├── useStore.ts            # MODIFICADO: slim, solo UI state
    │   └── slices/                # idem
    ├── screens/                   # MODIFICADO: migrar de useStore() a hooks Apollo
    ├── widget/
    │   └── widgetTaskHandler.tsx  # MODIFICADO: lee cache Apollo persistida
    ├── services/
    │   └── googleDrive.ts         # ELIMINAR
    └── types/
        └── index.ts               # MODIFICADO: tipos slim; el resto viene del codegen
```

## 6. Mapeo de modelos

### 6.1 Cambios en tipos (app)

| Antes (app) | Después (app) | Razón |
|---|---|---|
| `Goal.id: string` | `Goal.uuid: string` | unificar con server |
| `Transaction.id`, `Transaction.goalId` | `Transaction.uuid`, `Transaction.goalUuid` | idem |
| `FixedExpense.id` | `FixedExpense.uuid` | idem |
| `Income.id` | `Income.uuid` | idem |
| `GoalStatus = "pending"` | `"PENDING"` | enum casing |
| `TransactionType = "deposit"` | `"DEPOSIT"` | idem |
| `ExpenseCategory = "housing"` | `"HOUSING"` | idem |
| `IncomeCategory = "salary"` | `"SALARY"` | idem |
| `ThemeMode = "light"` | `"LIGHT"` | idem |
| `AppMode = "goals"` | `"GOALS"` | idem |
| `AppLanguage = "es"` | `"ES"` | idem |
| `CardStyle = "modern"` | `"MODERN"` | idem |
| `User.firstName/lastName/currency/avatarUrl` | + `uuid: string`, `email: string` | login |

Los tipos manuales en `src/types/index.ts` se reducen a:
- `MonthState`, `MonthIncomeState` (legacy shape para widget)
- Tipos UI puros (`AppTheme` ya no, porque ahora viene de `UsersConfig`)

El resto se importa desde `graphql/generated/schema.ts`.

### 6.2 Adapters

```ts
// src/lib/adapters/month-status-to-monthstate.ts
export const adaptToMonthState = (rows: MonthExpenseStatusEntity[]): MonthState => ({
  monthKey: rows[0]?.monthKey ?? "",
  paidExpenseIds: rows.filter(r => r.status === "PAID").map(r => r.expenseUuid),
  skippedExpenseIds: rows.filter(r => r.status === "SKIPPED").map(r => r.expenseUuid),
});
```

```ts
// src/lib/adapters/user-achievements.ts
export const adaptAchievements = (rows: UserAchievement[]) =>
  rows.map(r => r.achievement.code);
```

```ts
// src/lib/adapters/users-config-to-app-shape.ts
export const adaptConfig = (c: UsersConfig) => ({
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

### 6.3 Optimistic responses

Cada mutation que cambia listas declara `optimisticResponse`. Ejemplo:

```ts
const [createGoal] = useCreateGoalMutation({
  optimisticResponse: ({ input }) => ({
    createGoal: {
      __typename: "Goal",
      uuid: tempUuid(),  // se reemplaza por el real en la respuesta
      ...input,
      currentAmount: 0,
      status: "PENDING",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  }),
  update: (cache, { data }) => {
    cache.modify({
      fields: {
        goals: (existing = []) => [...existing, data!.createGoal],
      },
    });
  },
});
```

Apollo aplica el cambio en cache de inmediato. Si la mutation falla, revierte automáticamente y el `errorLink` muestra Toast.

### 6.4 Refetch policies

- Queries de dashboard (Inicio, Metas, Historial, Analíticas): `cache-and-network`
- Mutations: `update` callback para refrescar listas afectadas
- Sin polling automático; pull-to-refresh manual

## 7. Flujo de autenticación

### 7.1 LoginScreen

- Form con `react-hook-form` + `zod`: email (IsEmail) + password (min 8)
- `useLoginMutation`
- On success:
  1. `authStorage.setAccessToken(data.login.accessToken)`
  2. `authStorage.setRefreshToken(data.login.refreshToken)`
  3. `await AsyncStorage.removeItem("golspay-storage")` (limpia data local previa)
  4. `apolloClient.resetStore()` (refetch de queries activas con nuevo token)
  5. Navega a MainStack
- Errores: Toast con mensaje del backend

### 7.2 RegisterScreen

- Form: email, password, firstName, lastName, currency (selector)
- `useRegisterMutation`
- On success: igual a login + el backend ya creó `users_config` con defaults

### 7.3 Logout

- `useLogoutMutation` → backend revoca refresh activo
- `authStorage.clear()`
- `apolloClient.clearStore()`
- Zustand reset a defaults
- Navega a AuthStack

### 7.4 Biometric

Se ejecuta **después** del AuthGate. Si no hay sesión, no se llega a biometric. El comportamiento actual (re-lock en foreground via `AppState`) se preserva.

## 8. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Refresh token race entre queries paralelas | Singleton promise en `errorLink`; primera query inicia refresh, demás esperan |
| Cache Apollo > 1MB en AsyncStorage | `maxSize: 1MB` con eviction LRU en `apollo3-cache-persist` |
| Widget Android lee shape obsoleta | Actualizar `widgetTaskHandler.tsx` para leer Apollo cache persistida en la nueva clave `apollo-cache-v1`. Mantener clave `golspay-storage` con un blob slim para compat de instalación previa hasta primer login |
| Refactor enums rompe componentes silenciosamente | `tsc --noEmit` cubre todos los usos tipados; corregir uno por uno |
| Codegen requiere backend corriendo | Documentar en README; commit del JSON schema como fallback opcional |
| Usuarios actuales pierden data al primer login | Diálogo de confirmación si detecta `golspay-storage` no vacío antes de hacer login |
| Tokens en SecureStore se pierden si el usuario borra app data | Comportamiento esperado: relogin obligatorio |

## 9. Push notifications via backend

### 9.1 Estrategia

Backend envía pushes a la app vía **Expo Push API** (`https://exp.host/--/api/v2/push/send`). Gratis, sin Firebase credentials, futuro-compatible con iOS sin cambios. La app ya tiene `expo-notifications` instalado.

### 9.2 Nuevo modelo en backend

**Entidad `push_tokens`:**

```ts
@Entity("push_tokens")
@Index("uq_push_tokens_token", ["token"], { unique: true })
@Index("idx_push_tokens_user", ["userId"])
export class PushToken {
  @PrimaryGeneratedColumn() id!: number;
  @Column({ type: "uuid", unique: true }) uuid!: string;
  @Column({ type: "int" }) userId!: number;
  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "userId" }) user!: User;
  @Column({ type: "text", unique: true }) token!: string;       // ExponentPushToken[...]
  @Column({ type: "text" }) platform!: "android" | "ios";
  @Column({ type: "text", nullable: true }) deviceName?: string | null;
  @CreateDateColumn({ type: "timestamptz" }) createdAt!: Date;
  @UpdateDateColumn({ type: "timestamptz" }) lastSeenAt!: Date;
}
```

Migración nueva: `AddPushTokens`.

### 9.3 Módulo `push-notifications`

```
src/push-notifications/
  ├── entities/push-token.entity.ts
  ├── dto/register-push-token.input.ts
  ├── push-notifications.module.ts
  ├── push-notifications.service.ts      # envía vía Expo Push API
  ├── push-notifications.resolver.ts     # registerPushToken / unregisterPushToken
  └── push-notifications.listener.ts     # OnEvent para achievements + goal.completed
```

**GraphQL surface:**

```graphql
input RegisterPushTokenInput {
  token: String!
  platform: PushPlatform!     # ANDROID | IOS
  deviceName: String
}

type Mutation {
  registerPushToken(input: RegisterPushTokenInput!): SuccessResponse!
  unregisterPushToken(token: String!): SuccessResponse!
}
```

**Service:**

```ts
async send(userId: number, payload: { title: string; body: string; data?: Record<string, unknown> }) {
  const tokens = await this.repo.find({ where: { userId } });
  if (tokens.length === 0) return;
  const messages = tokens.map(t => ({
    to: t.token,
    sound: "default",
    title: payload.title,
    body: payload.body,
    data: payload.data ?? {},
  }));
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify(messages),
  });
  const result = await res.json();
  // Limpiar tokens marcados como DeviceNotRegistered
  await this.handleReceipts(tokens, result);
}
```

### 9.4 Triggers

**A. Achievement desbloqueado** (event-driven, immediate)

`UserAchievementsService.unlock()` emite `achievement.unlocked` `{ userId, achievement }`. El listener en `push-notifications.listener.ts` lo captura y envía push:

```
title: "¡Logro desbloqueado!"
body:  achievement.name
data:  { type: "achievement", code: achievement.code }
```

**B. Meta completada** (event-driven, immediate)

`transactions.service` ya emite `goal.completed` cuando `becameComplete`. El listener envía:

```
title: "¡Meta completada!"
body:  `Lograste tu meta: ${goal.name}`
data:  { type: "goal_completed", goalUuid }
```

**C. Recordatorio diario** (cron por hora, respeta `reminderTime` del usuario)

```ts
@Cron(CronExpression.EVERY_HOUR)  // 0 * * * *
async dailyReminderTick() {
  const nowUtc = new Date();
  // Para cada usuario con remindersEnabled=true, comparar reminderTime (HH:mm) con hora actual UTC.
  // En MVP asumimos que reminderTime ya está en UTC (lo guardamos así desde la app).
  const users = await this.dataSource.query(`
    SELECT u.id, uc."reminderTime"
    FROM users u
    JOIN users_config uc ON uc."userId" = u.id
    WHERE uc."remindersEnabled" = true
      AND uc."reminderTime" >= $1::time
      AND uc."reminderTime" <  $2::time
      AND u."deletedAt" IS NULL
  `, [
    formatHour(nowUtc),        // ej. "20:00"
    formatHour(addHour(nowUtc)) // ej. "21:00"
  ]);

  for (const u of users) {
    await this.push.send(u.id, {
      title: "Recordatorio",
      body: "¿Avanzaste hoy en tus metas?",
      data: { type: "daily_reminder" },
    });
  }
}
```

Nota: la app guarda `reminderTime` en UTC tras la migración (campo ya existe). Para MVP no aplicamos timezone offsets per-user.

**D. Recordatorio de gasto próximo** (cron diario 09:00 UTC)

```ts
@Cron("0 9 * * *")
async upcomingExpensesTick() {
  const today = new Date().getUTCDate();
  const tomorrow = today + 1;
  const rows = await this.dataSource.query(`
    SELECT fe."userId", fe.name, fe.amount
    FROM fixed_expenses fe
    WHERE fe."notifyEnabled" = true
      AND fe."dueDay" IN ($1, $2)
      AND fe."deletedAt" IS NULL
  `, [today, tomorrow]);

  // Group by userId, send one push per user con resumen
  for (const [userId, items] of group(rows)) {
    await this.push.send(Number(userId), {
      title: "Gastos próximos",
      body: items.length === 1
        ? `${items[0].name} vence pronto`
        : `Tienes ${items.length} gastos que vencen pronto`,
      data: { type: "upcoming_expenses" },
    });
  }
}
```

### 9.5 Frontend — registro y manejo

**Registro post-login (`useAuth.ts`):**

```ts
const registerPush = async () => {
  if (!Device.isDevice) return;
  const { status: existing } = await Notifications.getPermissionsAsync();
  let status = existing;
  if (existing !== "granted") {
    const res = await Notifications.requestPermissionsAsync();
    status = res.status;
  }
  if (status !== "granted") return;

  const token = (await Notifications.getExpoPushTokenAsync({
    projectId: Constants.expoConfig?.extra?.eas?.projectId,
  })).data;

  await registerPushTokenMutation({
    variables: { input: { token, platform: "ANDROID", deviceName: Device.modelName ?? null } },
  });
};
```

**Tap handler (`App.tsx`):**

```ts
Notifications.addNotificationResponseReceivedListener(response => {
  const data = response.notification.request.content.data;
  if (data.type === "achievement") {
    navigate("Logros");
  } else if (data.type === "goal_completed" && data.goalUuid) {
    navigate("DetalleMeta", { uuid: data.goalUuid });
  } else if (data.type === "upcoming_expenses") {
    navigate("Gastos");
  }
});
```

**Logout cleanup:**

`useLogoutMutation` antes de borrar tokens locales llama `unregisterPushToken(token)` con el último token conocido. Si falla (offline), el push token queda asociado al user en backend; cuando intente enviar, Expo devolverá `DeviceNotRegistered` y el service lo limpia.

### 9.6 Notificaciones locales (sin cambios)

Las notificaciones locales actuales de la app (programadas con `Notifications.scheduleNotificationAsync`) se **eliminan** del lado app y son reemplazadas por las del backend. El handler de notificación recibida sigue siendo el mismo (foreground/background).

## 10. Fuera de scope

- Google Drive backup/restore (se elimina)
- GraphQL subscriptions para sync multi-device
- Deploy backend a producción
- Soporte iOS (push notifications ya quedan listos para iOS)
- Tests automatizados de frontend
- Sentry/Prometheus/observabilidad
- Timezone per-user para reminders (MVP usa UTC)

## 11. Criterios de aceptación

Al finalizar la implementación se debe poder, en un Android emulator con backend `goals-backend` corriendo en localhost:

1. Abrir app sin sesión → ver pantalla de login
2. Registrar con email + password + firstName + currency → entrar a la app
3. Crear meta, hacer depósito, ver dashboard actualizado sin refetch manual
4. Crear fixed expense, marcar como paid, ver Analytics finance reflejarlo
5. Ver historial de acciones en pantalla Historial (paginado con cursor)
6. Logout → volver a login → re-login → ver data persistida en backend (la cache local se limpió pero el servidor la sirvió de vuelta)
7. Forzar 401 (borrar refresh token manualmente en SecureStore) → la próxima query dispara logout y vuelve a login
8. Killear el server → mutations fallan con Toast amigable y revierten el optimistic update
9. Reanudar el server → next mutation funciona
10. `yarn tsc --noEmit` pasa sin errores
11. Conceder permiso de notificaciones tras login → push token registrado en backend (verificable en `select * from push_tokens`)
12. Desbloquear un achievement manualmente → recibir push en el emulador (Expo push test requiere dispositivo físico o `expo-dev-client`)
13. Completar una meta → recibir push de meta completada
14. Logout → token marcado como removido y deja de recibir pushes

## 12. Decisiones tomadas durante brainstorming

| Decisión | Valor |
|---|---|
| Patrón sync | Offline-first + optimistic + retry simple |
| Cliente | Apollo Client + @graphql-codegen (espejo de trainme/institutions) |
| Datos locales en primer login | Borrar y empezar de cero (con confirmación si hay data) |
| Login flow | Pantalla auth obligatoria |
| ID field | Renombrar `id` → `uuid` en toda la app |
| Enums | App a MAYÚSCULAS |
| Bug `Transaction.goalUuid` | Incluido en este plan como cambio del backend |
| Backend URL | `EXPO_PUBLIC_API_URL` con default platform-aware |
| Arquitectura sync layer | Apollo cache como verdad + Zustand slim para UI state |
| SuccessResponse | Solo para mutations que hoy son `Boolean!` |
| Plataforma | Android only (iOS futuro) |
| Google Drive | Eliminado |
| Push notifications | Incluidas en este plan vía Expo Push API; triggers: achievement unlock, goal completed, daily reminder, upcoming expense |
