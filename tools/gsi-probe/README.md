# Receptor de prueba de GSI

Herramienta para averiguar qué datos manda Dota 2 por Game State Integration a un
**jugador** durante el draft, sobre todo si llegan los picks del rival. No es parte de la
app: solo escucha en `127.0.0.1:47001`, guarda lo que recibe y no le responde nada al juego.

## Cómo probarlo

1. Copia `gamestate_integration_dotacoach.cfg` a
   `C:\Program Files (x86)\Steam\steamapps\common\dota 2 beta\game\dota\cfg\gamestate_integration\`
   (crea la carpeta `gamestate_integration` si no existe).
2. En Steam: clic derecho en Dota 2 → Propiedades → Opciones de lanzamiento, agrega
   `-gamestateintegration`.
3. Arranca el receptor: `node tools/gsi-probe/probe.mjs`.
4. Abre Dota 2 y juega una partida (All Pick o Turbo). Deja el receptor corriendo al menos
   durante todo el draft.
5. Ctrl+C en el receptor: muestra el resumen y la ruta del log en `tools/gsi-probe/gsi-log/`.

## Para desactivarlo

Borra el `.cfg` de la carpeta de Dota y quita `-gamestateintegration` de las opciones de
lanzamiento. Valve advierte que GSI puede bajar un poco los FPS.
