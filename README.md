# Dota Coach

Asistente de Dota 2 para **el draft, consultar builds y revisar partidas**, siempre con datos del parche actual.
Se usa desde Claude Code (servidor MCP) y desde una app de escritorio para Windows (Tauri).

> Durante la partida, el panel **En vivo** de la app de escritorio usa solo los datos de **tu** héroe que
> Dota manda por Game State Integration (la función oficial de Valve): no lee la memoria del juego, no ve
> nada del rival y no dibuja encima del juego, se muestra en la ventana de la app. Valve no apoya
> herramientas de terceros en matchmaking: úsalo bajo tu criterio.

## Descargar

En [Releases](../../releases) está el instalador de la app de escritorio para Windows (el `…_x64-setup.exe`, o el `.msi`). Necesita WebView2, que ya viene con Windows 10/11 actualizado. La app no está firmada, así que Windows SmartScreen puede avisar: «Más información» → «Ejecutar de todas formas».

Desde la 0.7.0 la app se **actualiza sola**: al abrirla busca una versión nueva y, si hay, muestra «Actualizar y reiniciar». Las actualizaciones van firmadas y la app verifica la firma antes de instalarlas.

### Primer uso

1. Instala y abre la app. La primera vez descarga los datos del parche (unos segundos).
2. Abre **Ajustes** (engranaje arriba a la derecha) y completa:
   - **Steam account ID**: sirve el número de tu perfil de OpenDota, el SteamID64 o el enlace del perfil. Activa «Mis partidas» y la precarga de tus héroes.
   - **API key de OpenDota** (recomendada): gratis en [opendota.com/api-keys](https://www.opendota.com/api-keys). Sin ella todo va más lento, por el límite de peticiones.
   - **Token de STRATZ** (recomendado): gratis en [stratz.com/api](https://stratz.com/api). Con él la app sabe en qué posición se juega cada héroe y qué héroes combinan bien entre sí.
   - **Pool**: los héroes que sabes jugar.
3. En **Draft**, marca los picks de tu equipo (cada slot es una posición) y del rival (clic derecho). Las recomendaciones aparecen a la derecha.

Para usar el servidor MCP con Claude Code hay que clonar el repositorio y seguir [Instalación](#instalación).

## Estado

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1 | Core + servidor MCP | ✅ |
| 2 | Probarlo en Claude Code (`.mcp.json`) | ✅ |
| 3 | App Tauri: pantalla Draft | ✅ |
| 3b | Modo rondas (draft 2-2-1 de All Pick) | ✅ |
| 4 | Pantallas Build, Parche, Mis partidas y Ajustes | ✅ |
| 5 | Sinergia (STRATZ), posiciones por slot, actualizaciones automáticas | ✅ |
| 6 | Modo integrado (MCP por HTTP desde la app) | solo planificado |

## Requisitos

- **Node.js 22.13 o superior** (usa el módulo `node:sqlite`, que viene incluido). Comprueba con `node -v`.
- **pnpm 10** (`npm install -g pnpm`). Comprueba con `pnpm -v`.
- **Rust** (para la app de escritorio): https://rustup.rs. En Windows: `winget install Rustlang.Rustup`.
- **Windows:** Visual Studio Build Tools con "Desarrollo de escritorio con C++" (el compilador de Rust lo necesita) y WebView2, que ya viene con Windows 10/11.

## Instalación

```bash
git clone <este repo>
cd dota-coach
pnpm install
```

`pnpm install` instala las dependencias de todos los paquetes del monorepo de una vez.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm dev:mcp` | Arranca el servidor MCP desde el código fuente (con `tsx`, sin compilar). Se queda esperando mensajes MCP por stdin; en la práctica lo lanza Claude Code. |
| `pnpm build` | Revisa los tipos de `core` y compila el servidor a `packages/mcp-server/dist/index.js`. |
| `pnpm test` | Ejecuta los tests (vitest) de todos los paquetes. |
| `pnpm typecheck` | Solo revisión de tipos de TypeScript. |
| `pnpm --filter @dota-coach/mcp-server smoke` | Prueba de punta a punta: compila, arranca el servidor como lo haría Claude Code y llama a cada herramienta con datos reales (usa una base de datos temporal). |
| `pnpm dev:desktop` | Abre la app de escritorio en modo desarrollo (Tauri + Vite, con recarga en caliente). La primera vez compila Rust y tarda unos minutos. |
| `pnpm dev:web` | Solo la interfaz en el navegador (http://localhost:1420), sin Rust. Usa caché en memoria. Si `config.json` tiene la API key de OpenDota o el token de STRATZ, el proxy de Vite los agrega del lado del servidor, así que nunca llega al navegador. Sirve para trabajar en el diseño rápido. |
| `pnpm --filter @dota-coach/desktop build:app` | Genera el instalador de la app (`packages/desktop/src-tauri/target/release/bundle/`). |

## Estructura

```
packages/
  core/         Lógica compartida, sin dependencias de Node ni del navegador
    src/api/        Clientes: OpenDota, STRATZ (posiciones), dotaconstants, notas de parche de Valve; HTTP con reintentos
    src/storage/    Interfaz Storage + adaptador en memoria
    src/cache.ts    Caché con respaldo: si la API falla, usa lo guardado y avisa
    src/patch.ts    Detección de parche nuevo (cada 6 h como máximo) y clasificación buff/nerf
    src/heroes.ts   Resolución de nombres y alias ("am", "wr", "pa"...)
    src/recommender/ Recomendador de picks, análisis de draft y weights.json (pesos ajustables)
    src/build.ts    Sugerencia de build + ítems situacionales
    src/review.ts   Revisión post-partida
    src/coach.ts    Fachada DotaCoach: lo único que usan el servidor MCP y la app
    src/data/       Listas editables: alias, salvadas, reglas de ítems situacionales, posiciones de respaldo
  mcp-server/   Servidor MCP (stdio) + adaptador SQLite para Node
  desktop/      App de escritorio: Tauri 2 + React + Vite + Base UI + Tailwind
    src/lib/        platform.ts (arranca DotaCoach), tauriStorage.ts (SQLite vía plugin), estado del draft
    src/components/ Pantalla Draft: slots, buscador, posición, grilla y panel de recomendaciones
    src-tauri/      Parte nativa en Rust: plugins SQL y HTTP y el comando load_config
```

## App de escritorio

```bash
pnpm dev:desktop
```

**Pantalla Draft:**

- **Slots:** 5 aliados (verde) y 5 rivales (rojo). El slot activo brilla; haz clic en un slot para activarlo y pasa el mouse para ver la × que lo vacía.
- **Posiciones de tu equipo:** cada slot aliado es una posición (Pos 1 carry … Pos 5 hard support). Al elegir un aliado, va solo a su posición más probable (Crystal Maiden a pos 5, por ejemplo); si quieres otra, haz clic antes en el slot de esa posición. Para corregirla, usa el selector «P1 · Carry» de la esquina del slot: si la nueva posición ya tenía héroe, se intercambian.
- **Elegir héroes:**
  - Clic en la grilla: el héroe va al slot activo.
  - Clic derecho: va al rival.
  - Buscador (Combobox): escribe y pulsa Enter.
- **Tu posición (1-5):** filtra las recomendaciones (las posiciones ya ocupadas se ven tachadas). Si no la marcas, solo se recomiendan héroes que encajan en alguna posición libre de tu equipo, y cada uno indica en cuál («pos 4»); al elegirlo, va a ese slot.
- **Panel lateral:** top de recomendaciones con su puntaje y el motivo (botón "Elegir"), alertas del draft, funciones cubiertas o faltantes, reparto de daño y curva de poder de cada equipo. Abajo, el parche, la muestra y los avisos.
- **Grilla:** los héroes recomendados tienen borde dorado.
- **Draft guardado:** queda al cerrar la app. También se puede precargar desde la URL en modo web: `http://localhost:1420/#a=5,0,0,0,26&e=44,26&p=2` (ids de héroes aliados por posición, con 0 para un hueco; enemigos; y tu posición; agrega `&m=rondas&r=3,5` para el modo rondas).

**Modo rondas 2-2-1** (interruptor «Rondas 2-2-1»), para el draft de All Pick, donde cada equipo elige sin ver los picks del rival de esa ronda:

1. Marca las 2 posiciones que va a pickear tu equipo (por ejemplo, 3 y 5).
2. El panel muestra las mejores **parejas**. Con «Elegir pareja», los dos héroes pasan a tus slots con su posición (P3, P5).
3. Cuando el rival revele sus 2 picks, agrégalos con clic derecho en la grilla y repite para la ronda 2 y el last pick.

Qué prioriza cada ronda:

- **Ronda 1:** héroes **difíciles de counterear** y fuertes en el meta.
- **Ronda 2:** una mezcla de seguridad y counter contra lo que el rival ya reveló.
- **Last pick:** **counter puro**.

La explicación está en `packages/core/src/recommender/rounds.ts` y los pesos por ronda, en `weights.json` → `rounds`.

La primera vez del día, la ronda 1 descarga los matchups de los candidatos (unos 100 héroes) para medir qué tan "counteables" son: con API key tarda unos 30 segundos y después queda en caché.

**Pantalla Build:** elige tu héroe, tu posición (opcional) y los rivales (o pulsa «Usar rivales del draft»). Muestra:

- el winrate por rango,
- los ítems más comprados en cada fase (inicio, early, mid, late), sin consumibles, componentes ni repetidos,
- los ítems situacionales contra ese draft, con el motivo,
- contra quién le va mejor y peor al héroe.

En modo web se precarga con `#s=build&h=1&p=1&e=44,26`.

**Pantalla Parche:** el parche vigente y la fecha en que salió. Lista los héroes y los ítems buffeados, nerfeados o con cambios mixtos; al abrir cada uno se ven sus líneas de cambio (▲ buff, ▼ nerf). Incluye los cambios generales, el enlace a las notas oficiales y el botón «Actualizar datos», que vacía la caché y vuelve a descargar todo. La clasificación buff/nerf es automática y aproximada.

**Pantalla En vivo** (solo app de escritorio): mientras juegas, con tu oro, tus ítems y el reloj de la partida que manda Dota por Game State Integration (GSI) muestra:

- **qué comprar ahora:** el siguiente ítem de la build del héroe y los que convienen contra el draft rival que marcaste en la pantalla Draft, con el oro que te falta (descontando los componentes que ya tienes);
- **lo que viene** en el próximo minuto: stackeo (:53), runas de poder, recompensa y sabiduría, lotos y el cambio de día/noche (`packages/core/src/live.ts`);
- tu oro, nivel, KDA, last hits, GPM y XPM;
- **consejo de Claude:** con «Pedir consejo» (o en modo automático, cada 3 minutos de partida) le pide a **tu Claude Code** 2-3 acciones para los próximos minutos, a partir de un resumen de tu estado, el draft que marcaste, los ítems sugeridos y los eventos que vienen. No necesita API key: la app lanza `claude -p` sin herramientas ni servidores MCP, con la sesión que ya tienes iniciada (y el modelo que tengas por defecto), así que cuenta contra tu plan de Claude. Tarda unos 5 segundos. Claude solo sabe lo que le manda la app: nada del rival más allá de sus héroes (`packages/desktop/src/lib/aiCoach.ts`, `src-tauri/src/claude_code.rs`).
- **chat con Claude:** debajo de los consejos puedes preguntarle sobre lo que te recomendó («¿por qué ese ítem?», «¿y si van 3 a mi línea?») o contarle algo que la app no ve para que ajuste el consejo. Cada pregunta es una llamada nueva a `claude -p` (sin guardar sesión) que lleva el estado actual de la partida y los últimos 12 mensajes del chat, así que responde con lo que pasa ahora aunque el consejo sea de hace unos minutos; si la conversación es más larga, Claude no ve los mensajes más antiguos. Las respuestas son cortas (unas 80 palabras) para leerlas de reojo, y la conversación empieza de cero en cada partida.

La app pasa sola a esta pantalla cuando termina el draft, y al acabar la partida abre su revisión en Mis partidas (se vuelve a consultar sola hasta que OpenDota la tenga y la parsee).

Para activarlo: en la pantalla En vivo pulsa «Activar conexión» (copia `gamestate_integration_dotacoach.cfg` a la carpeta `cfg/gamestate_integration` de Dota) y en Steam agrega `-gamestateintegration` a las opciones de lanzamiento de Dota 2. La app escucha en `127.0.0.1:47001`. GSI no da nada del rival (lo comprobamos con `tools/gsi-probe`, que guarda lo que manda el juego): ni sus picks durante el draft, ni sus ítems o posiciones. Valve advierte que GSI puede bajar un poco los FPS.

**Pantalla Mis partidas:** necesita tu Steam account ID (ver Ajustes). Muestra tu perfil, tu medalla y tus últimas 20 partidas. Al elegir una partida ves:

- KDA, GPM, XPM, last hits, daño y wards, con tu percentil frente a otros jugadores del mismo héroe,
- los timings de tus ítems grandes,
- 3 cosas para mejorar.

Los timings y algunos números requieren que OpenDota haya **parseado** la partida. Si no lo está, la app la manda a parsear: espera unos minutos y pulsa «Volver a consultar». En modo web se prueba con `#s=matches&acc=<account id>`.

**Ajustes** (engranaje arriba a la derecha): Steam account ID (sirve el número, el SteamID64 o el enlace del perfil), tu pool de héroes, la API key de OpenDota y el token de STRATZ. La key y el token se escriben en campos de contraseña y nunca se muestran. Se guardan en `config.json`, el mismo archivo que lee el servidor MCP. Si Claude Code ya tenía el servidor abierto, reconéctalo con `/mcp` para que lea los cambios. En modo web los ajustes no se pueden guardar.

**Cómo obtiene los datos:** la app usa el mismo `core` que el servidor MCP. Las peticiones a internet pasan por el plugin HTTP de Tauri, lo que evita las restricciones CORS del navegador. La caché es el mismo `cache.db`, gracias a tauri-plugin-sql. Lo que consultes en Claude Code ya queda guardado para la app, y al revés.

## Configuración

El servidor busca un archivo **`config.json`** en la carpeta de datos del usuario:

- Windows: `%APPDATA%\dota-coach\config.json`
- macOS: `~/Library/Application Support/dota-coach/config.json`
- Linux: `~/.local/share/dota-coach/config.json`

```json
{
  "openDotaApiKey": "tu-key-de-opendota",
  "stratzApiToken": "tu-token-de-stratz",
  "accountId": 123456789,
  "pool": ["Puck", "Lina", "Invoker"]
}
```

- `openDotaApiKey` (opcional): sin key, OpenDota permite 60 peticiones por minuto y unas 3000 al día. Con key el límite es mucho mayor y las consultas van más rápido. Este archivo está **fuera del repositorio**, así que la key no se sube a git.
- `stratzApiToken` (opcional, recomendado): token gratis de [STRATZ](https://stratz.com/api). Con él, el recomendador sabe en qué posición (1-5) se juega de verdad cada héroe (OpenDota solo distingue carriles) y tiene en cuenta la **sinergia** con tus aliados. Sin él se usan los roles de dotaconstants, corregidos con `packages/core/src/data/positions.json` (por ejemplo, para que no recomiende a Wraith King de pos 5), y la sinergia no cuenta. Los umbrales están en `weights.json` → `positions`, `synergyScalePP` y `synergyPriorGames`.
- `pool` (opcional): héroes que sabes jugar. Reciben un bonus en las recomendaciones, tanto en la app como en el servidor MCP.
- `accountId` (opcional): tu Steam account ID de 32 bits, que es el número que aparece en tu perfil de OpenDota (`opendota.com/players/<número>`). `review_match` y la pantalla Mis partidas lo usan para saber qué jugador revisar.

Lo más cómodo es editar todo esto desde **Ajustes** en la app de escritorio, que conserva el resto del archivo (por ejemplo, `dbPath`).

También se pueden usar variables de entorno, que tienen prioridad sobre el archivo: `OPENDOTA_API_KEY`, `STRATZ_API_TOKEN`, `DOTA_ACCOUNT_ID`, `DOTA_COACH_DB` (ruta de la base de datos) y `DOTA_COACH_WEIGHTS` (ruta a un JSON de pesos).

### Caché

Todo se guarda en un SQLite en la misma carpeta (`cache.db`). Cada dato lleva el parche y la fecha en que se obtuvo. Cuando sale un parche nuevo, se borra lo del parche anterior. La app de escritorio usará el mismo archivo.

### Ajustar el recomendador

Los pesos están en `packages/core/src/recommender/weights.json`. Para cambiarlos sin tocar el código, crea `weights.json` en la carpeta de datos con solo lo que quieras cambiar, por ejemplo:

```json
{ "score": { "pool": 2.0, "meta": 0.2 } }
```

## Conectar el MCP a Claude Code

El proyecto trae un `.mcp.json` en la raíz. Claude Code lo lee solo cuando lo abres dentro de esta carpeta:

```json
{
  "mcpServers": {
    "dota-coach": {
      "type": "stdio",
      "command": "node",
      "args": ["--disable-warning=ExperimentalWarning", "packages/mcp-server/dist/index.js"]
    }
  }
}
```

- `stdio` significa que Claude Code lanza el servidor como un proceso hijo y se comunica con él por la entrada y salida estándar.
- Apunta al archivo **compilado** (`dist/index.js`), que está en `.gitignore`. Por eso, después de clonar el repo o de cambiar el código, hay que correr `pnpm build`.
- `--disable-warning=ExperimentalWarning` oculta el aviso de Node de que `node:sqlite` es experimental.

### Pasos

1. `pnpm install && pnpm build`
2. Abre Claude Code en la raíz del proyecto (`claude`). La primera vez pregunta si apruebas el servidor `dota-coach` del `.mcp.json`: responde que sí.
3. Verifica la conexión de cualquiera de estas formas:
   - Dentro de Claude Code, escribe `/mcp`: `dota-coach` debe aparecer como **connected**, con 8 herramientas.
   - Desde la terminal: `claude mcp list` debe mostrar `dota-coach: ... ✔ Connected`. Si dice `Pending approval`, falta el paso 2.
4. Si no conecta, corre `pnpm --filter @dota-coach/mcp-server smoke`: arranca el servidor igual que Claude Code y muestra el error, si hay alguno.

Después de cambiar el código: `pnpm build` y luego `/mcp` → reconectar (o reiniciar Claude Code).

## Herramientas MCP

| Herramienta | Para qué |
| --- | --- |
| `get_patch_info()` | Versión actual, fecha y héroes e ítems buffeados o nerfeados (clasificación automática). |
| `get_hero_stats(hero)` | Winrate y pickrate por rango, roles, atributo y datos pro. |
| `get_matchups(hero)` | Mejores y peores matchups, ponderados por muestra. |
| `recommend_pick(allies, enemies, position?, open_positions?, my_pool?)` | Top 5 de picks con su puntaje y el motivo. Sin `position`, `open_positions` limita a héroes que encajan en las posiciones libres de tu equipo. |
| `recommend_round(allies, enemies, positions, my_pool?, round?)` | Modo rondas 2-2-1: mejor pareja para las 2 posiciones de la ronda (o el last pick). |
| `analyze_draft(allies, enemies)` | Funciones cubiertas y faltantes, reparto de daño y curva early/late de cada equipo. |
| `suggest_build(hero, enemies, position?)` | Ítems por fase más ítems situacionales contra el draft enemigo. |
| `get_recent_matches(account_id?, limit?)` | Tus últimas partidas (héroe, resultado, KDA, GPM/XPM) con su `match_id`. |
| `review_match(match_id, account_id?, hero?)` | GPM/XPM, KDA, wards, timings y 3 puntos a mejorar. |
| `refresh_data()` | Fuerza la actualización de todo. |

Cada respuesta termina con el parche, el tamaño de muestra y la fecha de los datos, más avisos si la muestra es baja, si el parche es muy reciente o si se usaron datos guardados porque la API falló.

## Cómo funciona el recomendador (v1)

```
puntaje = matchup · ventaja contra los enemigos (winrate relativo, ponderado por muestra)
        + cobertura · funciones que le faltan al equipo (según roles de dotaconstants)
        + equilibrio de tipo de daño
        + bonus si el héroe está en tu pool
        + meta · winrate general en el parche (desempate)
        + sinergia · qué tan bien combina con tus aliados (STRATZ, ponderada por muestra)
```

Solo entran héroes que encajan en la posición pedida o, si no la indicas, en alguna posición libre de tu equipo (según STRATZ, o los roles sin token).

La explicación detallada está en los comentarios de `packages/core/src/recommender/recommendPick.ts`.

**Limitaciones conocidas:**

- Sin token de STRATZ no hay sinergia, y la posición se deduce de los roles: a veces propone héroes poco habituales para esa posición.
- La sinergia es entre cada candidato y tus aliados; en el modo rondas no se mide la sinergia entre los dos héroes de la pareja.
- Los matchups y los ítems salen de partidas de alto nivel de OpenDota, con muestras chicas por enfrentamiento.
- El perfil de daño y la clasificación buff/nerf son aproximados.

## Publicar una versión

1. Sube la versión en `packages/*/package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json` (y `Cargo.lock`, que se actualiza al compilar).
2. Haz commit, crea el tag y súbelo: `git tag -a v0.7.0 -m "Dota Coach v0.7.0" && git push origin main v0.7.0`.
3. El workflow **Release** (`.github/workflows/release.yml`) pasa los tests, compila el instalador en Windows, lo firma para el actualizador y crea un **borrador** de release con los instaladores y `latest.json`.
4. Escribe las notas en el borrador y publícalo. Desde ese momento, las apps instaladas ofrecen la actualización.

El workflow **CI** pasa el chequeo de tipos y los tests en cada push a `main` y en cada pull request.

**Clave del actualizador.** Las actualizaciones se firman con `~/.tauri/dota-coach.key` (su contraseña está en `dota-coach.key.password`); la clave pública va en `tauri.conf.json`. Para el workflow, guarda el contenido de ambos archivos como secrets del repositorio `TAURI_SIGNING_PRIVATE_KEY` y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. **Haz una copia de seguridad de la clave**: si se pierde, las apps instaladas no aceptarán actualizaciones nuevas y habrá que reinstalar a mano.

Para compilar firmado en tu PC:

```bash
TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/dota-coach.key)" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat ~/.tauri/dota-coach.key.password)" pnpm --filter @dota-coach/desktop build:app
```

**Firma del instalador (SmartScreen).** La firma del actualizador no evita el aviso de SmartScreen: para eso hace falta un certificado de firma de código de Windows. Opciones: [SignPath Foundation](https://signpath.org) (gratis para proyectos de código abierto, previa solicitud), [Azure Trusted Signing](https://learn.microsoft.com/azure/trusted-signing/) (de pago, mensual) o un certificado OV/EV de una CA. Con cualquiera, se configura `bundle.windows.signCommand` en `tauri.conf.json` y el workflow firma el instalador.

## Fuentes de datos

- [OpenDota API](https://docs.opendota.com/): estadísticas, matchups, ítems, winrate por duración y partidas.
- [odota/dotaconstants](https://github.com/odota/dotaconstants): héroes, ítems y habilidades.
- Feed de notas de parche de Valve (`dota2.com/datafeed`).

Proyecto personal sin afiliación con Valve. Dota 2 es una marca de Valve Corporation.
