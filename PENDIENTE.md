# PENDIENTE: continuar el rover Perseverance en otro PC

> Para Claude Code: lee este archivo y `CLAUDE.md`, y continúa con la sección "Qué falta (verificación manual en ejecución)".

## Cómo arrancar en el otro PC
Requisitos: Node 20 o superior y un navegador con aceleración por GPU.

```bash
git clone https://github.com/ch0mpis/perseverancia.git
cd perseverancia
git checkout rover-perseverance
npm install
npm run dev          # abre http://localhost:5173
```

Controles: **W/S** o **↑/↓** para avanzar y retroceder, **A/D** o **←/→** para girar. Con el ratón se orbita la cámara alrededor del rover. Con **C**, **1–5** (o botones en pantalla) se cambia a las cámaras a bordo del rover y con **Esc** se vuelve a la vista exterior.

## Qué se pidió
1. Descargar el modelo 3D oficial del Perseverance (NASA-3D-Resources) en `public/models/`.
2. Ponerlo a tamaño real sobre el terreno.
3. Manejarlo con WASD.
4. Que deje huellas.
5. Que la cámara lo siga.
6. Que la consola liste las piezas que son cámaras, para usarlas al final.

## Qué está hecho y dónde
- `public/models/perseverance.glb`: el modelo oficial, de 4,98 MB. Viene comprimido con Draco y con texturas WebP.
- `public/draco/`: el decodificador Draco, copiado de `node_modules/three/examples/jsm/libs/draco/gltf/` para no depender de un CDN.
- `src/rover.js`:
  - `crearRover()` carga el modelo con `GLTFLoader` y `DRACOLoader`. El modelo ya está en metros: mide 3,22 × 2,20 × 3,71 m, con el brazo plegado delante, y su alto coincide con los 2,2 m reales. Solo se reescala si se aleja más de un 15 % de esa medida.
  - El frente del rover mira hacia +Z. `rumbo = π` lo orienta hacia el sol (−Z).
  - La conducción con teclado acelera, frena, gira sobre sí mismo e invierte el giro en marcha atrás. La velocidad máxima es de 3 m/s; el rover real va a unos 4 cm/s.
  - `apoyarEnSuelo()` inclina el rover según la altura bajo las 6 ruedas, simulando el rocker-bogie.
  - `colocarRover(rover, x, z, rumbo)` lo coloca en el terreno. `rover.userData.ruedas(rover)` devuelve las posiciones de las ruedas en el mundo.
  - En la consola escribe `Perseverance cargado (...)` y la lista limpia de cámaras (detectadas por `/cam|lens|watson/i`, excluyendo `/cover|wiring/i` y omitiendo descendientes cuando un antepasado ya está en `camaras`, eliminando las 7 submallas `…HAZCAM_BRACKET…` de `hazcams_rear`).
- `src/huellas.js`: un `InstancedMesh` con búfer circular de 6000 marcas. Pone una marca cada 0,3 m bajo las ruedas centrales de cada lado. El dibujo de los tacos sale de un canvas y se usa como `alphaMap`.
- `src/terreno.js`: `alturaSuelo(x, z)` y `normalSuelo(x, z)`. Interpolan los mismos triángulos que dibuja la malla, porque las celdas miden 2,7 m y `alturaEn()` puede diferir unos centímetros. Úsalas siempre para apoyar cosas que se mueven.
- `src/camaras.js`:
  - Controlador de vistas (`crearControlCamaras`) que combina la vista exterior orbital con las cámaras a bordo detectadas en `rover.userData.camaras` (Mastcam-Z, NavCam, Hazcam delantera, Hazcam trasera y cámaras adicionales como WATSON, cenit y suelo).
  - Gestiona atajos de teclado (`C` para ciclar, `1–9` para selección directa, `Esc` para volver a exterior), botones del HUD y restauración limpia de `OrbitControls`, `camera.up` y `camera.fov`.
- `src/main.js`:
  - Carga el rover de forma asíncrona en (−3, 20) y vincula sus cámaras con `controlCamaras.vincularRover(rover)`.
  - La cámara de seguimiento (`seguirRover`) desplaza `controls.target` con el rover en todos los modos y, en vista exterior, coloca la cámara poco a poco detrás al conducir.
  - `OrbitControls` sin pan, con distancias de 4 a 60 m; en modo a bordo se desactiva para no interferir con la cámara del rover.
  - Expone `window.__marte = { rover, camaras }` solo en desarrollo (`import.meta.env.DEV`).
  - `__sceneReady` solo se activa cuando el rover ya cargó.
- `index.html` y `src/style.css`: selector de cámaras (`#camaras`) en pantalla y texto de ayuda de controles actualizado abajo a la derecha.
- `scripts/check.mjs`: compatible con Windows nativo, macOS, Linux nativo (lanzando Chrome/Chromium/Edge directamente con Playwright) y WSL (conservando CDP + modo de respaldo), con soporte de `CHROME_PATH`, captura en `screenshots/check.png` y volcado de `console.log` y errores.
- `CLAUDE.md`: actualizado con los nuevos módulos (`rover.js`, `huellas.js`, `camaras.js`), `public/models/`, `public/draco/`, `alturaSuelo()`/`normalSuelo()`, controles, `window.__marte` y entorno multiplataforma.

## Completado en código (pendiente de comprobar en ejecución)
> Nota: la última iteración fue únicamente de escritura de código y documentación (sin ejecutar comandos de terminal). Los siguientes puntos quedaron implementados en código y falta validarlos en vivo:
- [x] Limpieza de la lista de cámaras en `src/rover.js` (filtrado por antepasado en `modelo.traverse` para quitar las submallas `…HAZCAM_BRACKET…`).
- [x] Actualización de `CLAUDE.md`.
- [x] Vistas desde las cámaras del rover en `src/camaras.js` + selector en el HUD (`index.html`, `src/style.css`) + integración en `src/main.js` y `window.__marte` en modo desarrollo.
- [x] Soporte multiplataforma y Windows nativo en `scripts/check.mjs` (`CHROME_PATH`, `chromium.launch` directo en nativo y flujo CDP/respaldo en WSL).

## Qué está verificado (en el PC anterior sin GPU)
- La carga inicial del rover y del paisaje funcionó sin errores de consola, a escala real comparado con las rocas, apoyado en el terreno y a contraluz con el sol.
- **No** se pudo comprobar la conducción ni las huellas (ese PC renderizaba con SwiftShader a 0,3 fps), ni tampoco los cambios nuevos de cámaras a bordo y `scripts/check.mjs`.

## Qué falta (verificación manual en ejecución)
1. **Probar en el navegador (`npm run dev`)**:
   - **Conducción y cámara exterior**: comprobar que W/S mueven el rover, A/D lo giran (invirtiendo en marcha atrás), la cámara lo sigue suavemente y las huellas se ven detrás. Si las huellas apenas se notan o son demasiado oscuras, ajustar `color` en `src/huellas.js` y las opacidades de `texturaRodadura()`. Si el rover se inclina hacia el lado equivocado en una pendiente, revisar `apoyarEnSuelo()` en `src/rover.js`.
   - **Vistas desde las cámaras del rover**: probar `C`, `1–5`, `Esc` y los botones del HUD; comprobar que Mastcam-Z, NavCam, Hazcam del./tras. (y demás cámaras detectadas) no recortan la carcasa del rover, que la Hazcam trasera muestra las huellas, que el FOV/encuadre se ve bien y que volver a Exterior restaura `OrbitControls` sin saltos.
   - **Consola en desarrollo**: verificar que `Perseverance cargado (...)` ya no incluye las submallas `…HAZCAM_BRACKET…` y que `window.__marte.rover` y `window.__marte.camaras` están disponibles en DevTools.
2. **Comprobar `npm run check`** (con `npm run dev` encendido): confirmar que detecta el navegador en tu sistema operativo (o usando `CHROME_PATH`), genera `screenshots/check.png` con el rover cargado y termina con `✓ Sin errores`.
3. **Comprobar `npm run build`**: confirmar que la compilación de producción en `dist/` termina sin errores ni advertencias inesperadas.

## Rendimiento: aprovechar la GPU
- En un equipo potente, mantén las sombras de 4096 px (`sol.shadow.mapSize` en `src/main.js`), el bloom y el `pixelRatio` de hasta 2.
- Si va lento, prueba por orden: bajar `sol.shadow.mapSize` a 2048, bajar `SEGMENTOS` de 520 a 360 en `src/terreno.js` y limitar `setPixelRatio` a 1.

## Aviso sobre `npm run check`
- `scripts/check.mjs` detecta automáticamente **Windows nativo, macOS, Linux nativo** (usando `chromium.launch` de Playwright directamente) y **WSL** (lanzando el Chrome/Edge de Windows por CDP). Si el navegador está en una ruta poco habitual, define `CHROME_PATH`.
- En WSL sin `networkingMode=mirrored`, el modo de respaldo (`chrome --screenshot`) **no espera** a que se decodifique el modelo GLB, así que en su captura no sale el rover. El modo Playwright (nativo o WSL con red en espejo) sí espera, porque `__sceneReady` depende de la carga del rover.
