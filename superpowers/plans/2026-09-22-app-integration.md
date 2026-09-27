# App: integración con el backend — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Conectar la app Expo al backend GraphQL, sustituyendo el estado local por consumo directo del servidor, con el patrón de `trainme/frontend/apps/institutions`.

**Architecture:** Apollo Client sin caché (`fetchPolicy: 'no-cache'`), hooks generados por `@graphql-codegen` a partir del SDL del backend, documentos `.graphql` agrupados por feature, y un `SessionProvider` que sirve usuario y configuración. Sin Zustand: lo de sesión va en contexto de React, lo efímero en `useState`. Escrituras: mutación → comprobar → `refetch`.

**Tech Stack:** Expo SDK **57**, React Native **0.86.3**, React **19.2.3**, TypeScript strict, Apollo Client 3, `@graphql-codegen` (`typescript` + `typescript-operations` + `typescript-react-apollo`), `expo-secure-store`, `react-hook-form` + `zod`, `lucide-react-native`, `react-native-gifted-charts`.

> **Ojo con el estado de partida.** El app tiene en su árbol de trabajo, **sin commitear**, una migración de Expo SDK 54 a SDK 57 que no es parte de este plan. Está completa y coherente (`node_modules` tiene exactamente lo que declara `package.json`) y compila. Si aparece un fallo en tiempo de ejecución que no encaja con lo que estás tocando, **sospecha de esa migración antes que de tu tarea**, y dímelo en vez de parchearlo.

**Spec:** `backend/superpowers/specs/2026-09-21-app-backend-integration-design.md`

**Referencia obligatoria:** `C:\Users\jeffersondev\Documents\trainme\frontend\apps\institutions`, en particular `components/instructor/community/index.tsx`, `components/instructor/community/helpers.ts`, `graphql/instructor/community/*.graphql`, `lib/apollo.tsx` y el `codegen.yml` de la raíz. **Cuando dudes del patrón, mira ahí antes de improvisar.**

## Global Constraints

- **Directorio de trabajo:** `C:\Users\jeffersondev\Documents\goalspay\app`. El backend está en `../backend` y **ya está terminado**: 38 tareas, 104 tests unitarios y 13 e2e en verde.
- **NO COMMITEES NADA.** Ni `git commit`, ni `git add`, ni ramas, ni push. El usuario commitea.
- **No hay runner de tests en el app.** `npx tsc --noEmit` es la única verificación automática. Úsalo después de cada cambio.

### Cómo se verifica, porque no hay emulador

**En esta máquina no hay SDK de Android, ni `adb`, ni emulador.** Comprobado: `ANDROID_HOME` vacío, `adb` no existe. Solo está el CLI de Expo. Así que **ninguna tarea puede ejecutar la app**, y los pasos de este plan que dicen "compruébalo en el emulador" hay que leerlos así:

1. **Lo que sí haces tú, en cada tarea:** `npx tsc --noEmit` sin errores nuevos, `yarn codegen` sin fallos, y los `grep` de verificación que la tarea indique. Donde la lógica sea pura JavaScript y no dependa de React Native — aritmética, transformaciones, el `errorLink` — **monta un arnés en Node** contra el backend real y verifica de verdad. Es lo que hizo la tarea 3 y funcionó.
2. **Lo que prepara cada tarea para el punto de control:** una lista corta y concreta de qué debe verse en pantalla y qué debe pasar al tocar cada cosa, redactada para que otra persona la siga sin conocer el código. Va al final de tu informe, bajo el título **"Para comprobar en el dispositivo"**.
3. **Lo que hace el usuario:** al final de cada fase levanta la app en su emulador o teléfono con Expo Go y recorre esa lista.

**Los cinco puntos de control** son el final de las fases 1, 2, 3, 4 y 5. No pares en cada tarea.

**Sé honesto en los informes.** Si no pudiste ejecutar algo, dilo: "verificado por tipos, pendiente de comprobar en dispositivo". Nunca escribas que una pantalla funciona si no la has visto funcionar.
- **El gestor de paquetes es `yarn`** (hay `yarn.lock`, yarn 1.22.22). Usa `yarn add`, `yarn add --dev`, `yarn remove` y `yarn <script>`. **No uses `npm install`**: generaría un `package-lock.json` que competiría con el `yarn.lock`.
- **Para los paquetes de Expo, usa `npx expo install`**, no `yarn add`: elige la versión compatible con el SDK instalado. Para los demás, `yarn add`.
- **Sin `any`.** Si algo es genuinamente desconocido, `unknown` y estréchalo.
- **Sin Zustand.** Se elimina del proyecto. Si te tienta crear un store para "compartir algo", es un defecto: o es de sesión y va al contexto, o es efímero y va a `useState`.
- **Nunca escribas un tipo de dominio a mano.** Todo sale de `src/graphql/generated/schema`. Si un tipo no está ahí, es que la query no pidió ese campo.
- **Alias de imports:** `@/*` → `src/*`. Ya configurado en `tsconfig.json`.
- **Idioma:** los textos de UI van por i18n (`src/locales`). Los identificadores en inglés, los comentarios en español.
- **Estilo:** comillas dobles, sangría de 2 espacios. **Todas las funciones son arrow functions, incluidos los componentes.** No hay Prettier configurado en el app; escribe el estilo a mano.
- **Toda pantalla necesita tres estados: cargando, error y vacío.** Sin caché, fallar es un caso normal, no un borde. Una pantalla que solo contempla el camino feliz está incompleta.
- **Enums: compara contra el enum importado, no contra el string.** El codegen los emite con la clave en PascalCase y el valor en MAYÚSCULAS:

  ```ts
  export enum GoalStatus {
    Completed = 'COMPLETED',
    InProgress = 'IN_PROGRESS',
    Pending = 'PENDING'
  }
  ```

  Así que `goal.status === "in_progress"` (lo que hay hoy) pasa a `goal.status === GoalStatus.InProgress`, importando el enum de `@/graphql/generated/schema`. Comparar contra el string crudo `"IN_PROGRESS"` también funcionaría, pero el enum te protege de las erratas: el compilador caza `GoalStatus.InProgres`, no caza `"IN_PROGRES"`.

- **Apollo Client va fijado en la versión 3**, no en la 4. `yarn add @apollo/client` sin más instala la 4, que movió `ApolloProvider` y los hooks a `@apollo/client/react` y rompería el patrón de `trainme` (que va en `^3.10.6`) y el código de este plan. Está fijado en `^3.13.8` y `graphql` en `^16.9.0`, que es el peer que pide Apollo 3. **No lo subas.**
- **Identificadores por `uuid`, nunca `id`.** El app ya no genera identificadores: los pone el backend.
- **Toda pantalla con lista refresca al recibir el foco.** Sin caché, si creas una meta en Metas y vuelves a Inicio, Inicio sigue mostrando lo de antes hasta que se remonte. El patrón seguro es este, y no otro:

  ```tsx
  useFocusEffect(useCallback(() => { void refetch(); }, [refetch]));
  ```

  El `useCallback` es obligatorio: `useFocusEffect` vuelve a suscribirse en cada render si le pasas una función nueva, y ahí está el bucle infinito. `refetch` de Apollo sí es estable entre renders, así que como dependencia es seguro. **No metas objetos ni arreglos en esas dependencias.**
- **Una respuesta puede traer datos Y errores a la vez.** El cliente va con `errorPolicy: "all"`, así que GraphQL entrega los campos que sí resolvió junto a los que fallaron, que llegan como `null`. Una pantalla que sólo mire `if (error)` **pintará datos incompletos como si fueran buenos**. Comprueba siempre las dos cosas: si hay `error` pero también `data`, avisa al usuario en vez de aparentar normalidad. Esto no es teórico: la Task 8 encontró justo ese caso con `targetDate`, donde la meta llegaba entera pero con la fecha en `null` y un error al lado.

---

## El patrón, resumido

Antes de la primera tarea, ten esto claro. Es lo que hace el componente de referencia:

```tsx
import {
  useGoalsQuery,
  useCreateGoalMutation,
  useDeleteGoalMutation,
} from "@/graphql/generated/schema";

const { data, loading, error, refetch } = useGoalsQuery({ fetchPolicy: "no-cache" });
const [createGoal] = useCreateGoalMutation();

const goals = useMemo(() => data?.goals ?? [], [data]);

const onSubmit = async (values: GoalFormValues) => {
  try {
    const res = await createGoal({ variables: { input: values } });
    if (res.data?.createGoal) {
      await refetch();
      Toast.show({ type: "success", text1: t("goals.created") });
    }
  } catch {
    Toast.show({ type: "error", text1: t("common.error") });
  }
};
```

Y los tipos:

```ts
import type { GoalsQuery } from "@/graphql/generated/schema";

export type Goal = NonNullable<GoalsQuery["goals"]>[number];
```

---

## File Structure

### Se crean

| Archivo | Responsabilidad |
|---|---|
| `codegen.yml` | Config del codegen, leyendo `../backend/src/schema.gql` |
| `.env.development` | `EXPO_PUBLIC_API_URL` |
| `src/graphql/auth/authMutations.graphql` | `register`, `login`, `refreshToken`, `logout`, `changePassword` |
| `src/graphql/session/sessionQueries.graphql` | `me`, `myConfig` |
| `src/graphql/session/sessionMutations.graphql` | `updateMe`, `updateMyConfig` |
| `src/graphql/goals/goalsQueries.graphql` | `goals`, `goal`, `goalTransactions`, `goalsHistory`, `goalsAnalyticsRange` |
| `src/graphql/goals/goalsMutations.graphql` | `createGoal`, `updateGoal`, `deleteGoal`, `createGoalTransaction`, `deleteGoalTransaction` |
| `src/graphql/finance/financeQueries.graphql` | `fixedExpenses`, `incomes`, `expenseMonthPlan`, `incomeMonthPlan`, `financeHistory`, `financeAnalytics` |
| `src/graphql/finance/financeMutations.graphql` | los diez de gastos e ingresos |
| `src/graphql/push/pushMutations.graphql` | `registerPushToken`, `unregisterPushToken` |
| `src/graphql/generated/schema.ts` | **Generado.** Gitignored |
| `src/lib/apollo.tsx` | `makeClient()` + `ApolloWrapper`, sin caché |
| `src/lib/auth-storage.ts` | Tokens en `expo-secure-store` |
| `src/lib/platform-url.ts` | URL del backend según plataforma |
| `src/lib/storage.ts` | Las dos claves de AsyncStorage: logros notificados y blob del widget |
| `src/context/session.tsx` | `SessionProvider` + `useSession()` |
| `src/features/auth/LoginScreen.tsx` | Formulario de entrada |
| `src/features/auth/RegisterScreen.tsx` | Formulario de alta |
| `src/features/auth/AuthGate.tsx` | Decide entre pila de auth y app |
| `src/features/auth/useAuth.ts` | `login`, `register`, `logout` y el registro del push token |
| `src/utils/constants.ts` | `OK = "ok"` y demás constantes compartidas |

### Se borran

`src/store/` entero · `src/types/index.ts` (no `navigation.ts`) · `src/services/googleDrive.ts` · `src/features/settings/components/configuration/useGoogleDriveSync.ts` · `CloudBackupSection.tsx` · `DriveBackupsModal.tsx` · `useLocalBackup.ts` · `src/features/finance/components/expenses/useExpenseReminders.ts` · `src/features/finance/components/incomes/useIncomeReminders.ts` · `src/screens/GoalFormScreen.tsx`

### Se modifican

Los 24 archivos que hoy hacen `useStore()`, más `App.tsx`, `package.json`, `.gitignore` y `app.json` si hiciera falta.

---

## Fase 0 — Cimientos

### Task 1: Dependencias, codegen y primer schema generado

**Files:**
- Create: `codegen.yml`, `.env.development`
- Modify: `package.json`, `.gitignore`

**Interfaces:**
- Produces: `src/graphql/generated/schema.ts` con los hooks y tipos de todo el schema del backend. Lo consumen todas las tareas siguientes.

- [ ] **Step 1: Mirar la referencia antes de escribir nada**

```bash
cat "/c/Users/jeffersondev/Documents/trainme/frontend/codegen.yml"
node -e "console.log(require('/c/Users/jeffersondev/Documents/trainme/frontend/apps/institutions/package.json').scripts)"
```

Fíjate en que el `schema` apunta a un **archivo**, no a una URL, y en el comentario que explica por qué.

- [ ] **Step 2: Instalar las dependencias**

```bash
yarn add @apollo/client graphql
npx expo install expo-secure-store
yarn add --dev @graphql-codegen/cli @graphql-codegen/introspection @graphql-codegen/typescript @graphql-codegen/typescript-operations @graphql-codegen/typescript-react-apollo
```

`expo-secure-store` es de Expo, así que si `npx expo install` falla, comprueba que estas en la raiz del app.

- [ ] **Step 3: Escribir `codegen.yml`**

```yaml
overwrite: true
# SDL del backend. No se usa introspección para no depender de tener el backend
# levantado (y con Postgres vivo) solo para generar tipos. El archivo lo escribe
# Nest al arrancar, por autoSchemaFile, y esta commiteado.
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

- [ ] **Step 4: Añadir el script**

En `package.json`, dentro de `scripts`:

```json
"codegen": "graphql-codegen --config codegen.yml"
```

- [ ] **Step 5: Ignorar los artefactos**

En `.gitignore`, añade:

```
src/graphql/generated/
graphql.schema.json
```

- [ ] **Step 6: Escribir un documento mínimo para probar el codegen**

El codegen falla si no encuentra ningún documento. Crea `src/graphql/session/sessionQueries.graphql` con la query más simple:

```graphql
query me {
  me {
    uuid
    email
    firstName
    lastName
    currency
    timezone
    avatarUrl
  }
}
```

- [ ] **Step 7: Generar y verificar**

```bash
yarn codegen
```

Esperado: escribe `src/graphql/generated/schema.ts` y `graphql.schema.json` sin errores.

Comprueba que salió lo que esperamos:

```bash
grep -c "export" src/graphql/generated/schema.ts
grep -n "useMeQuery\|export type Goal =\|export enum ExpenseCategory\|export enum GoalStatus" src/graphql/generated/schema.ts | head
```

Esperado: existe `useMeQuery`, y los enums del backend (`GoalStatus`, `ExpenseCategory`, `Currency`…) están generados **en MAYÚSCULAS**. Pega la salida.

- [ ] **Step 8: Comprobar que compila**

```bash
npx tsc --noEmit
```

Esperado: **cero errores**. Ver "Estado de partida, medido" al final del plan: la línea base es cero, y `tsc` puede pasar sin comprobar nada, así que valida con la sonda que allí se describe.

- [ ] **Step 9: La URL del backend**

Crea `.env.development`:

```
EXPO_PUBLIC_API_URL=http://<IP-LAN-DE-ESTA-MAQUINA>:3000/graphql
```

> **No pongas `10.0.2.2`.** Es un alias que sólo existe dentro del emulador de
> Android; desde un teléfono físico no se enruta y la conexión se queda esperando
> sin error. Usa la IP real de la máquina en la LAN (`ipconfig`), que vale para
> teléfono físico **y** para emuladores. Es DHCP, así que puede cambiar.
>
> El `HttpLink` corta a los 15 s (`REQUEST_TIMEOUT_MS`) precisamente para que un
> servidor inalcanzable falle con aviso en vez de colgar la pantalla en silencio.

```bash
```

`10.0.2.2` es como el emulador de Android ve el `localhost` de tu máquina. Para dispositivo físico hay que poner la IP de la LAN; déjalo anotado en un comentario.

- [ ] **Step 10: Punto de control**

```bash
git status --short
```

Sin commitear.

---

### Task 2: Cliente Apollo, tokens y URL

**Files:**
- Create: `src/lib/platform-url.ts`, `src/lib/auth-storage.ts`, `src/lib/apollo.tsx`, `src/utils/constants.ts`

**Interfaces:**
- Consumes: las dependencias de la Task 1.
- Produces:
  - `apiUrl: string` desde `@/lib/platform-url`.
  - `authStorage` con `getAccessToken()`, `setAccessToken(t)`, `getRefreshToken()`, `setRefreshToken(t)`, `clear()`, todas `Promise`.
  - `ApolloWrapper` y `makeClient()` desde `@/lib/apollo`.
  - `OK = "ok"` desde `@/utils/constants`.

  Lo consumen las tareas 3, 4, 5 y todas las de pantallas.

- [ ] **Step 1: Mirar cómo lo hace la referencia**

```bash
cat "/c/Users/jeffersondev/Documents/trainme/frontend/apps/institutions/lib/apollo.tsx"
```

Fíjate en `defaultOptions` con `fetchPolicy: "no-cache"` y `errorPolicy: "all"`, y en el `authLink` con `setContext`. Eso es lo que replicamos. **Lo que no replicamos** es `BatchHttpLink` ni nada de `@apollo/experimental-nextjs-app-support`: eso es de Next.js.

- [ ] **Step 2: La URL**

```ts
// src/lib/platform-url.ts
import { Platform } from "react-native";

/**
 * URL del backend. En emulador Android, 10.0.2.2 es el localhost de la maquina
 * anfitriona. Para un dispositivo fisico hay que poner la IP de la LAN en
 * EXPO_PUBLIC_API_URL, porque el telefono no ve el localhost del ordenador.
 */
export const apiUrl = ((): string => {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv;
  if (Platform.OS === "android") return "http://10.0.2.2:3000/graphql";
  return "http://localhost:3000/graphql";
})();
```

- [ ] **Step 3: Los tokens**

```ts
// src/lib/auth-storage.ts
import * as SecureStore from "expo-secure-store";

const ACCESS = "accessToken";
const REFRESH = "refreshToken";

/**
 * Los tokens van en SecureStore (Keychain en iOS, EncryptedSharedPreferences en
 * Android), no en AsyncStorage: AsyncStorage es texto plano.
 */
export const authStorage = {
  getAccessToken: (): Promise<string | null> => SecureStore.getItemAsync(ACCESS),
  setAccessToken: (token: string): Promise<void> => SecureStore.setItemAsync(ACCESS, token),
  getRefreshToken: (): Promise<string | null> => SecureStore.getItemAsync(REFRESH),
  setRefreshToken: (token: string): Promise<void> => SecureStore.setItemAsync(REFRESH, token),
  clear: async (): Promise<void> => {
    await SecureStore.deleteItemAsync(ACCESS);
    await SecureStore.deleteItemAsync(REFRESH);
  },
};
```

- [ ] **Step 4: Las constantes**

```ts
// src/utils/constants.ts

/** Valor de `status` que devuelven las mutations con SuccessResponse. */
export const OK = "ok";
```

- [ ] **Step 5: El cliente**

```tsx
// src/lib/apollo.tsx
import React from "react";
import { ApolloClient, ApolloProvider, HttpLink, InMemoryCache, from } from "@apollo/client";
import { setContext } from "@apollo/client/link/context";

import { authStorage } from "@/lib/auth-storage";
import { apiUrl } from "@/lib/platform-url";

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

/**
 * Sin cache, igual que trainme. La consecuencia es deliberada: el app no
 * funciona sin conexion ni para leer, y cada pantalla pide sus datos al montarse.
 * InMemoryCache sigue siendo obligatoria para Apollo aunque no se use, porque
 * fetchPolicy "no-cache" la deja sin efecto.
 */
export const makeClient = (): ApolloClient<unknown> =>
  new ApolloClient({
    cache: new InMemoryCache(),
    link: from([authLink, httpLink]),
    defaultOptions: {
      watchQuery: { fetchPolicy: "no-cache", errorPolicy: "all" },
      query: { fetchPolicy: "no-cache", errorPolicy: "all" },
    },
  });

export const client = makeClient();

export const ApolloWrapper = ({ children }: React.PropsWithChildren) => (
  <ApolloProvider client={client}>{children}</ApolloProvider>
);
```

El `errorLink` con el refresh de token lo añade la Task 3; aquí la cadena es solo `authLink → httpLink`.

- [ ] **Step 6: Verificar**

```bash
npx tsc --noEmit
```

Esperado: **cero errores**, validado con la sonda descrita en "Estado de partida, medido".

- [ ] **Step 7: Punto de control**

```bash
git status --short
```

Sin commitear.

---

### Task 3: Refresh de token en el `errorLink`

El access token dura 15 minutos. Sin esto, el usuario tendría que volver a entrar cada cuarto de hora.

**Files:**
- Modify: `src/lib/apollo.tsx`
- Create: `src/lib/session-events.ts`

**Interfaces:**
- Consumes: `authStorage` de la Task 2.
- Produces: `sessionEvents` con `onExpired(cb)` y `emitExpired()`, que el `AuthGate` de la Task 6 escucha para volver al login.

- [ ] **Step 1: El bus de eventos de sesión**

El `errorLink` vive fuera de React y necesita avisar al `AuthGate` cuando la sesión muere. Un emisor mínimo, sin librerías:

```ts
// src/lib/session-events.ts

type Listener = () => void;

const listeners = new Set<Listener>();

/**
 * Puente entre el errorLink (que vive fuera de React) y el AuthGate. Cuando el
 * refresh falla, la sesion esta muerta y hay que volver al login.
 */
export const sessionEvents = {
  onExpired: (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  emitExpired: (): void => {
    listeners.forEach((listener) => listener());
  },
};
```

- [ ] **Step 2: El `errorLink` con refresh**

En `src/lib/apollo.tsx`, añade antes de `makeClient`:

```tsx
import { onError } from "@apollo/client/link/error";
import { Observable } from "@apollo/client/utilities";
import Toast from "react-native-toast-message";

import { sessionEvents } from "@/lib/session-events";

/**
 * Promesa compartida del refresh. Si cinco queries fallan a la vez con
 * UNAUTHENTICATED, solo una pide el token nuevo y las demas esperan a esa misma
 * promesa. Sin esto se dispararian cinco refresh en paralelo y la deteccion de
 * reuso del backend revocaria toda la sesion.
 */
let refreshing: Promise<string | null> | null = null;

const refreshAccessToken = async (): Promise<string | null> => {
  const refreshToken = await authStorage.getRefreshToken();
  if (!refreshToken) return null;

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `mutation refreshToken($refreshToken: String!) {
        refreshToken(refreshToken: $refreshToken) { accessToken refreshToken }
      }`,
      variables: { refreshToken },
    }),
  });

  const body = (await response.json()) as {
    data?: { refreshToken?: { accessToken: string; refreshToken: string } };
  };
  const tokens = body.data?.refreshToken;
  if (!tokens) return null;

  await authStorage.setAccessToken(tokens.accessToken);
  await authStorage.setRefreshToken(tokens.refreshToken);
  return tokens.accessToken;
};

const MENSAJES: Record<string, string> = {
  NOT_FOUND: "No encontramos lo que buscabas",
  FORBIDDEN: "No tienes permiso para esto",
  BAD_REQUEST: "Revisa los datos que enviaste",
  CONFLICT: "Ese registro ya existe",
  TOO_MANY_REQUESTS: "Demasiados intentos, espera un momento",
};

const errorLink = onError(({ graphQLErrors, networkError, operation, forward }) => {
  const unauthenticated = graphQLErrors?.some(
    (error) => error.extensions?.code === "UNAUTHENTICATED",
  );

  if (unauthenticated) {
    return new Observable((observer) => {
      refreshing = refreshing ?? refreshAccessToken().finally(() => {
        refreshing = null;
      });

      refreshing
        .then(async (token) => {
          if (!token) {
            await authStorage.clear();
            sessionEvents.emitExpired();
            observer.complete();
            return;
          }
          operation.setContext(({ headers = {} }) => ({
            headers: { ...headers, authorization: `Bearer ${token}` },
          }));
          forward(operation).subscribe(observer);
        })
        .catch(() => observer.complete());
    });
  }

  const code = graphQLErrors?.[0]?.extensions?.code as string | undefined;
  if (code && MENSAJES[code]) {
    Toast.show({ type: "error", text1: MENSAJES[code] });
  } else if (networkError) {
    Toast.show({ type: "error", text1: "Sin conexion con el servidor" });
  }

  return undefined;
});
```

Y cambia la cadena en `makeClient`:

```tsx
    link: from([errorLink, authLink, httpLink]),
```

**El orden importa**: `errorLink` primero, para que vea los errores de todo lo que viene después.

- [ ] **Step 2b: Los mensajes al i18n**

El mapa `MENSAJES` de arriba está en español a pelo para que el ejemplo se entienda. **Muévelo a `src/locales`** como el resto de los textos, y usa la función de traducción. Mira cómo lo hacen los demás archivos del app antes de decidir la forma.

- [ ] **Step 3: Verificar que compila**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Verificar el refresh de verdad**

Esto no se puede comprobar leyendo. Necesitas el backend corriendo (`cd ../backend && yarn start:dev`) y el emulador:

1. Entra en la app y navega un poco.
2. Corrompe el access token a mano para forzar el 401. Añade temporalmente en `App.tsx`, tras el login, un `authStorage.setAccessToken("token-invalido")`.
3. Navega a otra pantalla. **Esperado: la petición falla, el `errorLink` pide un token nuevo con el refresh, reintenta, y la pantalla carga con normalidad.** No debes ver el login.
4. Ahora corrompe también el refresh token. Navega otra vez. **Esperado: vuelves al login.**
5. Quita el código temporal.

Pega lo que observaste en cada paso. **Este es el paso que más fácil se da por bueno sin probar, y es el que deja al usuario fuera de la app cada 15 minutos si está mal.**

- [ ] **Step 5: Punto de control**

```bash
git status --short
```

Sin commitear.

---

## Fase 1 — Entrada a la app

### Task 4: Documentos y pantallas de autenticación

**Files:**
- Create: `src/graphql/auth/authMutations.graphql`, `src/features/auth/useAuth.ts`, `src/features/auth/LoginScreen.tsx`, `src/features/auth/RegisterScreen.tsx`

**Interfaces:**
- Consumes: `authStorage`, `client` de la Task 2.
- Produces: `useAuth()` con `login(email, password)`, `register(input)`, `logout()`. Lo consumen las tareas 5 y 15.

- [ ] **Step 1: Los documentos**

```graphql
# src/graphql/auth/authMutations.graphql
mutation register($input: RegisterInput!) {
  register(input: $input) {
    accessToken
    refreshToken
    user {
      uuid
      email
      firstName
      lastName
      currency
      timezone
    }
  }
}

mutation login($input: LoginInput!) {
  login(input: $input) {
    accessToken
    refreshToken
    user {
      uuid
      email
      firstName
      lastName
      currency
      timezone
    }
  }
}

mutation logout {
  logout {
    status
  }
}

mutation changePassword($input: ChangePasswordInput!) {
  changePassword(input: $input) {
    status
    message
  }
}
```

```bash
yarn codegen
```

Esperado: aparecen `useRegisterMutation`, `useLoginMutation`, `useLogoutMutation`, `useChangePasswordMutation`.

- [ ] **Step 2: El hook de sesión**

```ts
// src/features/auth/useAuth.ts
import { useLoginMutation, useLogoutMutation, useRegisterMutation } from "@/graphql/generated/schema";
import { authStorage } from "@/lib/auth-storage";
import { client } from "@/lib/apollo";
```

Expón `login`, `register` y `logout`. Los tres guardan o borran los tokens y después llaman a `client.resetStore()` para que ninguna query en vuelo siga con el token viejo.

**En `register`, manda la zona horaria del dispositivo.** El backend la usa para el recordatorio diario y para el corte de mes. Se obtiene con `Intl.DateTimeFormat().resolvedOptions().timeZone`, que en React Native devuelve el nombre IANA (`America/Guatemala`).

**En `logout`, llama a la mutation ANTES de borrar los tokens**, porque necesita el token para autenticarse. Si falla, borra igual: el usuario quiere salir.

- [ ] **Step 3: Las pantallas**

`LoginScreen` con correo y contraseña; `RegisterScreen` con correo, contraseña, nombre, apellido y moneda. Valida con `react-hook-form` + `zod`, que ya están instalados.

**Reutiliza lo que ya existe**: mira `src/features/goals/components/goals/useGoalForm.ts` para ver cómo el proyecto monta sus formularios, y `src/shared/components/common/` para los componentes de entrada. Un formulario nuevo que duplique uno del proyecto es un defecto.

La moneda es un selector con los 14 valores del enum `Currency` generado. **No escribas la lista a mano**: sale del schema.

Las dos pantallas necesitan estado de carga (botón deshabilitado mientras la mutation vuela) y de error (el mensaje del backend, vía Toast).

- [ ] **Step 4: Verificar que compila**

```bash
npx tsc --noEmit
yarn codegen
```

- [ ] **Step 5: Punto de control**

```bash
git status --short
```

Sin commitear.

---

### Task 5: `SessionProvider` — el usuario y su configuración

Sin caché, si cada pantalla pidiera `me` y `myConfig` por su cuenta, el tema y la moneda se recargarían en cada navegación. Este contexto los trae una vez.

**Files:**
- Create: `src/graphql/session/sessionMutations.graphql`, `src/context/session.tsx`
- Modify: `src/graphql/session/sessionQueries.graphql`

**Interfaces:**
- Consumes: los hooks generados.
- Produces: `useSession()` con `{ user, config, loading, error, refetch }`. **Lo consumen todas las pantallas** para el tema, la moneda, el modo y el idioma.

- [ ] **Step 1: Completar los documentos de sesión**

En `src/graphql/session/sessionQueries.graphql`, junto a la query `me` que ya escribiste, añade:

```graphql
query myConfig {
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

Y en `src/graphql/session/sessionMutations.graphql`:

```graphql
mutation updateMe($input: UpdateUserInput!) {
  updateMe(input: $input) {
    uuid
    firstName
    lastName
    currency
    timezone
    avatarUrl
  }
}

mutation updateMyConfig($input: UpdateUsersConfigInput!) {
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
  }
}
```

```bash
yarn codegen
```

- [ ] **Step 2: El provider**

```tsx
// src/context/session.tsx
```

`SessionProvider` ejecuta `useMeQuery` y `useMyConfigQuery`, y expone por contexto `{ user, config, loading, error, refetch }` donde `refetch` recarga las dos.

**Los tipos se derivan, no se escriben:**

```ts
import type { MeQuery, MyConfigQuery } from "@/graphql/generated/schema";

export type SessionUser = MeQuery["me"];
export type SessionConfig = MyConfigQuery["myConfig"];
```

`useSession()` lanza si se usa fuera del provider — un error claro en desarrollo vale más que un `undefined` silencioso.

- [ ] **Step 3: Verificar**

```bash
npx tsc --noEmit
```

- [ ] **Step 4: Punto de control**

```bash
git status --short
```

Sin commitear.

---

### Task 6: `AuthGate` y el nuevo `App.tsx`

**Files:**
- Create: `src/features/auth/AuthGate.tsx`
- Modify: `App.tsx`

**Interfaces:**
- Consumes: `ApolloWrapper`, `authStorage`, `sessionEvents`, `SessionProvider`, las pantallas de auth.
- Produces: el árbol de arranque definitivo. Lo consumen todas las pantallas, que a partir de aquí pueden dar por hecho que hay sesión.

- [ ] **Step 1: Leer `App.tsx` entero antes de tocarlo**

```bash
cat App.tsx
```

Hoy hace cinco cosas que **todas se conservan**: la pantalla de splash, el bloqueo biométrico con re-bloqueo al volver del fondo (el listener de `AppState`), el onboarding, el `NavigationContainer` con su configuración de deep links, y el `Toast` global más el handler de notificaciones. **Anótalas y compruébalas una por una al terminar.**

Ese listener de `AppState` tiene un detalle que ya está bien y es fácil de romper: la comprobación `appState.current.match(/inactive|background/)`. Sin ella, o se bloquea en bucle o deja de bloquearse. **No la toques.**

- [ ] **Step 2: El árbol nuevo**

```
App.tsx
└─ ApolloWrapper
   └─ AuthGate                      lee SecureStore al montar
      ├─ sin token  → LoginScreen / RegisterScreen
      └─ con token  → SessionProvider
                      └─ bloqueo biometrico → onboarding → MainNavigator
```

El bloqueo biométrico va **después** de la sesión, no antes: si no hay sesión no hay nada que proteger. Y el onboarding ahora se decide por `config.hasSeenOnboarding`, que viene del servidor, no por una bandera local.

- [ ] **Step 3: El `AuthGate`**

Al montar, lee el access token de SecureStore. Mientras lee, muestra la splash. Se suscribe a `sessionEvents.onExpired` para volver al login cuando el refresh falle, **y cancela la suscripción al desmontar** — un listener que sobrevive al desmontaje es una fuga.

- [ ] **Step 4: El aviso de datos locales**

Si `AsyncStorage` tiene datos en `golspay-storage` (el store viejo, con la errata "gols"), avisa antes del primer login de que se van a perder, y bórralos al entrar. El usuario tiene que poder cancelar.

- [ ] **Step 5: Verificar en el emulador**

Con el backend corriendo:

1. Arranca la app sin sesión. **Esperado: pantalla de login.**
2. Regístrate. **Esperado: entras, y en la base hay un usuario con tu zona horaria.** Compruébalo desde `../backend`:

```bash
node -e "
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'commonjs' } });
require('tsconfig-paths/register');
const ds = require('./ormconfig').default;
(async () => { await ds.initialize(); console.log(JSON.stringify(await ds.query('SELECT email, timezone, currency FROM users ORDER BY id DESC LIMIT 3'), null, 2)); await ds.destroy(); })().catch((e) => { console.error(e.message); process.exit(1); });
"
```

3. Cierra la app y ábrela. **Esperado: sigues dentro**, porque el token está en SecureStore.
4. Sal con el botón de salir y vuelve a entrar.
5. Comprueba que el bloqueo biométrico sigue funcionando: actívalo en Ajustes, manda la app al fondo y vuelve.

Pega lo observado en cada paso.

- [ ] **Step 6: Punto de control**

```bash
git status --short
```

Sin commitear.

---

### Task 7: El tema y la moneda, de Zustand al contexto

Esta tarea es la que desbloquea todas las demás: mientras `useColors()` dependa del store, ninguna pantalla se puede migrar.

**Files:**
- Modify: `src/utils/colors.ts`, `src/shared/components/common/Layout.tsx`, `src/shared/components/common/Tabs.tsx`, `src/shared/components/common/ModeTransitionSplash.tsx`, `src/shared/components/common/DatePicker.tsx`, `src/navigation/MainNavigator.tsx`, `src/shared/screens/OnboardingScreen.tsx`, `src/features/settings/screens/HelpScreen.tsx`

**Interfaces:**
- Consumes: `useSession()` de la Task 5.
- Produces: `useColors()` alimentado por el contexto. Lo consumen todas las pantallas.

- [ ] **Step 1: Ver quién depende de qué**

```bash
grep -n "useStore" src/utils/colors.ts src/shared/components/common/*.tsx src/navigation/MainNavigator.tsx src/shared/screens/OnboardingScreen.tsx src/features/settings/screens/HelpScreen.tsx
```

Anota qué lee cada uno: unos usan `themeMode`, otros `theme.accentColor`, otros `appMode` o `language`.

- [ ] **Step 2: Entender las dos capas de tema antes de tocarlas**

Es el error más fácil de cometer en este proyecto y está documentado en su `CLAUDE.md`:

- **`themeMode`** (`LIGHT` / `DARK`) elige la paleta en `src/utils/colors.ts`. Se usa vía `useColors()` para superficies, texto y bordes.
- **`accentColor`, `sidebarColor`, `buttonColor`, `backgroundColor`, `cardStyle`** son la personalización del usuario. Se usan para acentos de marca y botones.

**No los mezcles.** Un fondo que use `accentColor` o un botón que use `colors.background` está mal.

Ojo con el casing: el backend devuelve `LIGHT` y `DARK`, el código actual compara con `"light"`. Todas esas comparaciones cambian.

- [ ] **Step 3: Migrar `useColors()`**

Que lea `themeMode` de `useSession()` en vez del store. La firma pública no cambia, así que sus consumidores no se enteran.

**Con una excepción importante: `useColors()` debe funcionar sin sesión.** Las pantallas de login y registro lo llaman, y ahí todavía no hay usuario ni configuración. Si `useSession()` lanza fuera del provider, o si devuelve `config` nula sin que lo contemples, el login deja de pintar.

Haz que caiga en `LIGHT` cuando no haya sesión, y compruébalo explícitamente en el Step 5 de esta tarea: la pantalla de login tiene que seguir pintando. El color de marca de esas pantallas ya no sale del tema, sale de `DEFAULT_ACCENT_COLOR` en `src/utils/colors.ts`, que introdujo la Task 4.

- [ ] **Step 4: Migrar los otros siete archivos**

Sustituye `useStore()` por `useSession()` en cada uno. Los que leen `appMode` o `language` los sacan de `config`.

`OnboardingScreen` llamaba a `completeOnboarding()` del store; ahora llama a `updateMyConfig({ hasSeenOnboarding: true })` y luego al `refetch` de la sesión.

- [ ] **Step 5: Verificar**

```bash
npx tsc --noEmit
```

Esperado: **los errores que quedan son de las pantallas que aún usan el store**, no de estos ocho archivos. Eso es correcto: las pantallas se migran en las fases siguientes. Anota cuántos errores quedan.

- [ ] **Step 6: Verificar en el emulador**

Arranca y comprueba que la app pinta con los colores correctos, que el cambio de claro a oscuro funciona desde Ajustes, y que la barra de pestañas y el menú lateral conservan su aspecto.

**Fíjate bien en que no haya parpadeo de tema al navegar**: si lo hay, alguna pantalla está pidiendo `myConfig` por su cuenta en vez de leer el contexto.

- [ ] **Step 7: Punto de control**

```bash
git status --short
```

Sin commitear.

---

## Fase 2 — Módulo Metas

### Task 8: Documentos de Metas

**Files:**
- Create: `src/graphql/goals/goalsQueries.graphql`, `src/graphql/goals/goalsMutations.graphql`

**Interfaces:**
- Produces: los hooks de Metas y los tipos derivables. Los consumen las tareas 9 a 12.

- [ ] **Step 1: Las queries**

```graphql
# src/graphql/goals/goalsQueries.graphql
query goals($filter: GoalFilter) {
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
    completedAt
    createdAt
  }
}

query goalTransactions($goalUuid: ID) {
  goalTransactions(goalUuid: $goalUuid) {
    uuid
    goalUuid
    amount
    type
    note
    photoUrl
    createdAt
  }
}

query goalsHistory($filter: HistoryGoalsFilter, $pagination: CursorPaginationInput) {
  goalsHistory(filter: $filter, pagination: $pagination) {
    pageInfo {
      hasNextPage
      endCursor
    }
    nodes {
      uuid
      occurredAt
      action
      goalUuid
      goalName
      transactionUuid
      amount
    }
  }
}

query goalsAnalyticsRange($from: String!, $to: String!) {
  goalsAnalyticsRange(from: $from, to: $to) {
    yearMonth
    totalDeposits
    totalWithdrawals
    netSavings
    goalsCreated
    goalsCompleted
    activeGoals
    topCategory
  }
}
```

**Comprueba los nombres contra el schema real** antes de dar esto por bueno:

```bash
grep -n "input HistoryGoalsFilter" -A8 ../backend/src/schema.gql
grep -n "input CursorPaginationInput" -A6 ../backend/src/schema.gql
grep -n "type HistoryGoalsConnection" -A6 ../backend/src/schema.gql
```

Si algo no cuadra, **manda el schema**, no el documento.

- [ ] **Step 2: Las mutations**

```graphql
# src/graphql/goals/goalsMutations.graphql
mutation createGoal($input: CreateGoalInput!) {
  createGoal(input: $input) {
    uuid
    name
    targetAmount
    currentAmount
    status
  }
}

mutation updateGoal($uuid: ID!, $input: UpdateGoalInput!) {
  updateGoal(uuid: $uuid, input: $input) {
    uuid
    name
    targetAmount
    currentAmount
    status
    targetDate
    category
  }
}

mutation deleteGoal($uuid: ID!) {
  deleteGoal(uuid: $uuid) {
    status
    uuid
  }
}

mutation createGoalTransaction($input: CreateGoalTransactionInput!) {
  createGoalTransaction(input: $input) {
    uuid
    goalUuid
    amount
    type
    createdAt
  }
}

mutation deleteGoalTransaction($uuid: ID!) {
  deleteGoalTransaction(uuid: $uuid) {
    status
    uuid
  }
}
```

- [ ] **Step 3: Generar y verificar**

```bash
yarn codegen
grep -c "useGoalsQuery\|useCreateGoalMutation\|useGoalTransactionsQuery\|useGoalsHistoryQuery" src/graphql/generated/schema.ts
```

- [ ] **Step 4: Punto de control**

```bash
git status --short
```

---

### Task 9: Pantalla Inicio (Dashboard)

Es la pantalla más compleja del app y la que más cosas toca, así que va sola.

**Files:**
- Modify: `src/features/goals/screens/Dashboard.tsx`, `src/features/goals/components/dashboard/useAvailableSummary.ts`, `src/features/goals/components/dashboard/DepositModal.tsx`, `src/features/goals/components/dashboard/useDepositForm.ts`
- Create: `src/features/goals/types.ts`

**Interfaces:**
- Consumes: los hooks de la Task 8, `useSession()` de la Task 5.
- Produces: `Goal` y `GoalTransaction` derivados en `src/features/goals/types.ts`. Los consumen las tareas 10, 11 y 12.

- [ ] **Step 1: Leer la pantalla actual entera**

```bash
cat src/features/goals/screens/Dashboard.tsx
cat src/features/goals/components/dashboard/useAvailableSummary.ts
```

Anota qué lee del store y qué calcula. Hoy usa `goals`, `transactions`, `user`, `theme`, `incomes`, `fixedExpenses`, `monthStates` y `monthIncomeStates`, y calcula la racha, el ritmo de cada meta y el disponible del mes.

- [ ] **Step 2: Los tipos derivados**

```ts
// src/features/goals/types.ts
import type { GoalsQuery, GoalTransactionsQuery } from "@/graphql/generated/schema";

/** Una meta tal como la devuelve la query `goals`. */
export type Goal = NonNullable<GoalsQuery["goals"]>[number];

/** Un abono o retiro tal como lo devuelve `goalTransactions`. */
export type GoalTransaction = NonNullable<GoalTransactionsQuery["goalTransactions"]>[number];
```

- [ ] **Step 3: Migrar la pantalla**

```tsx
const { data, loading, error, refetch } = useGoalsQuery();
const { data: txData, refetch: refetchTx } = useGoalTransactionsQuery();
const { user } = useSession();
```

`goalTransactions` sin `goalUuid` devuelve **todas** las transacciones del usuario, que es lo que la racha necesita.

- [ ] **Step 4: Los cálculos que se quedan**

`computeStreak`, `computePace` y `useAvailableSummary` **siguen en el app**: son aritmética pura sobre datos que la pantalla ya tiene. Lo único que cambia es de dónde les llegan los datos y el casing de los enums.

En `computeStreak` y `computeGoalStats`, el filtro `t.type === "deposit"` pasa a `"DEPOSIT"`. En `computePace`, `goal.status === "completed"` pasa a `"COMPLETED"`.

- [ ] **Step 5: El disponible del mes, que cruza a Finanzas**

`useAvailableSummary` necesita los gastos e ingresos del mes. **Es correcto y deliberado** que una pantalla de Metas consulte también las queries de Finanzas: lo que no debe pasar es que el backend mezcle los dominios, y eso ya está garantizado.

Pasa a usar `useExpenseMonthPlanQuery` y `useIncomeMonthPlanQuery` del mes actual. **Esos documentos son de la Task 13**: si aún no existen, deja esa tarjeta detrás de una bandera y termínala al llegar allí. Anótalo.

El mes actual se calcula con la zona del usuario, que viene en `user.timezone`.

- [ ] **Step 6: El depósito**

`DepositModal` pasa a `useCreateGoalTransactionMutation`. Tras el éxito, `refetch()` de metas y transacciones.

**Comprueba el resultado antes de dar por buena la operación.** Si falla, Toast de error y **no cierres el modal**: el usuario perdería lo que escribió.

- [ ] **Step 7: Los tres estados**

- **Cargando**: un indicador mientras `loading`.
- **Error**: mensaje con botón de reintentar que llame a `refetch()`. Sin caché, esto se va a ver.
- **Vacío**: `DashboardEmptyState`, que ya existe. No lo dupliques.

- [ ] **Step 8: Verificar**

```bash
npx tsc --noEmit
```

Y en el emulador, con el backend corriendo: crear una meta, abonar, ver el total actualizado sin recargar a mano, y comprobar que salen la racha y el ritmo. **Apaga el backend y comprueba que sale el error con su botón de reintentar, no una pantalla en blanco.**

- [ ] **Step 9: Punto de control**

```bash
git status --short
```

---

### Task 10: Pantalla Metas

**Files:**
- Modify: `src/features/goals/screens/GoalsScreen.tsx`, `src/features/goals/components/goals/GoalFormModal.tsx`, `src/features/goals/components/goals/useGoalForm.ts`, `src/features/goals/components/goals/GoalRowActions.tsx`, `src/utils/data.ts`

> **El catálogo de categorías NO se toca aquí.** `getCategory` sigue siendo un puente que acepta la clave en cualquier caja. Migrarlo al enum obliga a renombrar las claves de i18n a MAYÚSCULAS, y eso rompe toda pantalla que aún lea la categoría del store. Se cierra en la **Task 17.5**, cuando ya no queda ninguna.

> **Hueco detectado en la Task 7, ciérralo aquí.** `src/utils/data.ts` nunca se migró:
> `getScreensForMode`, `getHomeRouteForMode` y `APP_MODES` siguen usando las claves
> viejas `"goals"`/`"finance"` y el tipo de `src/types/index.ts`, que se borra en la
> Task 18. Mientras tanto, `Layout.tsx` y `MainNavigator.tsx` convierten el enum al
> formato viejo con un ternario en el punto de uso.
>
> Mismo trato que `categories.ts`: **actualiza las claves al enum `AppMode`, no
> dupliques el mapa**. Al hacerlo, esos dos ternarios desaparecen — bórralos. Ojo
> también con las claves de i18n `nav.mode_goals` / `nav.mode_finance`, que están
> indexadas por el id viejo.

**Interfaces:**
- Consumes: los hooks de la Task 8, los tipos de la Task 9.

- [ ] **Step 1: Leer la pantalla y su formulario**

- [ ] **Step 2: Migrar**

`useGoalsQuery` para la lista; `useCreateGoalMutation`, `useUpdateGoalMutation` y `useDeleteGoalMutation` para las acciones. Tras cada una, `refetch()`.

`deleteGoal` devuelve `SuccessResponse`: comprueba `res.data?.deleteGoal.status === OK` con la constante de `@/utils/constants`.

- [ ] **Step 3: Las categorías**

El selector usa el enum `GoalCategory` generado, en MAYÚSCULAS. `src/utils/categories.ts` tiene las etiquetas y colores indexados por las claves en minúsculas: **actualiza las claves, no dupliques el mapa.**

- [ ] **Step 4: Los tres estados y verificación**

```bash
npx tsc --noEmit
```

En el emulador: crear, editar y borrar una meta, comprobando que la lista se refresca sola.

- [ ] **Step 5: Punto de control**

```bash
git status --short
```

---

### Task 11: Pantallas Historial y Estadísticas

**Files:**
- Modify: `src/features/goals/screens/HistoryScreen.tsx`, `src/screens/StatsScreen.tsx`, `src/features/goals/components/history/StatsModal.tsx`, `src/features/goals/components/history/computeGoalStats.ts`

**Interfaces:**
- Consumes: `useGoalsHistoryQuery`, `useGoalTransactionsQuery`.

- [ ] **Step 1: El historial con paginación por cursor**

`useGoalsHistoryQuery({ variables: { pagination: { first: 20 } } })`. Para la página siguiente, `fetchMore` con el `endCursor` de `pageInfo`.

**Sin caché, `fetchMore` no acumula solo**: tienes que concatenar los `nodes` en el estado de la pantalla. (Ojo: la conexión **no es Relay**. Es `{ pageInfo, nodes }`, sin `edges` ni `node`; verificado contra el schema en la Task 8.) Es la diferencia con el patrón habitual de Apollo, y si no lo haces la segunda página **reemplaza** a la primera en vez de añadirse.

- [ ] **Step 2: Las estadísticas por meta**

`computeGoalStats(goal, txs)` se queda tal cual: es aritmética pura. Los datos llegan de `useGoalTransactionsQuery({ variables: { goalUuid } })`.

`StatsScreen` también calcula logros con `computeAchievements`. **Eso se queda en el app**: los logros están fuera del alcance del backend. Solo cambia el casing de los enums que consulta.

- [ ] **Step 3: Los tres estados y verificación**

```bash
npx tsc --noEmit
```

En el emulador: ver el historial, cargar una segunda página y comprobar que **se añade** en vez de sustituir, y abrir las estadísticas de una meta.

- [ ] **Step 4: Punto de control**

```bash
git status --short
```

---

### Task 12: Pantalla Analíticas

**Files:**
- Modify: `src/features/goals/screens/AnalyticsScreen.tsx`, `src/features/goals/components/analytics/useAnalyticsData.ts`

**Interfaces:**
- Consumes: `useGoalsAnalyticsRangeQuery`, `useGoalsQuery`.

> **El backend devuelve sólo los meses CON datos** (verificado en la Task 8: se pidieron 6 meses y volvió 1 elemento). Si pintas el array tal cual, la gráfica sale corrida, porque los meses vacíos no aparecen en vez de valer cero. **Rellena la serie a cero en el cliente** para todo el rango pedido, y ordénala. `goalsAnalytics` además puede venir `null` entero.

- [ ] **Step 1: Leer `useAnalyticsData` entero**

Hoy calcula dos cosas distintas: los depósitos de los últimos seis meses (desde las transacciones) y la distribución por categoría (desde `goal.currentAmount`).

- [ ] **Step 2: Repartir**

- **Los seis meses vienen del servidor**: `useGoalsAnalyticsRangeQuery` con `from` y `to` calculados desde el mes actual en la zona del usuario. El backend ya tiene esos agregados y son más fiables que recalcularlos.
- **La distribución por categoría se queda en el app**: sale de `goals`, que la pantalla ya tiene.

- [ ] **Step 3: Los tres estados y verificación**

```bash
npx tsc --noEmit
```

En el emulador: ver la gráfica de barras con datos reales y la de distribución. Comprueba que un mes sin movimientos sale a cero y no rompe la gráfica.

- [ ] **Step 4: Punto de control**

```bash
git status --short
```

---

## Fase 3 — Módulo Finanzas

**Antes de empezar esta fase, entiende el cambio de modelo**, porque no es solo cambiar de dónde vienen los datos.

Hoy el app deduce qué gastos aplican a un mes filtrando por `createdAt`, y guarda el estado de cada mes en dos mapas de identificadores (`monthStates`, `monthIncomeStates`). **Eso desaparece entero.** El backend ahora devuelve `expenseMonthPlan(monthKey)`: la lista ya filtrada por vigencia, cada ítem con su estado y su monto.

Y hay dos conceptos nuevos que la UI tiene que exponer:

- **`activeFromMonth` al crear**: desde qué mes aplica el gasto. Por defecto el mes actual, pero el usuario puede elegir otro.
- **Dar de baja con `endFixedExpense`**, que es distinto de borrar. La baja conserva el histórico; el borrado lo quita de todos los meses y es para "me equivoqué al crearlo".

### Task 13: Documentos de Finanzas

**Files:**
- Create: `src/graphql/finance/financeQueries.graphql`, `src/graphql/finance/financeMutations.graphql`

- [ ] **Step 1: Las queries**

```graphql
# src/graphql/finance/financeQueries.graphql
query fixedExpenses($includeEnded: Boolean) {
  fixedExpenses(includeEnded: $includeEnded) {
    uuid
    name
    amount
    dueDay
    category
    notes
    notifyEnabled
    activeFrom
    activeTo
    createdAt
  }
}

query incomes($includeEnded: Boolean) {
  incomes(includeEnded: $includeEnded) {
    uuid
    name
    amount
    receiveDay
    category
    notes
    notifyEnabled
    activeFrom
    activeTo
    createdAt
  }
}

query expenseMonthPlan($monthKey: String!) {
  expenseMonthPlan(monthKey: $monthKey) {
    monthKey
    items {
      expenseUuid
      name
      amount
      dueDay
      category
      notes
      notifyEnabled
      status
      paidAt
    }
  }
}

query incomeMonthPlan($monthKey: String!) {
  incomeMonthPlan(monthKey: $monthKey) {
    monthKey
    items {
      incomeUuid
      name
      amount
      receiveDay
      category
      notes
      notifyEnabled
      status
      receivedAt
    }
  }
}

query financeAnalytics($yearMonth: String) {
  financeAnalytics(yearMonth: $yearMonth) {
    yearMonth
    totalExpensesPlanned
    totalExpensesPaid
    totalExpensesSkipped
    totalIncomesPlanned
    totalIncomesReceived
    netCashFlow
    expensesByCategory
    incomesByCategory
  }
}

query financeHistory($filter: HistoryFinanceFilter, $pagination: CursorPaginationInput) {
  financeHistory(filter: $filter, pagination: $pagination) {
    pageInfo {
      hasNextPage
      endCursor
    }
    nodes {
      uuid
      occurredAt
      action
      entityUuid
      entityName
      amount
      monthKey
    }
  }
}
```

Contrasta los nombres con el schema antes de darlo por bueno:

```bash
grep -n "expenseMonthPlan\|incomeMonthPlan\|fixedExpenses\|financeAnalytics" ../backend/src/schema.gql
grep -n "type ExpenseMonthPlanItem" -A12 ../backend/src/schema.gql
```

- [ ] **Step 2: Las mutations**

Las diez: `createFixedExpense`, `updateFixedExpense`, `endFixedExpense`, `deleteFixedExpense`, `setExpenseMonthStatus` y sus cinco espejo de ingresos.

Fíjate en las firmas reales:

```bash
grep -nE "^  (createFixedExpense|updateFixedExpense|endFixedExpense|deleteFixedExpense|setExpenseMonthStatus|createIncome|updateIncome|endIncome|deleteIncome|setIncomeMonthStatus)" ../backend/src/schema.gql
```

`setExpenseMonthStatus` devuelve un `ExpenseMonthPlanItem`, **el mismo tipo que trae la query del plan**. Eso está hecho a propósito para que puedas pintar el resultado sin volver a pedir el mes entero, aunque con `refetch` también vale.

- [ ] **Step 3: Generar y verificar**

```bash
yarn codegen
grep -c "useExpenseMonthPlanQuery\|useSetExpenseMonthStatusMutation\|useEndFixedExpenseMutation" src/graphql/generated/schema.ts
```

- [ ] **Step 4: Punto de control**

```bash
git status --short
```

---

### Task 14: Pantalla Gastos

Es la que más cambia de todo el app, porque el modelo de datos cambió debajo.

**Files:**
- Modify: `src/features/finance/screens/ExpensesScreen.tsx`, `src/features/finance/components/expenses/ExpenseFormModal.tsx`, `src/features/finance/components/expenses/useExpenseForm.ts`, `src/features/finance/components/expenses/MonthCard.tsx`, `src/features/finance/components/expenses/ExpenseRow.tsx`, `src/features/finance/components/expenses/computeMonthSummary.ts`, `src/features/finance/components/expenses/getMonthsWithDebts.ts`
- Create: `src/features/finance/types.ts`

**Interfaces:**
- Consumes: los hooks de la Task 13.
- Produces: `ExpenseMonthPlanItem`, `FixedExpense`, `IncomeMonthPlanItem`, `Income` derivados. Los consumen las tareas 15 y 16.

- [ ] **Step 1: Leer lo que hay y anotar qué desaparece**

```bash
cat src/features/finance/screens/ExpensesScreen.tsx
cat src/features/finance/components/expenses/computeMonthSummary.ts
cat src/features/finance/components/expenses/getMonthsWithDebts.ts
```

`computeMonthSummary` recibe hoy `(expensesInMonth, monthState)` y cruza dos listas de identificadores. **Su firma cambia**: ahora recibe los `items` del plan, que ya traen el estado dentro. El cálculo se simplifica bastante.

`getMonthsWithDebts` deduce los meses a mostrar desde el `createdAt` más antiguo. Ahora se deduce desde el **`activeFrom` más antiguo** de `fixedExpenses`.

- [ ] **Step 2: Los tipos derivados**

```ts
// src/features/finance/types.ts
import type {
  ExpenseMonthPlanQuery,
  FixedExpensesQuery,
  IncomeMonthPlanQuery,
  IncomesQuery,
} from "@/graphql/generated/schema";

export type FixedExpense = NonNullable<FixedExpensesQuery["fixedExpenses"]>[number];
export type ExpenseMonthPlanItem =
  NonNullable<ExpenseMonthPlanQuery["expenseMonthPlan"]>["items"][number];
export type Income = NonNullable<IncomesQuery["incomes"]>[number];
export type IncomeMonthPlanItem =
  NonNullable<IncomeMonthPlanQuery["incomeMonthPlan"]>["items"][number];
```

- [ ] **Step 3: La pantalla**

Una query de plan **por cada mes visible**. Si la pantalla muestra varios meses a la vez, son varias queries; considera mostrar un mes a la vez con navegación, que sin caché es más honesto y más barato.

El check de pagado y el de omitir llaman a `useSetExpenseMonthStatusMutation` con `PAID`, `SKIPPED` o `PENDING`, y después `refetch()` del mes.

- [ ] **Step 4: El formulario, con los dos conceptos nuevos**

- **`activeFromMonth`** en el alta: un selector de mes, por defecto el actual. Es lo que decide desde cuándo aplica.
- **Dar de baja**: una acción distinta de borrar, que llama a `endFixedExpense` con el mes de baja. Explícale al usuario la diferencia en la UI — "dejar de pagarlo desde…" frente a "borrarlo, me equivoqué".

**`updateFixedExpense` ya no acepta la vigencia**: si la mandas, el schema generado ni siquiera te dejará compilar.

- [ ] **Step 5: Los tres estados y verificación**

```bash
npx tsc --noEmit
```

En el emulador, con el backend corriendo, comprueba el modelo nuevo de punta a punta:

1. Crea un gasto con mes de inicio en el pasado. **Aparece en ese mes y en los siguientes, no en los anteriores.**
2. Márcalo pagado en un mes. Sube su monto. **El mes pagado conserva el monto viejo; los demás muestran el nuevo.**
3. Dale de baja en un mes. **Desaparece de los meses siguientes y sigue en los anteriores con su estado.**
4. Omite un gasto un mes y comprueba que el resumen del mes lo descuenta.

Esos cuatro son los criterios de aceptación del spec. Pega lo observado.

- [ ] **Step 6: Punto de control**

```bash
git status --short
```

---

### Task 15: Pantallas Ingresos e Inicio de Finanzas

**Files:**
- Modify: `src/features/finance/screens/IncomesScreen.tsx`, `src/features/finance/screens/FinanceHomeScreen.tsx`, `src/features/finance/components/incomes/*`, `src/features/finance/components/finance-home/useFinanceHomeData.ts`

- [ ] **Step 1: Ingresos, espejo de gastos**

Mismo trabajo que la Task 14 con `incomeMonthPlan`, `setIncomeMonthStatus` y `endIncome`. Los estados son `RECEIVED`, `SKIPPED` y `PENDING`.

- [ ] **Step 2: Inicio de Finanzas**

`useFinanceHomeData` cruza hoy cuatro colecciones del store. Ahora son dos queries del mes actual: `expenseMonthPlan` e `incomeMonthPlan`. El cálculo del disponible se simplifica a sumar los ítems no omitidos de cada una.

- [ ] **Step 3: Los tres estados y verificación**

```bash
npx tsc --noEmit
```

En el emulador: ver el disponible del mes, marcar un ingreso recibido y comprobar que el saldo cambia.

- [ ] **Step 4: Punto de control**

```bash
git status --short
```

---

## Fase 4 — Ajustes y notificaciones

### Task 16: Ajustes y Personalización

**Files:**
- Modify: `src/features/settings/screens/ConfigurationScreen.tsx`, `src/features/settings/screens/PersonalizationScreen.tsx`, y los componentes de `src/features/settings/components/configuration/`
- Delete: `useGoogleDriveSync.ts`, `CloudBackupSection.tsx`, `DriveBackupsModal.tsx`, `useLocalBackup.ts`, `src/services/googleDrive.ts`

- [ ] **Step 1: Lo que se va**

Borra el respaldo en Google Drive y el export/import local, con sus secciones en la pantalla. El sync remoto los reemplaza.

- [ ] **Step 2: Lo que se conecta**

- **Perfil** (`ProfileSection`): `updateMe` con nombre y apellido.
- **Moneda** (`CurrencySection`): `updateMe` con `currency`.
- **Apariencia, idioma, modo, biometría, recordatorios**: `updateMyConfig`.
- **Salir**: llama al `logout()` de `useAuth`. **No reimplementes el aviso al gate**: `logout()` ya emite `sessionEvents.emitSessionEnded()` y usa `client.clearStore()`, así que la vuelta al login es automática. Si añades tu propia limpieza de tokens aquí, la duplicas.
- Tras cada mutation, el `refetch` de la sesión, para que el tema se aplique en toda la app.

- [ ] **Step 3: Lo que aparece**

- **Cerrar sesión**, que hoy no existe porque no había sesión. Llama al `logout` del `useAuth`.
- **Cambiar contraseña**, con `changePassword`.
- La **zona horaria**, editable, porque decide a qué hora llega el recordatorio.

- [ ] **Step 4: La zona de peligro**

`DangerZoneSection` llamaba a `clearAllData()` del store. Ese concepto ya no existe: los datos están en el servidor. Sustitúyelo por cerrar sesión, o quítalo. **No lo dejes llamando a algo que ya no borra nada** — sería un botón que miente.

- [ ] **Step 5: Verificación**

```bash
npx tsc --noEmit
```

En el emulador: cambiar el tema y ver que se aplica en toda la app, cambiar la moneda y ver que los importes se reformatean, cerrar sesión y volver a entrar.

- [ ] **Step 6: Punto de control**

```bash
git status --short
```

---

### Task 17: Notificaciones push

**Files:**
- Create: `src/graphql/push/pushMutations.graphql`
- Modify: `src/features/auth/useAuth.ts`, `App.tsx`
- Delete: `src/features/finance/components/expenses/useExpenseReminders.ts`, `src/features/finance/components/incomes/useIncomeReminders.ts`

- [ ] **Step 1: Los documentos**

```graphql
# src/graphql/push/pushMutations.graphql
mutation registerPushToken($input: RegisterPushTokenInput!) {
  registerPushToken(input: $input) {
    status
    uuid
  }
}

mutation unregisterPushToken($token: String!) {
  unregisterPushToken(token: $token) {
    status
  }
}
```

- [ ] **Step 2: Registrar el token tras entrar**

En `useAuth`, después de un login o un registro con éxito: pide permiso de notificaciones, obtén el token de Expo con `Notifications.getExpoPushTokenAsync({ projectId })` —el `projectId` sale de `Constants.expoConfig?.extra?.eas?.projectId`— y regístralo.

Si el usuario no da permiso, **no es un error**: simplemente no se registra y la app sigue.

- [ ] **Step 3: Dar de baja al salir**

En `logout`, llama a `unregisterPushToken` **antes** de borrar los tokens. Si falla porque no hay red, sigue adelante: el backend limpia solo los tokens muertos cuando Expo se lo dice.

- [ ] **Step 4: Borrar las notificaciones locales**

`useExpenseReminders` y `useIncomeReminders` programaban avisos en el dispositivo. Ahora los manda el backend. Bórralos y quita sus llamadas de las pantallas.

- [ ] **Step 5: Los toques en la notificación**

En `App.tsx`, `Notifications.addNotificationResponseReceivedListener` para navegar según el `data.type`: `goal_completed` a la meta, `upcoming_expenses` a Gastos, `daily_reminder` a Inicio.

**Devuelve la función de limpieza en el `useEffect`.** Un listener sin `remove()` se acumula en cada montaje.

- [ ] **Step 6: Verificación**

```bash
npx tsc --noEmit
```

En el emulador, tras entrar, comprueba en el backend que el token quedó registrado:

```bash
node -e "
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'commonjs' } });
require('tsconfig-paths/register');
const ds = require('./ormconfig').default;
(async () => { await ds.initialize(); console.log(JSON.stringify(await ds.query('SELECT \"userId\", platform, \"deviceName\" FROM push_tokens'), null, 2)); await ds.destroy(); })().catch((e) => { console.error(e.message); process.exit(1); });
"
```

**La entrega real de la notificación no se puede probar en Expo Go**: necesita un dev client o una build. Lo que sí se comprueba aquí es que el token se registra y se da de baja.

- [ ] **Step 7: Punto de control**

```bash
git status --short
```

---

## Fase 5 — Limpieza y cierre

### Task 17.5: Tipar i18n y retirar los `as any` de las claves

**Por qué va aquí y no antes.** Se intentó durante la Fase 2 y **hubo que revertirlo**: el
catálogo de traducciones indexa las categorías en minúscula (`goal_categories.tech`)
mientras el enum generado va en mayúscula (`GoalCategory.Tech = 'TECH'`). Renombrar las
claves antes de que TODAS las pantallas lean del API rompe en caliente las que todavía
sacan la categoría del store: buscarían una clave que ya no existe y pintarían el texto
crudo en pantalla. Por eso esta tarea va después de la 15, cuando ya no queda ninguna
pantalla sin migrar.

**Files:**
- Create: `src/types/i18next.d.ts`
- Modify: `src/locales/es.ts`, `src/locales/en.ts`, `src/utils/categories.ts`, `src/utils/expenseCategories.ts`, `src/utils/incomeCategories.ts`, y los ~20 sitios que hoy llevan `as any` en una clave

- [ ] **Step 1: Declarar el catálogo a i18next**

```ts
// src/types/i18next.d.ts
import type { es } from "@/locales/es";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof es };
  }
}
```

Con esto `t()` deja de aceptar cualquier string. El idioma de referencia es el español,
que es el `fallbackLng`; si `en` se desincroniza, lo caza el compilador.

- [ ] **Step 2: Alinear las claves de categoría con el enum**

Las tres secciones (`goal_categories`, `expenses.categories`, `incomes.categories`) pasan
a estar indexadas por el valor del enum, en MAYÚSCULAS. Y los tres catálogos
(`categories.ts`, `expenseCategories.ts`, `incomeCategories.ts`) importan el enum de
`@/graphql/generated/schema` en vez de `@/types`, con `id: GoalCategory.Tech` en lugar de
`id: "tech"`. Al hacerlo, `getCategory` deja de necesitar normalizar la caja.

- [ ] **Step 3: Concatenación fuera, plantilla dentro**

```ts
t(`goal_categories.${category.id}`)   // ✅ TypeScript resuelve la union y comprueba la clave
t("goal_categories." + category.id)   // ❌ concatenar produce `string`: no se puede comprobar
```

**Si el compilador dice que una clave no existe, NO le pongas un `as any` encima**: falta
de verdad. Ya aparecieron dos así (`history.empty_subtitle_has_goals` y su gemela), que se
estaban pintando en pantalla como texto crudo.

- [ ] **Step 4: Verificar**

`npx tsc --noEmit` a cero, validado con la sonda. Y `grep -rn "as any" src/ --include=*.tsx`
no debe devolver ninguna clave de i18n.

- [ ] **Step 5: En el dispositivo**

Recorre las pantallas con categorías (Metas, Gastos, Ingresos, Analíticas, Estadísticas) en
**los dos idiomas** y comprueba que ninguna muestra una clave cruda tipo
`goal_categories.TECH`. Es el fallo típico de esta tarea y no lo detecta el compilador.

---

### Task 18: Eliminar Zustand y los tipos manuales

Va al final a propósito: hasta que todas las pantallas estén migradas, borrar el store rompe la compilación en sitios que aún no tocaste.

**Files:**
- Delete: `src/store/` entero, `src/types/index.ts`, `src/screens/GoalFormScreen.tsx`
- Modify: `package.json`, `src/components/AchievementWatcher.tsx`, `src/lib/storage.ts`

- [ ] **Step 1: Comprobar que nadie usa ya el store**

```bash
grep -rn "useStore" src App.tsx
```

Esperado: `src/store/useStore.ts`, `src/components/AchievementWatcher.tsx` y
`src/screens/GoalFormScreen.tsx`. **Si aparece un cuarto, esa pantalla no se migró.**

`GoalFormScreen.tsx` está en la lista de borrado de esta misma tarea: es código
muerto, nadie lo importa, y el formulario de metas vivo es otro
(`components/goals/GoalFormModal.tsx` + `useGoalForm.ts`). La colisión de nombres
hace que parezca vivo en un `grep` rápido. **Tal como estaba escrita antes, esta
guarda no podía pasar nunca**, porque exigía que no apareciera un archivo que la
propia tarea borra.

- [ ] **Step 2: El vigilante de logros**

`AchievementWatcher` es el último consumidor. Pasa a leer metas y transacciones de sus hooks, y la marca de "ya notifiqué" de AsyncStorage:

```ts
// src/lib/storage.ts
import AsyncStorage from "@react-native-async-storage/async-storage";

const NOTIFIED = "goalspay-achievements-notified";

/** Logros que ya se le notificaron al usuario, para no repetir el aviso. */
export const notifiedAchievements = {
  read: async (): Promise<string[]> => {
    try {
      const raw = await AsyncStorage.getItem(NOTIFIED);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  },
  write: async (ids: string[]): Promise<void> => {
    try {
      await AsyncStorage.setItem(NOTIFIED, JSON.stringify(ids));
    } catch {
      // Si no se puede guardar, el peor caso es repetir un aviso. No vale la
      // pena romper la pantalla por eso.
    }
  },
};
```

- [ ] **Step 3: Borrar**

```bash
rm -rf src/store
rm src/types/index.ts
rm src/screens/GoalFormScreen.tsx
```

`src/types/navigation.ts` **se queda**: son las rutas de navegación, nada que ver con el backend. Comprueba que lo que importaba de `@/types` ahora importa de `@/types/navigation`.

- [ ] **Step 4: Quitar las dependencias**

```bash
yarn remove zustand uuid react-native-get-random-values
```

`uuid` se va porque el app ya no genera identificadores: los pone el backend. Comprueba antes que nadie lo importe:

```bash
grep -rn "uuid" src --include=*.ts --include=*.tsx | grep -v "Uuid\|uuid:" | head
```

- [ ] **Step 5: Verificación**

```bash
npx tsc --noEmit
```

Esperado: **cero errores**. Este es el momento en que el contador tiene que llegar a cero: ya no quedan pantallas por migrar.

- [ ] **Step 6: Punto de control**

```bash
git status --short
```

---

### Task 19: El widget de Android

**Files:**
- Modify: `src/widget/widgetTaskHandler.tsx`, `src/lib/storage.ts`, y la pantalla que lea metas

- [ ] **Step 1: Entender por qué esto necesita un apaño**

El widget se refresca **con la app cerrada**, así que no puede hacer queries autenticadas. Hoy lee el JSON del store bajo `golspay-storage`, que va a dejar de existir.

La solución: tras cada lectura de metas, la app escribe un bloque mínimo en AsyncStorage, y el widget lee ese bloque.

- [ ] **Step 2: El bloque**

Añade a `src/lib/storage.ts`:

```ts
const WIDGET = "goalspay-widget-v1";

export interface WidgetSnapshot {
  totalSaved: number;
  goalsCount: number;
  currency: string;
}

/** Lo minimo que el widget necesita, porque se refresca con la app cerrada. */
export const widgetSnapshot = {
  write: async (snapshot: WidgetSnapshot): Promise<void> => {
    try {
      await AsyncStorage.setItem(WIDGET, JSON.stringify(snapshot));
    } catch {
      // El widget mostrara lo anterior. No vale la pena romper nada por esto.
    }
  },
};
```

- [ ] **Step 3: Escribirlo y leerlo**

El Dashboard lo escribe tras cargar las metas. `widgetTaskHandler.tsx` pasa a leer `goalspay-widget-v1` en vez de `golspay-storage`, con la forma nueva.

El estado con sesión cerrada es **ceros**, que es lo correcto.

- [ ] **Step 4: Verificación**

```bash
npx tsc --noEmit
```

En el emulador: añade el widget a la pantalla de inicio, abre la app, y comprueba que muestra el total y el número de metas. Ciérrala y comprueba que sigue mostrándolos.

- [ ] **Step 5: Punto de control**

```bash
git status --short
```

---

### Task 20: Verificación final

- [ ] **Step 1: Compila limpio**

```bash
npx tsc --noEmit
```

Esperado: cero errores.

- [ ] **Step 2: No queda nada del modelo viejo**

```bash
grep -rn "useStore\|from \"@/types\"\|zustand" src App.tsx
grep -rn "\"pending\"\|\"deposit\"\|\"housing\"\|\"salary\"\|\"light\"\|\"modern\"" src --include=*.ts --include=*.tsx
grep -rn "golspay-storage" src
grep -rn "googleDrive\|useLocalBackup\|useExpenseReminders\|useIncomeReminders" src
```

Los cuatro deben salir **vacíos**. El segundo es el que caza enums sin migrar.

- [ ] **Step 3: El codegen reproduce lo que hay**

```bash
yarn codegen
npx tsc --noEmit
```

Esperado: regenerar no cambia nada y sigue compilando. Si aparecen errores, algún documento pide un campo que el schema no tiene.

- [ ] **Step 3.5: Actualizar el `CLAUDE.md` del app**

Quedó describiendo la arquitectura que acabamos de retirar, y una documentación que
miente estorba más que ninguna. Hay que reescribir al menos:

- `src/store/useStore.ts` como "single source of truth" — ya no existe.
- Las **migraciones del store** (`persist`, `version: 2`) — ya no existen.
- `src/services/googleDrive.ts` y el enganche entre `android.package` y el redirect
  URI de OAuth — el archivo está borrado.
- El árbol de arranque de `App.tsx`: ahora pasa por `ApolloWrapper` y `AuthGate`,
  y el bloqueo biométrico va **después** de la sesión.
- Añadir lo nuevo: sin caché (`no-cache`), la sesión vive en `useSession()`, los
  tipos se generan con `yarn codegen` y no se escriben a mano, y las fechas de día
  de calendario (`targetDate`, `activeFrom`) son `String` y **no** se meten en
  `new Date()`.

- [ ] **Step 4: El recorrido completo, a mano**

Con el backend corriendo y un usuario nuevo:

1. Registrarse y entrar.
2. Crear una meta, abonar, verla completarse.
3. Crear un gasto con mes de inicio, marcarlo pagado, subirle el monto y comprobar que el mes pagado no cambia.
4. Darlo de baja y comprobar que el pasado se conserva.
5. Crear un ingreso y marcarlo recibido.
6. Ver el historial de los dos módulos y las analíticas.
7. Cambiar el tema, el idioma y la moneda.
8. Cerrar sesión y volver a entrar: **los datos siguen ahí**, servidos por el backend.
9. Apagar el backend y comprobar que cada pantalla muestra su error con opción de reintentar, no una pantalla en blanco ni un crash.

- [ ] **Step 5: Punto de control**

```bash
git status --short
```

Sin commitear. Aquí acaba el plan del app.

---

## Self-Review

Revisión del plan contra el spec, con ojos frescos.

### Cobertura del spec

| Sección del spec | Tareas |
|---|---|
| §7.1 puerta de entrada | 6 |
| §7.2 cadena de links | 2, 3 |
| §7.3 URL del backend | 2 |
| §7.4 sin caché | 2 |
| §7.5 contexto de sesión | 5, 7 |
| §7.6 sin Zustand | 18 |
| §7.7 escrituras con refetch | 9–16 |
| §7.8 patrón de consumo y codegen | 1, y todas las de documentos |
| §8 tipos derivados | 9, 14, 18 |
| §9 pantalla por pantalla | 9–16 |
| §10 widget | 19 |
| §11 qué se elimina | 16, 17, 18 |
| §14 criterios de aceptación | 20 |

Sin huecos.

### Estado de partida, medido

> **CORREGIDO durante la Task 7. Lo que decía antes este apartado era falso y peligroso.**
>
> El plan daba por "línea base inofensiva" este error:
>
> ```
> tsconfig.json(5,5): error TS5101: Option 'baseUrl' is deprecated...
> ```
>
> No era inofensivo. `TS5101` es un error **de opciones**: `tsc` aborta al leer el
> `tsconfig.json` y **no llega a compilar ni un archivo**. Durante las Tasks 1 a 7,
> cada "tsc limpio, solo el error de línea base" no verificaba absolutamente nada.
> Demostrado plantando un error de tipos deliberado que `tsc` no detectó.
>
> **Arreglado** en `tsconfig.json`: fuera `baseUrl` (deprecado) y `paths` pasa a la
> forma relativa que exige TS 5+, `"@/*": ["./src/*"]`. No se silenció con
> `ignoreDeprecations`; se eliminó la causa.
>
> Al hacerlo aparecieron **32 errores reales** que llevaban todo el plan ocultos, ya
> resueltos: 20 del archivo generado (el codegen estaba en v7/v6 y emitía los tipos
> del schema por duplicado; alineado a v5/v4, las versiones de trainme) y 12 de
> `StyleSheet.absoluteFillObject`, que **no existe en RN 0.86 ni en tipos ni en
> runtime** — eran 12 vistas que perdían el posicionamiento absoluto en el
> dispositivo, incluido el `SplashScreen`. Sustituido por `StyleSheet.absoluteFill`.

**La línea base real es CERO errores.** Cualquier error que aparezca a partir de
aquí es nuevo y hay que arreglarlo, no anotarlo.

**Cómo verificar de verdad.** `tsc` puede "pasar" sin haber comprobado nada, así que
no basta con mirar el contador. En cada tarea, confirma que de verdad está midiendo:

```bash
npx tsc --noEmit                                   # esperado: sin salida
printf 'export const p: number = "x";
' > src/__probe.ts
npx tsc --noEmit | grep -c "__probe"               # esperado: 1, si no, tsc no compila
rm -f src/__probe.ts
```

Comprobado también que **ninguno de los archivos que el plan manda crear existe ya**, así que no hay colisiones.

### Sobre el nivel de detalle, dicho claro

El plan del backend daba el código verbatim de casi todo. **Este no puede, y es deliberado.** El app tiene 164 archivos con un sistema de componentes, un tema de dos capas y una convención de formularios ya establecidos. Escribir aquí un `LoginScreen` completo sería inventarme su diseño y obligar al implementador a rehacerlo.

Por eso las tareas de pantalla dicen **qué conectar, qué se conserva y qué verificar**, y mandan leer el archivo actual y los componentes existentes antes de escribir. Donde sí hay código verbatim es en lo que no admite interpretación: el `codegen.yml`, el cliente Apollo, el `errorLink` con su promesa compartida, los documentos `.graphql` y los tipos derivados.

**Regla para el implementador:** si dudas del aspecto o del patrón, mira `trainme/frontend/apps/institutions` para el patrón de consumo, y el propio app para el diseño. Un componente nuevo que duplique uno que ya existe es un defecto.

### Dependencia hacia adelante, señalada

La Task 9 (Dashboard) necesita `expenseMonthPlan` e `incomeMonthPlan` para su tarjeta de disponible, y esos documentos los crea la Task 13. Está anotado en su paso 5: se deja esa tarjeta detrás de una bandera y se termina al llegar a Finanzas. **Es el único orden que no se puede respetar del todo**, porque mover el Dashboard después de Finanzas sería peor: es la pantalla que valida todo el andamiaje de las fases 0 y 1.

### Lo que este plan no hace

- **No escribe tests**: el app no tiene runner y añadirlo no está en el alcance. La verificación es `tsc --noEmit` más el recorrido manual de la Task 20.
- **No prueba la entrega real de notificaciones**: necesita un dev client o una build, no Expo Go.
- **No toca iOS**: el plan verifica en Android. El push queda preparado para iOS, sin probar.
- **No arregla el error preexistente de `tsconfig.json`.**
