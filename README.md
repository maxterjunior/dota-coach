# Dota Coach

Asistente de Dota 2 para **el draft, consultar builds y revisar partidas**, siempre con datos del parche actual.
Se usa desde Claude Code (servidor MCP) y, más adelante, desde una app de escritorio.

> No ofrece asistencia en vivo durante la partida ni overlays sobre el juego (reglas de Valve).
> Está pensado para usarse antes de jugar (draft) y después (revisión).

## Estado

| Fase | Contenido | Estado |
| --- | --- | --- |
| 1 | Core + servidor MCP | ✅ |
| 2 | Probarlo en Claude Code (`.mcp.json`) | ✅ |
| 3 | App Tauri: pantalla Draft | pendiente |
| 4 | Pantallas Build, Parche y Mis partidas | pendiente |
| 5 | Modo integrado (MCP por HTTP desde la app) | solo planificado |

## Requisitos

- **Node.js 22.13 o superior** (usa el módulo `node:sqlite`, que viene incluido). Comprueba con `node -v`.
- **pnpm 10** (`npm install -g pnpm`). Comprueba con `pnpm -v`.
- **Rust** (solo a partir de la fase 3, para Tauri): https://rustup.rs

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
| `pnpm dev:desktop` | Reservado para la app de escritorio (fase 3). |

## Estructura

```
packages/
  core/         Lógica compartida, sin dependencias de Node ni del navegador
    src/api/        Clientes: OpenDota, dotaconstants, notas de parche de Valve; HTTP con reintentos
    src/storage/    Interfaz Storage + adaptador en memoria
    src/cache.ts    Caché con respaldo: si la API falla, usa lo guardado y avisa
    src/patch.ts    Detección de parche nuevo (cada 6 h como máximo) y clasificación buff/nerf
    src/heroes.ts   Resolución de nombres y alias ("am", "wr", "pa"...)
    src/recommender/ Recomendador de picks, análisis de draft y weights.json (pesos ajustables)
    src/build.ts    Sugerencia de build + ítems situacionales
    src/review.ts   Revisión post-partida
    src/coach.ts    Fachada DotaCoach: lo único que usan el servidor MCP y la app
    src/data/       Listas editables: alias, salvadas, reglas de ítems situacionales
  mcp-server/   Servidor MCP (stdio) + adaptador SQLite para Node
```

## Configuración

El servidor busca un archivo **`config.json`** en la carpeta de datos del usuario:

- Windows: `%APPDATA%\dota-coach\config.json`
- macOS: `~/Library/Application Support/dota-coach/config.json`
- Linux: `~/.local/share/dota-coach/config.json`

```json
{
  "openDotaApiKey": "tu-key-de-opendota",
  "accountId": 123456789
}
```

- `openDotaApiKey` (opcional): sin key, OpenDota permite 60 peticiones por minuto y unas 3000 al día. Con key el límite es mucho mayor y las consultas van más rápido. Este archivo está **fuera del repositorio**, así que la key no se sube a git.
- `accountId` (opcional): tu Steam account ID de 32 bits, que es el número que aparece en tu perfil de OpenDota (`opendota.com/players/<número>`). `review_match` lo usa para saber qué jugador revisar.

También se pueden usar variables de entorno, que tienen prioridad sobre el archivo: `OPENDOTA_API_KEY`, `DOTA_ACCOUNT_ID`, `DOTA_COACH_DB` (ruta de la base de datos) y `DOTA_COACH_WEIGHTS` (ruta a un JSON de pesos).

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
| `recommend_pick(allies, enemies, position?, my_pool?)` | Top 5 de picks con su puntaje y el motivo. |
| `analyze_draft(allies, enemies)` | Funciones cubiertas y faltantes, reparto de daño y curva early/late de cada equipo. |
| `suggest_build(hero, enemies, position?)` | Ítems por fase más ítems situacionales contra el draft enemigo. |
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
```

La explicación detallada está en los comentarios de `packages/core/src/recommender/recommendPick.ts`.

**Limitaciones conocidas:**

- No hay sinergia entre aliados (llegará con STRATZ).
- La posición se deduce solo de los roles, así que a veces propone héroes poco habituales para esa posición.
- Los matchups y los ítems salen de partidas de alto nivel de OpenDota, con muestras chicas por enfrentamiento.
- El perfil de daño y la clasificación buff/nerf son aproximados.

## Fuentes de datos

- [OpenDota API](https://docs.opendota.com/): estadísticas, matchups, ítems, winrate por duración y partidas.
- [odota/dotaconstants](https://github.com/odota/dotaconstants): héroes, ítems y habilidades.
- Feed de notas de parche de Valve (`dota2.com/datafeed`).

Proyecto personal sin afiliación con Valve. Dota 2 es una marca de Valve Corporation.
