// Paisaje de Marte al atardecer: punto de entrada.
// Arma la escena con los módulos de cada elemento y aplica el postprocesado.
import './registro-errores.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { COLORES, DIR_SOL } from './config.js';
import { crearTerreno, alturaSuelo } from './terreno.js';
import { crearRocas } from './rocas.js';
import { crearCielo } from './cielo.js';
import { crearLunas } from './lunas.js';
import { crearPolvo } from './polvo.js';
import { crearRover, colocarRover } from './rover.js';
import { crearHuellas } from './huellas.js';
import { crearControlCamaras } from './camaras.js';
import { crearMonitorRendimiento } from './rendimiento.js';
import { crearControlMision } from './control-mision.js';
import { crearFotosCamaras } from './fotos-camaras.js';

// --- Renderizador ---------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // sombras de borde suave
renderer.shadowMap.autoUpdate = false; // sombras bajo demanda (ahorra el pase completo en reposo)
renderer.shadowMap.needsUpdate = true;
renderer.info.autoReset = false; // se reinicia una vez por fotograma para contar todas las pasadas
document.body.appendChild(renderer.domElement);

// --- Escena y cámara --------------------------------------------------------
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(COLORES.niebla, 0.0042); // bruma de polvo

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 4000);

// Punto de partida del rover, de cara al sol (hacia -Z)
const INICIO = { x: -3, z: 20, rumbo: Math.PI };
// La cámara mira al rover desde atrás y a un lado, a la altura de una persona
const ALTURA_MIRADA = 1.2;
const OFFSET_CAMARA = new THREE.Vector3(4.5, 2.6, 8.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(INICIO.x, alturaSuelo(INICIO.x, INICIO.z) + ALTURA_MIRADA, INICIO.z);
camera.position.copy(controls.target).add(OFFSET_CAMARA);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.enablePan = false; // la cámara siempre gira alrededor del rover
controls.minDistance = 4;
controls.maxDistance = 60;
controls.maxPolarAngle = Math.PI * 0.495; // no atravesar el suelo

// Selector de cámaras (Exterior orbital + cámaras a bordo del rover)
const controlCamaras = crearControlCamaras({
  camera,
  controls,
  contenedor: document.getElementById('camaras'),
});

// Control de misión dentro del juego (4 datos reales de Percy, ocultable con T)
const controlMision = crearControlMision({
  contenedor: document.getElementById('control-mision'),
});

// Puntos brillantes sobre las 4 cámaras del rover para abrir fotos reales de Marte
const fotosCamaras = crearFotosCamaras({
  camera,
  capaPuntos: document.getElementById('puntos-camara'),
  visor: document.getElementById('visor-foto'),
  flashEl: document.getElementById('flash-obturador'),
});

// --- Elementos del paisaje -------------------------------------------------
scene.add(crearCielo());
scene.add(crearTerreno());
scene.add(crearRocas());
scene.add(crearLunas());
const polvo = crearPolvo();
scene.add(polvo);
const huellas = crearHuellas();
scene.add(huellas);

// --- Rover Perseverance (se carga en segundo plano) --------------------------
let rover = null;
const posAnterior = new THREE.Vector3();
const ruedasHuella = [];

// Control de sombras bajo demanda: actualiza como máximo cada ~50 ms en movimiento
// y una vez exacta cuando el rover se detiene o acaba de cargarse.
const INTERVALO_SOMBRA_MS = 50;
const sombraPosAnterior = new THREE.Vector3();
let sombraRumboAnterior = NaN;
let sombraUltimoMs = -Infinity;

function marcarSombraActualizada(ahora) {
  if (rover) {
    sombraPosAnterior.copy(rover.position);
    sombraRumboAnterior = rover.userData.rumbo;
  }
  sombraUltimoMs = ahora;
  renderer.shadowMap.needsUpdate = true;
}

function actualizarSombraRover(ahora, enMovimiento) {
  const desfasada =
    rover.position.distanceToSquared(sombraPosAnterior) > 1e-6 ||
    Math.abs(rover.userData.rumbo - sombraRumboAnterior) > 1e-4;

  if (!desfasada) return;

  if (!enMovimiento || ahora - sombraUltimoMs >= INTERVALO_SOMBRA_MS) {
    marcarSombraActualizada(ahora);
  }
}

crearRover()
  .then((r) => {
    rover = r;
    colocarRover(rover, INICIO.x, INICIO.z, INICIO.rumbo);
    posAnterior.copy(rover.position);
    scene.add(rover);
    rover.updateMatrixWorld(true);
    marcarSombraActualizada(performance.now());
    controlCamaras.vincularRover(rover);
    fotosCamaras.vincularRover(rover);
    if (import.meta.env.DEV && window.__marte) {
      window.__marte.rover = rover;
    }
    fotogramas = 0; // el check espera a ver el rover ya dibujado
  })
  .catch((e) => {
    console.error('No se pudo cargar el modelo del Perseverance:', e);
    rover = false;
  });

// Cámara de seguimiento: se desplaza con el rover conservando el encuadre que
// haya elegido el usuario con el ratón, y al conducir se coloca poco a poco detrás.
let arrastrando = false;
controls.addEventListener('start', () => (arrastrando = true));
controls.addEventListener('end', () => (arrastrando = false));
const delta = new THREE.Vector3();
const offset = new THREE.Vector3();
const LADO_CAMARA = 0.35; // radianes: un poco ladeada para no tapar el sol con el rover

function seguirRover(dt) {
  delta.subVectors(rover.position, posAnterior);
  posAnterior.copy(rover.position);
  // El objetivo siempre acompaña al rover (mantiene las sombras centradas y
  // deja la cámara exterior encuadrada al volver desde una cámara a bordo)
  controls.target.add(delta);

  if (!controlCamaras.esExterior()) return;

  camera.position.add(delta);

  // Al conducir, girar la cámara alrededor del rover hasta quedar detrás de él
  const { velocidad, rumbo } = rover.userData;
  if (!arrastrando && Math.abs(velocidad) > 0.3) {
    offset.subVectors(camera.position, controls.target);
    const actual = Math.atan2(offset.x, offset.z);
    const deseado = rumbo + Math.PI + LADO_CAMARA;
    const diferencia = Math.atan2(Math.sin(deseado - actual), Math.cos(deseado - actual));
    const giro = diferencia * (1 - Math.exp(-dt * 1.5));
    offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, giro);
    camera.position.copy(controls.target).add(offset);
  }
}

// --- Iluminación: sol de tarde y luz ambiental del cielo -------------------
const sol = new THREE.DirectionalLight(COLORES.luzSol, 3.2);
sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048);
sol.shadow.bias = -0.0004;
sol.shadow.normalBias = 0.04;
const cam = sol.shadow.camera;
cam.left = -95; cam.right = 95; cam.top = 95; cam.bottom = -95;
cam.near = 1; cam.far = 900;
scene.add(sol, sol.target);

// La luz sigue al objetivo de la cámara para mantener las sombras nítidas donde se mira
function colocarSol() {
  sol.target.position.copy(controls.target);
  sol.position.copy(controls.target).addScaledVector(DIR_SOL, 400);
}
colocarSol();

// Cielo caramelo arriba, rebote rojizo del suelo abajo
scene.add(new THREE.HemisphereLight('#e0aa78', '#6b2f16', 0.9));

// --- Postprocesado: bloom suave para el sol ---------------------------------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.7, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// --- Monitor de rendimiento y calidad adaptativa ----------------------------
const rendimiento = crearMonitorRendimiento({ renderer, composer, bloom, sol });

if (import.meta.env.DEV) {
  window.__marte = {
    rover: null,
    camaras: controlCamaras,
    rendimiento,
    mision: controlMision,
    fotos: fotosCamaras,
  };
}

// --- Bucle de animación -----------------------------------------------------
const reloj = new THREE.Timer();
let fotogramas = 0;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    rendimiento.pausar();
  } else {
    reloj.reset();
  }
});

renderer.setAnimationLoop(() => {
  if (document.hidden) {
    rendimiento.pausar();
    return;
  }

  reloj.update();
  const dt = Math.min(reloj.getDelta(), 0.05);
  const t = reloj.getElapsed();

  if (rover) {
    const rumboAnterior = rover.userData.rumbo;
    rover.userData.actualizar(dt);
    const enMovimiento =
      rover.position.distanceToSquared(posAnterior) > 1e-8 ||
      Math.abs(rover.userData.rumbo - rumboAnterior) > 1e-5;
    // Huellas de las ruedas centrales de cada lado (las demás pisan casi el mismo surco)
    const r = rover.userData.ruedas(rover, ruedasHuella);
    huellas.userData.actualizar([r[1], r[4]]);
    seguirRover(dt);
    actualizarSombraRover(performance.now(), enMovimiento);
  }

  if (controlCamaras.esExterior()) {
    controls.update();
    // La cámara exterior nunca se mete bajo una duna
    const suelo = alturaSuelo(camera.position.x, camera.position.z) + 0.6;
    if (camera.position.y < suelo) camera.position.y = suelo;
  } else {
    controlCamaras.actualizar();
    // Margen mínimo sobre el terreno para no levantar artificialmente las Hazcams bajas
    const suelo = alturaSuelo(camera.position.x, camera.position.z) + 0.08;
    if (camera.position.y < suelo) camera.position.y = suelo;
  }
  colocarSol();

  // El polvo acompaña a la cámara
  polvo.position.set(camera.position.x, 0, camera.position.z);
  polvo.position.y = alturaSuelo(camera.position.x, camera.position.z) - 2;
  polvo.userData.actualizar(dt, t);

  renderer.info.reset();
  composer.render();
  fotosCamaras.actualizar(!controlCamaras.esExterior());
  rendimiento.registrarFotograma();

  // Señal para "npm run check": la escena ya se dibujó varias veces
  if (!window.__sceneReady && rover !== null && ++fotogramas >= 15) {
    window.__sceneReady = true;
    rendimiento.marcarListo();
  }
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  rendimiento.redimensionar(innerWidth, innerHeight);
});
