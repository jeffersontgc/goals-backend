# Decisiones tomadas durante la ejecución

Registro de las decisiones que **no** estaban en el plan y que tuve que tomar al
integrar, con su motivo. El usuario dio vía libre para concluir sin consultar;
esto es lo que hay que revisar al volver.

---

## 1. Se quitó el campo "Foto del producto" de las metas

**Es el único retroceso funcional de toda la migración.**

`Goal.imageUrl` exige una URL `http(s)` y **el backend no tiene ningún endpoint
de subida de archivos** (ni controllers, ni `FileInterceptor`, ni URLs
prefirmadas). La URI que devuelve el carrete del teléfono (`file:///...`) se
rechaza con `BAD_REQUEST`, y como el alta manda el objeto entero, **fallaba la
creación completa de la meta**, no solo la foto.

Mantener el campo era peor que quitarlo: prometía algo que rompía la pantalla.

`ImagePickerField.tsx` sigue en el repo y exportado. Volver a enchufarlo es un
bloque de JSX y dos props, **en cuanto exista dónde subir el archivo**.

**Decisión pendiente del usuario:** construir la subida de ficheros es
funcionalidad nueva, no estaba en la especificación, y toca almacenamiento,
servido y seguridad. No la inventé.

---

## 2. No se construyó el muro de actividad paginado

El plan asumía que `HistoryScreen` consumiría `goalsHistory` con paginación por
cursor. **Esa suposición era incorrecta**, y se descubrió midiendo:

- La pantalla es una tarjeta por meta con agregados **de toda la vida de la
  meta** y, al desplegar, **todos** sus movimientos con nota y foto.
- `HistoryGoalsEntry` **no trae `note` ni `photoUrl`** (verificado en el schema y
  en el listener, que no los guarda). Alimentar el detalle desde el historial
  **borraría de la app las notas y fotos del usuario**.
- Tampoco trae contadores por meta. Con `first: 20`, alguien con 100 movimientos
  vería "7 abonos" donde lleva 33. Eso no es dato incompleto: es **dato
  incorrecto en pantalla**.

Se eligió **datos exactos sin paginar** frente a **paginar con números mal**.

`goalsHistory` funciona y está verificado (26 entradas en 2 páginas, sin uuid
repetidos), pero el app no lo consume. La pantalla que ese endpoint quiere es un
muro de actividad, que es **producto nuevo, no migración**.

**Si se quisiera después:** haría falta decidir qué pasa con el detalle por meta
(convive, se mueve a un modal, o se pierde) y añadir 6 claves de i18n. Y lo que
de verdad lo desbloquea sin perder exactitud es que `Goal` exponga
`depositCount`/`withdrawalCount`.

---

## 3. El pie de Analíticas ya no muestra el recuento de movimientos

`HeroCard` decía "N metas · M transacciones". `goalsAnalyticsRange` no expone ese
recuento, y traerlo obligaría a descargar **todas** las transacciones sólo para
contarlas — justo lo que la Task 12 quitó de esa pantalla.

Añadirlo al backend exige una columna nueva y un contador incremental que puede
desincronizarse de la reconstrucción, todo para un subtítulo. Se optó por mostrar
"N metas", sin inventar el dato.

---

## 4. El catálogo de categorías sigue siendo un puente hasta la Task 17.5

Se intentó migrarlo al enum generado y **hubo que revertirlo**. Las claves de
i18n están en minúscula (`goal_categories.tech`) y el enum en mayúscula (`TECH`).
Renombrarlas antes de que **todas** las pantallas lean del API rompe en caliente
las que aún sacan la categoría del store: buscarían una clave inexistente y
pintarían el texto crudo.

Está programado como **Task 17.5**, después de la última pantalla migrada.

---

## 5. Los 106 errores de lint que quedan son de estilo y preexistentes

Los 5 errores **reales** (variables sin usar, `require()`) están arreglados.

Los 106 restantes son comillas dobles frente a simples en los módulos de logros,
archivos preexistentes que nadie tocó y que además están fuera del alcance
acordado. Arreglarlos significa reformatearlos, que es exactamente el cambio
masivo que el usuario prohibió tres veces.

**Aviso importante: `yarn lint` lleva `--fix`.** Ejecutarlo reformatea el repo
entero. Para comprobar sin modificar: `npx eslint "{src,test}/**/*.ts"`.

---

## 6. Bugs del backend encontrados al integrar, y arreglados

Ninguno estaba en el plan. Los cuatro se descubrieron porque el app intentó usar
el backend de verdad.

| Bug | Efecto visible | Regresión cubierta |
|---|---|---|
| `targetDate` declarado `DateTime` sobre columna `date` | La fecha volvía `null` con un error **parcial**; y al guardarla **retrocedía un día** | Sí |
| `input.x ?? before.x` en 3 servicios | **Imposible vaciar un campo**: quitabas la fecha, decía "actualizado", seguía ahí. Y `String(null)` habría guardado `"null"` | Sí |
| Borrar un movimiento no deshacía su efecto | La meta **seguía contando dinero borrado** y se quedaba COMPLETED con cero movimientos | Sí |
| `unhandledRejection` sólo logueaba | Un fallo al arrancar dejaba el proceso vivo, sin escuchar y reteniendo conexiones | Verificado a mano |

Todas las regresiones se validaron **revirtiendo el fix** para comprobar que el
test falla sin él. Un test que no falla sin el arreglo no prueba nada.

---

## 7. Notificaciones push: dos huecos conocidos

**Añadido**: el plugin `expo-notifications` faltaba en `app.json`. Sin él, el push
no funciona en una build real aunque el código esté bien. Ya está declarado, con
color de marca y canal por defecto.

**NO añadido, a propósito: la navegación en arranque en frío.** Si el usuario toca
una notificación con la app cerrada, el listener se registra después del splash, la
sesión y la biometría, y puede llegar tarde: la app abre, pero no navega a donde
decía la notificación.

La API para resolverlo es `useLastNotificationResponse()`. **No la añadí porque no
se puede verificar**: Expo Go no entrega notificaciones push (hace falta una dev
build con credenciales de FCM), así que sería código nuevo en el arranque de la app
—la parte más frágil— sin forma de comprobar que funciona ni de ver qué rompe.

Es un cambio pequeño y localizado cuando haya una build donde probarlo.

**Tampoco se puede probar aquí**: la entrega real de una notificación. Lo que sí
está verificado contra el backend es que el token se registra (de forma idempotente:
el mismo token dos veces deja una sola fila), que se da de baja al salir, y que dar
de baja uno inexistente devuelve `noop` en vez de reventar.

---

## 8. Dependencias huérfanas: NO se desinstalaron

Al borrar el respaldo en Google Drive quedaron sin uso `expo-auth-session`,
`expo-web-browser`, `expo-document-picker` y `expo-crypto`.

**No las toqué**, y `expo-web-browser` sigue declarado como plugin en `app.json`.
Quitar un plugin nativo cambia la build, y en esta máquina **no hay emulador ni SDK
de Android para comprobar que la build sigue en pie**. Desinstalar a ciegas algo que
no puedo probar es cómo se rompe una build en silencio.

Queda anotado para hacerlo con una build delante. Ojo: **`expo-sharing` SÍ sigue en
uso** (`useShareableGoal.ts`), no la quites de paso.
