# Proyecto Perseverancia: paisaje cinematográfico de Marte

Paisaje 3D de Marte al atardecer con **Three.js** y **Vite**. Se ven dunas, rocas, un cielo color caramelo con polvo, un sol de tarde con luz cálida y sombras suaves, las dos lunas (Fobos y Deimos) y el rover **Perseverance** a escala real (modelo oficial de la NASA), que se conduce sobre el terreno dejando huellas y permite alternar entre la cámara exterior y sus cámaras a bordo. El entorno se genera de forma procedural con ruido, mallas deformadas e instancias.

## Comandos
- `npm run dev`: servidor de Vite en `http://localhost:5173`, con recarga en vivo.
- `npm run check`: abre la página en Chrome/Chromium/Edge sin interfaz, guarda `screenshots/check.png`, muestra los `console.log` y lista los errores de consola/red. Termina con código 1 si hay errores. El servidor de desarrollo tiene que estar encendido.
- `npm run build`: compilación de producción en `dist/`.

## Controles y depuración
- **Conducción del rover**: **W/S** o **↑/↓** para avanzar y retroceder; **A/D** o **←/→** para girar (en marcha atrás el giro se invierte).
- **Cámara exterior**: ratón para orbitar y hacer zoom alrededor del rover; al conducir la cámara lo sigue y se orienta detrás.
- **Cambio de cámaras**: tecla **C** para ciclar vistas, **1–5** (y números siguientes si hay más cámaras a bordo detectadas) para saltar a una vista concreta, **Esc** para volver a la vista exterior, o los botones del selector en pantalla.
- **Consola en desarrollo**: con `import.meta.env.DEV`, se expone `window.__marte` (con `rover` y el controlador `camaras`) para inspeccionar el rover y sus cámaras desde las DevTools.

## Estructura
### Código fuente (`src/`)
- `main.js`: renderizador, cámara con `OrbitControls`, seguimiento del rover, integración de cámaras a bordo, luces, postprocesado (bloom) y bucle de animación. Expone `window.__marte` en desarrollo y pone `window.__sceneReady = true` cuando el rover ya cargó y se dibujaron unos fotogramas.
- `config.js`: direcciones del sol y de las lunas, y la paleta de colores.
- `terreno.js`: dunas de cresta, ondulaciones de arena y el borde del cráter. Exporta `alturaSuelo(x, z)` y `normalSuelo(x, z)` —que interpolan los triángulos reales de la malla— para apoyar objetos móviles (rover, huellas, cámara), además de `alturaEn(x, z)` para la altura analítica base.
- `rocas.js`: rocas deformadas con `InstancedMesh`.
- `cielo.js`: shader del cielo (degradado, halo solar y disco del sol).
- `lunas.js`: Fobos y Deimos.
- `polvo.js`: partículas de polvo arrastradas por el viento.
- `rover.js`: carga del modelo GLB del Perseverance con `GLTFLoader` + `DRACOLoader`, detección limpia de sus piezas de cámara (`rover.userData.camaras`), conducción por teclado y apoyo sobre las 6 ruedas (`apoyarEnSuelo()`).
- `huellas.js`: marcas de rodadura tras el rover mediante `InstancedMesh` con búfer circular y textura procedural.
- `camaras.js`: control de vistas (Exterior orbital + cámaras a bordo del rover como Mastcam-Z, NavCam, Hazcams, etc.), atajos de teclado (`C`, `1–5`, `Esc`) y botones del HUD.
- `ruido.js`: ruido fBm basado en `ImprovedNoise`.
- `registro-errores.js`: solo en desarrollo. Repite los errores con la marca `__CHECK_ERROR__` para el modo de respaldo del check en WSL.

### Recursos estáticos (`public/`)
- `public/models/`: modelo 3D oficial del Perseverance (`perseverance.glb`, comprimido con Draco y texturas WebP).
- `public/draco/`: decodificador Draco local (copiado de `three/examples/jsm/libs/draco/gltf/`) para no depender de un CDN.

## Entorno
- **Windows, macOS y Linux nativos**: `npm run check` (`scripts/check.mjs`) detecta automáticamente Chrome, Chromium o Edge instalado y lo lanza directamente con `playwright-core` (`chromium.launch`), sin descargar navegadores extra. Puedes indicar otra ruta con la variable de entorno `CHROME_PATH` (y otra URL con `CHECK_URL`).
- **WSL**: `vite.config.js` usa `usePolling` porque los archivos bajo `/mnt/c` no notifican cambios. En WSL, `npm run check` detecta el entorno automáticamente y lanza el Chrome/Edge de Windows con `connectOverCDP`; para que funcione con Playwright requiere red en espejo (`networkingMode=mirrored` en `[wsl2]` de `C:\Users\<usuario>\.wslconfig` seguido de `wsl --shutdown`). Sin red en espejo, recurre al modo de respaldo (`chrome.exe --screenshot` y lectura del log de Chrome).

## Convenciones
- Español en los comentarios, los textos de la interfaz y los mensajes.
- Un módulo por elemento del paisaje, comentado para que se pueda entender y modificar por separado.
- Después de cada cambio visual importante, ejecuta `npm run check` y revisa la captura.
