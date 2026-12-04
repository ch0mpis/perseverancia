# Proyecto Perseverancia: paisaje cinematográfico de Marte

Paisaje 3D de Marte al atardecer con **Three.js** y **Vite**. Se ven dunas, rocas, un cielo color caramelo con polvo, un sol de tarde con luz cálida y sombras suaves, y las dos lunas, Fobos y Deimos. La prioridad es que se vea "de película" usando geometría procedural: ruido, mallas deformadas e instancias, sin modelos ni texturas externas.

## Comandos
- `npm run dev`: servidor de Vite en `http://localhost:5173`, con recarga en vivo.
- `npm run check`: abre la página en el Chrome de Windows sin interfaz, guarda `screenshots/check.png` y lista los errores de consola. Termina con código 1 si hay errores. El servidor de desarrollo tiene que estar encendido.
- `npm run build`: compilación de producción en `dist/`.

## Estructura (`src/`)
- `main.js`: renderizador, cámara con `OrbitControls`, luces, postprocesado (bloom) y bucle de animación. Pone `window.__sceneReady = true` tras unos fotogramas para que el check sepa cuándo capturar.
- `config.js`: direcciones del sol y de las lunas, y la paleta de colores.
- `terreno.js`: dunas de cresta, ondulaciones de arena y el borde del cráter. Exporta `alturaEn(x, z)` para apoyar objetos en el suelo.
- `rocas.js`: rocas deformadas con `InstancedMesh`.
- `cielo.js`: shader del cielo (degradado, halo solar y disco del sol).
- `lunas.js`: Fobos y Deimos.
- `polvo.js`: partículas de polvo arrastradas por el viento.
- `ruido.js`: ruido fBm basado en `ImprovedNoise`.
- `registro-errores.js`: solo en desarrollo. Repite los errores con la marca `__CHECK_ERROR__` para el modo de respaldo del check.

## Entorno (WSL)
- El proyecto vive en `/mnt/c`. Esos archivos no avisan de los cambios, así que `vite.config.js` usa `usePolling` para que funcione la recarga en vivo.
- Chrome está instalado en Windows. Para que el check use Playwright (`playwright-core` con `connectOverCDP`, sin descargar navegadores) hace falta la red de WSL en espejo: añade `networkingMode=mirrored` en la sección `[wsl2]` de `C:\Users\<usuario>\.wslconfig` y ejecuta `wsl --shutdown`. Sin eso, el check usa el modo de respaldo: `chrome.exe --screenshot` y lee los errores en el registro de Chrome.

## Convenciones
- Español en los comentarios, los textos de la interfaz y los mensajes.
- Un módulo por elemento del paisaje, comentado para que se pueda entender y modificar por separado.
- Después de cada cambio visual importante, ejecuta `npm run check` y revisa la captura.
