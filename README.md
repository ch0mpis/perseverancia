# Perseverancia — Simulación 3D de Marte con el rover Perseverance

Paisaje 3D cinematográfico del cráter Jezero (Marte) al atardecer construido con **Three.js** y **Vite**, donde puedes conducir el modelo oficial del rover **Perseverance** de la NASA, consultar un **Control de Misión** con telemetría real inspirada en **NASA Open MCT** y hacer clic sobre sus cámaras para revelar **fotos reales de Marte** tomadas en los últimos soles.

> **Sobre este proyecto:** Fue desarrollado con **Inteligencia Artificial** como parte del **curso de Claude Code de Platzi**, avanzando de forma iterativa por etapas (escena 3D, conducción, optimización de rendimiento, arquitectura de telemetría inspirada en Open MCT y experiencia fotográfica con APIs reales de la NASA).

---

## Cómo se construyó (proceso por etapas)

### 1. Escena procedural de Marte
Se creó un entorno marciano completo sin texturas externas pesadas:
- **Terreno (`src/terreno.js`, `src/ruido.js`)**: malla deformada con ruido fBm que combina dunas de cresta, ondulaciones de arena y el anillo montañoso del cráter Jezero, además de `alturaSuelo(x, z)` y `normalSuelo(x, z)` interpoladas sobre los triángulos reales.
- **Rocas, cielo, lunas y polvo (`src/rocas.js`, `src/cielo.js`, `src/lunas.js`, `src/polvo.js`)**: 420 rocas instanciadas con `InstancedMesh` más una roca protagonista, cielo con shader GLSL (degradado caramelo, halo azulado y disco solar con bloom), Fobos y Deimos en el cielo, y 5.000 partículas de polvo arrastradas por el viento.

### 2. Rover Perseverance, conducción, huellas y cámaras a bordo
- **Modelo oficial (`public/models/perseverance.glb`, `src/rover.js`)**: modelo oficial de *NASA-3D-Resources* comprimido con Draco (decodificador local en `public/draco/`) a escala real (`2,2 m` de alto), conducido con `WASD` / flechas e inclinación realista según las 6 ruedas (`apoyarEnSuelo()`).
- **Huellas (`src/huellas.js`)**: búfer circular de hasta 6.000 marcas en `InstancedMesh` con textura procedural de tacos en V generada en canvas.
- **Vistas desde las cámaras del rover (`src/camaras.js`)**: detección limpia de las piezas de cámara del modelo (filtrando submallas repetidas) para alternar entre la órbita **Exterior** y las cámaras a bordo (**Mastcam-Z**, **NavCam**, **Hazcam delantera**, **Hazcam trasera**, **WATSON**, **Cámara cenit** y **Cámara suelo**).

### 3. Optimización de rendimiento y calidad adaptativa
Para mantener fluidez incluso en GPUs integradas:
- **Geometría y GPU**: reducción de polígonos en terreno (`360` segmentos), rocas instanciadas (`detail = 2`) y lunas (`detail = 3`), y migración de las 5.000 partículas de polvo de un bucle CPU a un `ShaderMaterial` en GPU.
- **Sombras bajo demanda (`src/main.js`, `src/rover.js`)**: mapa de sombras `2048×2048` con `PCFShadowMap`, `castShadow` selectivo solo en piezas principales del rover (`≥ 0,25 m`) y actualización del shadow map solo cuando el rover se mueve o gira (`autoUpdate = false`).
- **Calidad adaptativa (`src/rendimiento.js`)**: detecta GPU/SwiftShader, mide FPS (`p50`/`p95`), `drawCalls` y triángulos, pausa el renderizado al ocultar la pestaña y ajusta automáticamente entre niveles `'alto'`, `'medio'` y `'bajo'` si los FPS bajan de forma sostenida.

### 4. Control de Misión con datos reales (patrón Open MCT)
Tras analizar la arquitectura del repositorio oficial **NASA Open MCT** (núcleo, proveedores de histórico/tiempo real y flujo de metadatos `domain`/`range`), se implementó un bus de telemetría propio (`src/telemetria.js` y `src/control-mision.js`) sin dependencias externas y con **4 datos reales de Perseverance**:
1. **Distancia recorrida (`km`)** — historial real de manejos de la NASA (`M20_waypoints.json`).
2. **Altura del terreno (`m`)** — elevación respecto al geoide marciano (`elev_geoid`).
3. **Inclinación (`°`)** — pendiente registrada al final de cada trayecto (`tilt`).
4. **Tiempo de luz Tierra–Marte (`min`)** — calculado en vivo cada segundo usando elementos orbitales heliocéntricos J2000.

Cada métrica incluye su valor actual, una gráfica de toda la misión dibujada una sola vez en Canvas 2D (coste cero en el bucle 3D) y una frase simple explicando qué significa. El proxy con caché en memoria en `vite.config.js` evita bloqueos CORS y acelera la carga.

### 5. Fotos reales de Marte desde las cámaras del rover
- **Puntos interactivos (`src/fotos-camaras.js`, `src/fotos-datos.js`)**: 4 puntos brillantes proyectados sobre `Mastcam_Z_cams`, `NavCams`, `hazcams_front` y `WATSON` con el nombre de cada cámara al pasar el ratón.
- **Disparo y revelado**: al hacer clic se reproduce un sonido sintético de obturador (Web Audio API), salta un flash y la foto se revela progresivamente mostrando cámara, sol y días transcurridos.
- **Curación y respaldo automático**: 12 fotos reales a color (3 por cámara, de los últimos soles) obtenidas de la **NASA Mars 2020 Raw Images API** y revisadas visualmente para mostrar paisajes, rocas y el brazo robótico (sin cielo vacío, sol, calibración ni miniaturas). Si un enlace falla, cae automáticamente a la copia local en `public/fotos/` y, como tercer respaldo, a la **NASA Image & Video Library API** (`images-api.nasa.gov`).

---

## Controles

| Control | Acción |
| --- | --- |
| **`W` `A` `S` `D`** o **Flechas** | Conducir y girar el rover Perseverance |
| **Ratón (arrastrar / rueda)** | Orbitar y hacer zoom alrededor del rover (en vista Exterior) |
| **`1`–`8`** / **`C`** / **`Esc`** | Cambiar entre vista Exterior y cámaras a bordo (o usar los botones arriba a la derecha) |
| **`T`** | Ocultar o mostrar el panel de **Control de Misión** |
| **Clic en puntos brillantes del rover** | Abrir fotos reales de Marte de esa cámara (`←` / `→` cambia de foto, clic amplía, `Esc` cierra) |

---

## Estructura del proyecto

```text
Perseverancia/
├── index.html               # Contenedores del HUD, selector de cámaras, Control de Misión y visor de fotos
├── vite.config.js           # Configuración de Vite, polling para WSL y proxy con caché para M20_waypoints.json
├── scripts/
│   └── check.mjs            # Comprobación automatizada (errores de consola, 4/4 telemetría, tecla T y captura con foto)
├── public/
│   ├── models/              # Modelo oficial perseverance.glb (NASA-3D-Resources)
│   ├── draco/               # Decodificador Draco local (sin CDN)
│   └── fotos/               # 12 fotos reales curadas de la NASA (respaldo local)
└── src/
    ├── main.js              # Escena, renderizador, sombras bajo demanda, bloom y bucle principal
    ├── config.js            # Paleta marciana y direcciones del sol y las lunas
    ├── terreno.js           # Dunas, borde de Jezero, alturaSuelo() y normalSuelo()
    ├── ruido.js             # Ruido fBm basado en ImprovedNoise
    ├── rocas.js             # Rocas instanciadas + roca protagonista
    ├── cielo.js             # Shader GLSL del cielo y disco solar
    ├── lunas.js             # Fobos y Deimos
    ├── polvo.js             # 5.000 partículas de polvo animadas en ShaderMaterial (GPU)
    ├── rover.js             # Carga GLB/Draco, conducción WASD, suspensión y sombras selectivas
    ├── huellas.js           # Huellas de las ruedas en InstancedMesh con búfer circular
    ├── camaras.js           # Vistas Exterior + cámaras a bordo del rover
    ├── rendimiento.js       # Métricas de GPU/FPS y calidad adaptativa automática
    ├── telemetria.js        # Bus estilo Open MCT + proveedores NASA Waypoints y órbita J2000 en vivo
    ├── control-mision.js    # Panel HUD de telemetría, gráficas de misión y atajo T
    ├── fotos-datos.js       # Catálogo curado de fotos reales por cámara
    ├── fotos-camaras.js     # Puntos brillantes 3D→2D, obturador, flash, visor y cadena de respaldo
    ├── style.css            # Estilos cinematográficos del HUD y visor
    └── registro-errores.js  # Marcador de errores en desarrollo para modo de respaldo de check.mjs
```

---

## Cómo ejecutarlo

Requisitos: **Node.js 20+** y un navegador con WebGL.

```bash
npm install
npm run dev          # abre http://localhost:5173/
```

Si ejecutas el proyecto dentro de **WSL** y lo abres desde Windows:

```bash
npm run dev -- --host
```

### Otros comandos
- `npm run build`: genera la compilación de producción en `dist/`.
- `npm run check`: abre la simulación en Chrome/Edge sin interfaz (con `npm run dev` encendido), verifica que no haya errores de consola, confirma la carga de los 4 datos reales del Control de Misión y guarda las capturas `screenshots/check.png` y `screenshots/check-foto.png`.
- En desarrollo (`npm run dev`), la consola del navegador expone `window.__marte` (`rover`, `camaras`, `rendimiento`, `mision`, `fotos`) para inspección y depuración.

---

## Fuentes de datos y créditos
- **Modelo 3D del rover**: NASA-3D-Resources (*Mars 2020 Perseverance Rover*).
- **Historial de recorridos**: [NASA Mars 2020 Waypoints (`M20_waypoints.json`)](https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json).
- **Fotos reales de Marte**: NASA Mars 2020 Raw Images API y respaldo en NASA Image & Video Library (`images-api.nasa.gov`).
- **Inspiración de arquitectura de telemetría**: [NASA Open MCT](https://github.com/nasa/openmct).
