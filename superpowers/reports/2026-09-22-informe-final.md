# Integración app ↔ backend — Informe final

**Estado: completa.** Las 21 tareas del plan ejecutadas. Nada commiteado, en
ninguno de los dos repositorios.

---

## Verificación, con resultados reales

| Comprobación | Resultado |
|---|---|
| App: `tsc --noEmit` | **0 errores**, validado con sonda (un error plantado sí se detecta) |
| App: bundle de Android (`expo export`) | **3384 módulos, sin imports ni assets rotos** |
| App: `as any` en todo el proyecto | **0** (sólo queda un comentario que menciona el término) |
| App: codegen reproducible | Regenerar no cambia ni un byte |
| App: paridad es/en | Garantizada **por el compilador** (`en` es `DeepString<typeof es>`) |
| App: restos del modelo viejo | 0 (`useStore`, `zustand`, `@/types`, Drive, recordatorios locales) |
| Backend: unitarias | **104 / 104** |
| Backend: e2e | **17 / 17** |
| Backend: deriva de esquema | Ninguna: entidades y migraciones coinciden |
| Backend: lint | 5 errores reales resueltos; 107 de estilo en archivos preexistentes de logros, fuera de alcance |

La **sonda de `tsc`** merece explicación: durante las siete primeras tareas, cada
"tipado limpio" no verificaba nada. Un `compilerOption` deprecado abortaba la
compilación tras leer el `tsconfig.json`, sin revisar un solo archivo. Se descubrió
plantando un error de tipos deliberado que `tsc` no detectó. Desde entonces, toda
comprobación de tipos lleva esa sonda.

---

## Bugs encontrados al integrar, y arreglados

Ninguno estaba en el plan. Todos salieron porque el app intentó usar el backend de
verdad, y los de datos llevan test de regresión **validado revirtiendo el fix**.

### Backend

| Bug | Efecto para el usuario |
|---|---|
| `targetDate` como `DateTime` sobre columna `date` | La fecha volvía `null` con un error **parcial**, y al guardarla **retrocedía un día** |
| `?? before.x` en tres servicios | **Imposible vaciar un campo**: quitabas la fecha, decía "actualizado", seguía ahí. Y `String(null)` habría guardado `"null"` |
| Borrar un movimiento no deshacía su efecto | La meta **seguía contando dinero borrado** y se quedaba completada con cero movimientos |
| `unhandledRejection` sólo registraba el error | Un fallo al arrancar dejaba el proceso vivo, sin escuchar y reteniendo conexiones |
| Desglose por categoría como `JSON` opaco | Llegaba al cliente como `any` y con las claves en minúscula, contra el resto del API |

### App

| Bug | Efecto para el usuario |
|---|---|
| `errorLink` confundía credenciales malas con sesión caducada | **Login colgado para siempre** con contraseña incorrecta; y borraba los tokens por una errata |
| Sin timeout en las peticiones | Servidor inalcanzable = **botón bloqueado en silencio**, sin aviso |
| `EXPO_PUBLIC_API_URL` en `10.0.2.2` | Esa dirección **sólo existe dentro del emulador**: desde un teléfono real, nada funcionaba |
| `DatePicker` pintaba un día menos | El 1 de marzo se mostraba como **28 de febrero** |
| `StyleSheet.absoluteFillObject` | **No existe en RN 0.86**: 12 vistas perdían el posicionamiento, incluida la pantalla de arranque |
| Codegen v7/v6 | Emitía los tipos del schema **por duplicado** |
| `expenses.delete.body` e `incomes.delete.body` | **Mentían**: decían que borrar respeta los meses anteriores |
| `reminderTime` comparado contra otro formato | **Ningún preset de recordatorio aparecía seleccionado nunca** |
| `DangerZoneSection` llamaba a `clearAllData()` | Un botón que decía borrar tus datos y **no borraba nada** |
| Cuatro claves de i18n inexistentes | Se pintaba la **clave cruda** en pantalla |
| Logros: marca compartida entre usuarios | En un teléfono compartido, al segundo usuario no se le avisaba |
| Widget leyendo el store borrado | Se quedaba en blanco o con datos congelados |

---

## Lo que hay que probar en el dispositivo

Nada se ha ejecutado en un teléfono: no hay emulador ni SDK de Android en esta
máquina. Lo verificado es tipado, bundle, y comportamiento **contra el backend real**
mediante arneses. Lo visual y lo táctil está sin ver.

Cada informe de tarea en `.superpowers/sdd/2026-09-22-app-integration/` acaba con su
sección **"Para comprobar en el dispositivo"**, numerada. Los que más riesgo
concentran:

1. **Que el login pinte** (`useColors()` sin sesión). Si sale pantalla roja, para.
2. **Contraseña incorrecta**: debe avisar al instante.
3. **Fecha objetivo**: crear una meta con fecha y comprobar que se ve **el día correcto**.
4. **Tema claro/oscuro** y navegación **sin parpadeo**.
5. **Cambio de modo** Metas ⇄ Finanzas con su splash.
6. **Gastos**: crear con mes de inicio pasado, marcar pagado, subir el importe y
   comprobar que **el mes pagado conserva el viejo**. Dar de baja y comprobar que el
   pasado se conserva.
7. **Categorías en los dos idiomas**, buscando claves crudas tipo `goal_categories.TECH`.
   Es lo único que el compilador no ve.
8. **Widget**: añadirlo, abrir la app, cerrar sesión y comprobar que **no sigue
   mostrando las metas del usuario anterior**.

---

## Lo que queda abierto, y por qué

1. **No hay dónde subir la foto de una meta.** Es el **único retroceso funcional**:
   el campo se quitó del formulario porque `imageUrl` exige una URL http(s) y el
   backend no tiene endpoint de subida, así que la URI del carrete hacía fallar el
   alta entera. `ImagePickerField` sigue en el repo para cuando exista dónde subir.

2. **Navegación al tocar una notificación con la app cerrada.** No se añadió porque
   **no se puede verificar**: Expo Go no entrega push. Sería código nuevo en el
   arranque —la parte más frágil— sin forma de comprobarlo.

3. **Dependencias huérfanas sin desinstalar** (`expo-auth-session`, `expo-web-browser`,
   `expo-document-picker`, `expo-crypto`). Quitar un plugin nativo cambia la build y
   aquí no hay SDK para comprobar que sigue en pie. **`expo-sharing` SÍ se usa.**

4. **`goalsHistory` existe y funciona, pero el app no lo consume.** La pantalla de
   Historial muestra datos exactos con notas y fotos; el endpoint paginado no trae
   ninguna de las dos cosas ni contadores por meta, así que usarlo habría mostrado
   "7 abonos" a quien lleva 33. Un muro de actividad es producto nuevo, no migración.

5. **107 errores de lint de estilo** en los módulos de logros, preexistentes y fuera
   del alcance acordado. Arreglarlos es el reformateo masivo prohibido.

⚠️ **`yarn lint` lleva `--fix`**: ejecutarlo reformatea el repo entero. Para
comprobar sin modificar, `npx eslint "{src,test}/**/*.ts"`.
