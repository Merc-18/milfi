# MilFi como aplicación instalable (PWA)

Decisión aprobada: **aplicación instalable con estructura básica sin conexión. Las finanzas
solo se consultan y guardan con conexión y con sesión real de Supabase.** No hay modo
financiero sin conexión, ni cola de operaciones, ni sincronización posterior, ni datos
financieros guardados en el dispositivo.

## Instalación

| Plataforma | Qué ve la persona |
|---|---|
| Android (Chrome, Edge, Samsung Internet) | Botón «Instalar MilFi» con el diálogo nativo del navegador (`beforeinstallprompt`), que solo se abre al pulsarlo. Firefox: pasos del menú ⋮ › Instalar. |
| iPhone y iPad (Safari) | Pasos: Compartir › «Añadir a pantalla de inicio» › «Añadir». Sin botón automático, porque iOS no lo permite. Desde Chrome, Edge o Firefox en iOS: copiar el enlace y abrirlo en Safari. |
| Windows (Chrome, Edge) | Botón con el diálogo nativo; si no está disponible, los pasos de la barra de direcciones o del menú de cada navegador. |
| macOS | Chrome y Edge: igual que Windows. Safari 17+ (Sonoma): Archivo o Compartir › «Añadir al Dock». Firefox no instala aplicaciones web. |

- El panel completo está en **Acceso** (`/acceso#instalar`). **Inicio** muestra una sola línea
  que se puede ocultar. Dentro de la aplicación instalada no aparece ninguna invitación.
- Estados: disponible, abriendo el diálogo, instalando, instalada, rechazada (con los pasos
  manuales), instrucciones manuales y no compatible.

## Sin conexión

- El service worker (Workbox, `vite-plugin-pwa`) guarda solo la estructura estática: `index.html`,
  JS y CSS compilados, manifest e iconos. La fuente Quicksand se guarda al usarse.
- Cualquier solicitud a otro origen (el proyecto Supabase de `VITE_SUPABASE_URL`: Auth, REST,
  Storage, Functions) es `NetworkOnly`. Las escrituras nunca pasan por una ruta del service worker.
- Todas las solicitudes de Supabase usan `createGuardedFetch` (`src/infrastructure/network.js`):
  sin conexión una escritura se rechaza antes de salir del navegador (`OFFLINE`: no se guardó nada).
- Estados de conexión (`src/store/connectionStore.js`): `online`, `offline`, `unreachable`
  (hay red, Supabase no contesta) y `checking` (volvió la conexión y se están leyendo los datos).
  La sesión expirada y la falta de permisos siguen siendo estados propios de la sesión. Un fallo de
  red nunca cierra la sesión.
- Fuera de `online`, las pantallas financieras quedan montadas pero ocultas y sus hojas cerradas:
  no se muestran datos cargados antes ni se puede enviar nada, y lo escrito se conserva. Al volver la
  conexión se lee todo otra vez (incluida «Última modificación») antes de mostrarlo.
- Una respuesta perdida al guardar (`NETWORK_ERROR`) no se da por fallida ni por guardada. El
  formulario conserva el id del registro nuevo, así que al repetir el guardado MilFi encuentra la
  fila si ya llegó y no la duplica.

## Actualizaciones

Se conserva `autoUpdate` con `skipWaiting`, `clientsClaim` y `cleanupOutdatedCaches`, registrado
desde `src/main.jsx`. La búsqueda de versiones nuevas (al volver a primer plano, al recuperar la
conexión y cada hora) se omite mientras haya un formulario con cambios en pantalla, para que la
recarga no borre lo escrito.

## Límites reales

- Las pruebas usan Chromium headless: el evento de instalación real de Chromium, eventos sintéticos
  para el rechazo y la confirmación, y la emulación de red. No sustituyen una instalación en un
  iPhone o Android físico.
- iOS no ofrece instalación automática ni el evento `appinstalled`.
- Firefox de escritorio no instala aplicaciones web.
- Si hay dos pestañas abiertas y la otra activa una versión nueva, la recarga puede llegar a una
  pestaña con un formulario a medias (caso poco probable en la aplicación instalada).
