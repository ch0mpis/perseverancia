# Plan: paisaje cinematográfico de Marte (Vite + Three.js)

## Contexto
La carpeta solo contiene `.git` y un `CLAUDE.md` de otro proyecto: una simulación del Perseverance con CDN y sin Vite. Quieres un paisaje marciano "de película" servido con Vite, que verás en vivo en el navegador de Cursor, y un `npm run check` que tome una captura y liste los errores de consola con tu Chrome sin interfaz. Decisiones tomadas: red de WSL en espejo para usar el chrome.exe de Windows y reescribir CLAUDE.md para este proyecto.

## Requisito previo (lo haces tú, una sola vez)
Tu Chrome está en Windows y WSL usa red NAT. Para que Playwright desde WSL llegue al Chrome de Windows:
1. Añade a `C:\Users\jbuitrago\.wslconfig`:
   ```
   [wsl2]
   networkingMode=mirrored
   ```
2. Ejecuta `wsl --shutdown` en PowerShell. Esto cierra esta sesión y el servidor, así que conviene hacerlo antes de empezar.

Si aún no lo hiciste, `npm run check` lo detecta y muestra cómo hacerlo. El servidor y la escena funcionan igual sin ese cambio.

## Paso 1: algo visible en menos de 2 minutos
- Escribo `package.json` a mano (sin el asistente interactivo de create-vite), con estos scripts:
  - `dev`: `vite --port 5173 --strictPort`
  - `check`: `node scripts/check.mjs`
- `npm i three` y `npm i -D vite playwright-core`. `playwright-core` no descarga navegadores.
- Archivos mínimos: `index.html` y `src/main.js`, con el terreno con ruido, el cielo con degradado caramelo, el sol y la niebla. También `src/style.css` y `.gitignore` (node_modules, screenshots).
- Arranco `npm run dev` en segundo plano y te paso `http://localhost:5173`.

## Paso 2: escena completa (módulos en `src/`, comentados en español)
- `terrain.js`: plano de unos 600×600 con alta resolución. Dunas de cresta (seno direccional deformado con ruido fBm usando `ImprovedNoise` de three/addons), ondulaciones finas y colores por vértice (óxido, ocre y crestas más claras). `MeshStandardMaterial` mate que recibe sombras.
- `rocks.js`: `InstancedMesh` de icosaedros deformados con ruido, de unas 300 piedras repartidas por el terreno y unas pocas rocas grandes en primer plano. Proyectan y reciben sombras.
- `sky.js`: esfera con un `ShaderMaterial` que va de caramelo cerca del horizonte a marrón polvoriento arriba, con un halo cálido y otro ligeramente azulado alrededor del sol, como en los atardeceres reales de Marte. Disco solar pequeño y brillante.
- `moons.js`: Fobos (más grande e irregular) y Deimos (un punto pequeño) como esferas deformadas, iluminadas por el sol y colocadas en el cielo.
- `dust.js`: `Points` con miles de partículas que flotan con el viento, más una niebla exponencial de color caramelo.
- Luz: `DirectionalLight` cálida y baja (sol de tarde) con `PCFSoftShadowMap`, mapa de sombras de 2048 y radio suave, y una `HemisphereLight` que va del cielo caramelo al suelo rojizo.
- Render: tone mapping ACES y `EffectComposer` con bloom suave (`UnrealBloomPass`) y `OutputPass`.
- Cámara a ras de suelo mirando hacia el sol, con `OrbitControls`, amortiguación y un autoRotate lento.
- `main.js` ajusta el tamaño en `resize` y marca `window.__sceneReady = true` tras unos cuantos fotogramas, para que el check sepa cuándo capturar.

## Paso 3: `scripts/check.mjs` (`npm run check`)
1. Lanza `/mnt/c/Program Files/Google/Chrome/Application/chrome.exe` con `--headless=new --remote-debugging-port=9222`, un `--user-data-dir` temporal de Windows (sin tocar tu perfil), `--window-size=1600,900` y `--use-angle=swiftshader --enable-unsafe-swiftshader`, para que WebGL funcione sin GPU.
2. Espera a que responda `http://localhost:9222/json/version`. Si no responde, explica cómo activar la red en espejo y sale con código 1.
3. Se conecta con `chromium.connectOverCDP` de playwright-core. Recoge los `console` de tipo error, los `pageerror` y los `requestfailed`.
4. Abre `http://localhost:5173`, espera `__sceneReady` y unos segundos más, y guarda `screenshots/check.png`.
5. Imprime los errores, o "Sin errores", cierra Chrome y sale con código 1 si hubo errores.

## Paso 4: rondas de revisión (máximo 3)
Después de cada mejora grande ejecuto `npm run check`, miro `screenshots/check.png` con Read y corrijo lo que falle o se vea mal: errores, encuadre, exposición, si se ven las lunas, si las sombras son suaves y si el cielo tiene el color caramelo. Termino cuando no hay errores y la captura muestra dunas, rocas, el cielo caramelo con polvo, el sol de tarde con sombras suaves y las dos lunas.

## Paso 5: CLAUDE.md
Lo reescribo en español para este proyecto: Vite + Three.js desde npm, la estructura de `src/`, `npm run dev`, `npm run check` y el requisito de la red de WSL en espejo. No hago commit salvo que me lo pidas.

## Verificación
- `npm run dev` sirve la página y la ves en Cursor (`http://localhost:5173`).
- `npm run check` termina con "Sin errores" (código 0) y guarda `screenshots/check.png`, que reviso visualmente.
