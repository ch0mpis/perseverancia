# PENDIENTE: continuar el rover Perseverance en otro PC

> Para Claude Code: lee este archivo y `CLAUDE.md`, y continúa con la sección "Qué falta".

## Cómo arrancar en el otro PC
Requisitos: Node 20 o superior y un navegador con aceleración por GPU.

```bash
git clone https://github.com/ch0mpis/perseverancia.git
cd perseverancia
git checkout rover-perseverance
npm install
npm run dev          # abre http://localhost:5173
```

Controles: **W/S** para avanzar y retroceder, **A/D** para girar (también funcionan las flechas). Con el ratón se orbita la cámara alrededor del rover.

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
  - En la consola escribe `Perseverance cargado (...)` y la lista de cámaras, que se detectan por nombre con `/cam|lens|watson/i` y excluyendo `/cover|wiring/i`.
- `src/huellas.js`: un `InstancedMesh` con búfer circular de 6000 marcas. Pone una marca cada 0,3 m bajo las ruedas centrales de cada lado. El dibujo de los tacos sale de un canvas y se usa como `alphaMap`.
- `src/terreno.js`: nuevas `alturaSuelo(x, z)` y `normalSuelo(x, z)`. Interpolan los mismos triángulos que dibuja la malla, porque las celdas miden 2,7 m y `alturaEn()` puede diferir unos centímetros. Úsalas siempre para apoyar cosas que se mueven.
- `src/main.js`:
  - Carga el rover de forma asíncrona en (−3, 20).
  - La cámara de seguimiento (`seguirRover`) se desplaza con el rover y, al conducir, se coloca poco a poco detrás, algo ladeada.
  - `OrbitControls` sin pan, con distancias de 4 a 60 m.
  - La cámara nunca baja del suelo.
  - `__sceneReady` solo se activa cuando el rover ya cargó.
- `index.html` y `src/style.css`: texto de ayuda de los controles, abajo a la derecha.
- `scripts/check.mjs`: además de los errores, muestra los `console.log` de la página.

## Qué está verificado (en el PC sin GPU)
- La página carga sin errores de consola.
- El rover aparece a escala real comparado con las rocas, apoyado en el terreno y a contraluz con el sol.
- La consola lista las cámaras: `lens`, `Mastcam_Z_cams`, `NavCams`, `hazcams_front`, `hazcams_rear`, `WATSON`, `Up_Look_Camera` y `Down_Look_Camera`, más 7 submallas `10461523-101_A-REAR_-Y_HAZCAM_BRACKET_…` que sobran (ver la tarea 2).
- **No** se pudo comprobar la conducción ni las huellas. Ese PC renderiza por software (SwiftShader) a 0,3 fps y el paso de tiempo está limitado a 0,05 s por fotograma, así que el rover casi no avanzaba.

## Qué falta
1. **Probar en el navegador del PC nuevo**: que W mueva el rover, que A y D lo giren, que la cámara lo siga y que las huellas se vean detrás. Si las huellas apenas se notan o son demasiado oscuras, ajusta `color` en `src/huellas.js` y las opacidades de `texturaRodadura()`. Si el rover se inclina hacia el lado equivocado en una pendiente, revisa los signos de `ejeX` y `ejeZ` en `apoyarEnSuelo()` (`src/rover.js`).
2. **Limpiar la lista de cámaras** (`src/rover.js`, dentro de `modelo.traverse`): no añadir un objeto si algún antepasado suyo ya está en `camaras`. Así desaparecen las submallas `…HAZCAM_BRACKET…` de `hazcams_rear`.
3. **Actualizar `CLAUDE.md`**: añadir `rover.js`, `huellas.js`, `public/models/` y `public/draco/` a la estructura, y que `alturaSuelo()` es la función para apoyar objetos móviles.
4. **Paso final previsto**: usar las cámaras del rover, por ejemplo con vistas desde Mastcam-Z, NavCams o las Hazcams. Para tenerlas a mano en la consola, conviene exponer `window.__marte = { rover }` solo en desarrollo (`import.meta.env.DEV`). La lista está en `rover.userData.camaras`.
5. `npm run build` para confirmar que la compilación de producción funciona.

## Rendimiento: aprovechar la GPU
- En un equipo potente, mantén las sombras de 4096 px (`sol.shadow.mapSize` en `src/main.js`), el bloom y el `pixelRatio` de hasta 2.
- Si va lento, prueba por orden: bajar `sol.shadow.mapSize` a 2048, bajar `SEGMENTOS` de 520 a 360 en `src/terreno.js` y limitar `setPixelRatio` a 1.

## Aviso sobre `npm run check`
- Está hecho para **WSL con el Chrome de Windows** (ruta `CHROME` en `scripts/check.mjs`). En Windows nativo, Mac o Linux, cambia esa ruta por la del Chrome local, o usa `chromium.launch({ executablePath })` de Playwright en lugar de `connectOverCDP`.
- El modo de respaldo (`chrome --screenshot`) **no espera** a que se decodifique el modelo, así que en su captura no sale el rover. El modo Playwright sí espera, porque `__sceneReady` depende de la carga.
