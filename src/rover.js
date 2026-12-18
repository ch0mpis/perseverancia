// Rover Perseverance: modelo 3D oficial de la NASA, conducido con WASD sobre el terreno.
// Modelo: NASA-3D-Resources, "Mars 2020 Perseverance Rover.glb" (en public/models/).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { alturaSuelo } from './terreno.js';

// Medidas reales del Perseverance (NASA): 3 m de largo, 2,7 m de ancho, 2,2 m de alto
const ALTO_REAL = 2.2;

// Ruedas, medidas en el propio modelo: el frente del rover mira hacia +Z
const RUEDA_X = 1.15;   // distancia del eje central al centro de cada fila de ruedas
const RUEDA_Z = 1.12;   // distancia del eje medio a las ruedas delanteras y traseras
export const ANCHO_RUEDA = 0.4;

// Conducción. El rover real va a ~4 cm/s; aquí se acelera para que se pueda explorar.
const VEL_MAX = 3.0;      // m/s hacia delante
const VEL_ATRAS = 1.5;    // m/s marcha atrás
const ACELERACION = 2.5;  // m/s²
const FRENADO = 4.0;      // m/s² al soltar el acelerador
const GIRO = 0.9;         // rad/s

// Piezas que son cámaras, según su nombre en el modelo.
// "cover" y "wiring" son tapas y cables de las cámaras, no cámaras.
const ES_CAMARA = /cam|lens|watson/i;
const NO_CAMARA = /cover|wiring/i;

// --- Teclado -----------------------------------------------------------------
const teclas = new Set();
addEventListener('keydown', (e) => teclas.add(e.code));
addEventListener('keyup', (e) => teclas.delete(e.code));
addEventListener('blur', () => teclas.clear());

// --- Carga del modelo ----------------------------------------------------------
export async function crearRover() {
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const gltf = await loader.loadAsync('/models/perseverance.glb');
  draco.dispose();

  const modelo = gltf.scene;
  const camaras = [];
  const camarasSet = new Set();
  modelo.traverse((o) => {
    if (!o.name || !ES_CAMARA.test(o.name) || NO_CAMARA.test(o.name)) return;
    // Evita duplicar submallas hijas (p. ej. soportes HAZCAM_BRACKET dentro de hazcams_rear)
    for (let p = o.parent; p; p = p.parent) {
      if (camarasSet.has(p)) return;
    }
    camaras.push(o);
    camarasSet.add(o);
  });

  // Escala real: el modelo ya viene en metros; se comprueba con la altura total
  // y solo se corrige si se aleja mucho de la medida oficial.
  const caja = new THREE.Box3().setFromObject(modelo);
  const tam = caja.getSize(new THREE.Vector3());
  if (Math.abs(tam.y - ALTO_REAL) / ALTO_REAL > 0.15) {
    modelo.scale.setScalar(ALTO_REAL / tam.y);
    caja.setFromObject(modelo);
    caja.getSize(tam);
  }
  modelo.position.y -= caja.min.y; // ruedas apoyadas en y = 0

  // Sombras selectivas: solo proyectan sombra las piezas grandes (>= 0,25 m)
  // para evitar cientos de draw calls de sombra en tornillos, cables y soportes.
  modelo.updateMatrixWorld(true);
  const cajaSub = new THREE.Box3();
  const tamSub = new THREE.Vector3();
  let mallasSombra = 0;
  let mallasTotal = 0;
  modelo.traverse((o) => {
    if (!o.isMesh) return;
    mallasTotal++;
    if (o.geometry) {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (o.geometry.boundingBox) {
        cajaSub.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
        cajaSub.getSize(tamSub);
      } else {
        tamSub.set(0, 0, 0);
      }
    } else {
      cajaSub.setFromObject(o).getSize(tamSub);
    }
    const maxDim = Math.max(tamSub.x, tamSub.y, tamSub.z);
    o.castShadow = maxDim >= 0.25;
    o.receiveShadow = true;
    if (o.castShadow) mallasSombra++;
  });

  // Nombres de las piezas que son cámaras, para usarlas más adelante
  console.log(
    `Perseverance cargado (${tam.x.toFixed(2)} × ${tam.y.toFixed(2)} × ${tam.z.toFixed(2)} m; ` +
    `sombras: ${mallasSombra}/${mallasTotal} mallas). ` +
    `Piezas que son cámaras (${camaras.length}):\n` +
    camaras.map((c) => `  · ${c.name}`).join('\n')
  );

  // El grupo exterior es el que se mueve; el modelo queda dentro con su ajuste
  const rover = new THREE.Group();
  rover.name = 'Perseverance';
  rover.add(modelo);
  rover.userData = {
    camaras,
    rumbo: Math.PI,      // ángulo en Y: con π el frente (+Z) mira hacia -Z, hacia el sol
    velocidad: 0,
    actualizar: (dt) => conducir(rover, dt),
    ruedas: posicionesRuedas,
  };
  return rover;
}

// Coloca el rover en (x, z) sobre el terreno
export function colocarRover(rover, x, z, rumbo = rover.userData.rumbo) {
  rover.position.set(x, 0, z);
  rover.userData.rumbo = rumbo;
  apoyarEnSuelo(rover, 1);
}

// --- Conducción -------------------------------------------------------------
const adelante = new THREE.Vector3();

function conducir(rover, dt) {
  const d = rover.userData;
  const acelera = teclas.has('KeyW') || teclas.has('ArrowUp');
  const frena = teclas.has('KeyS') || teclas.has('ArrowDown');
  const izq = teclas.has('KeyA') || teclas.has('ArrowLeft');
  const der = teclas.has('KeyD') || teclas.has('ArrowRight');

  // Velocidad: acelera hacia el objetivo, o se detiene suavemente
  const objetivo = acelera ? VEL_MAX : frena ? -VEL_ATRAS : 0;
  const tasa = objetivo === 0 ? FRENADO : ACELERACION;
  d.velocidad += THREE.MathUtils.clamp(objetivo - d.velocidad, -tasa * dt, tasa * dt);

  // Giro: el Perseverance puede girar sobre sí mismo, así que gira aunque esté parado.
  // En marcha atrás se invierte, como en un coche.
  const sentido = d.velocidad < -0.05 ? -1 : 1;
  d.rumbo += ((izq ? 1 : 0) - (der ? 1 : 0)) * GIRO * sentido * dt;

  adelante.set(Math.sin(d.rumbo), 0, Math.cos(d.rumbo));
  rover.position.addScaledVector(adelante, d.velocidad * dt);

  // Suavizado de la inclinación: más rápido en movimiento
  apoyarEnSuelo(rover, 1 - Math.exp(-dt * 8));
}

// Posiciones de las seis ruedas en coordenadas del mundo (para el suelo y las huellas)
function posicionesRuedas(rover, salida = []) {
  let i = 0;
  for (const lado of [-1, 1]) {
    for (const fila of [-1, 0, 1]) {
      const v = (salida[i] ??= new THREE.Vector3());
      v.set(lado * RUEDA_X, 0, fila * RUEDA_Z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, rover.userData.rumbo);
      v.x += rover.position.x;
      v.z += rover.position.z;
      v.y = alturaSuelo(v.x, v.z);
      i++;
    }
  }
  return salida;
}

// Inclina el rover según la altura bajo sus ruedas (la suspensión rocker-bogie lo
// mantiene apoyado), y lo sube a la altura media de las ruedas.
const ruedas = [];
const ejeX = new THREE.Vector3(), ejeY = new THREE.Vector3(), ejeZ = new THREE.Vector3();
const base = new THREE.Matrix4();
const qObjetivo = new THREE.Quaternion();

function apoyarEnSuelo(rover, mezcla) {
  posicionesRuedas(rover, ruedas);
  // ruedas: 0-2 en el lado -X local (atrás, medio, delante), 3-5 en el lado +X
  const media = (a, b, c) => (a.y + b.y + c.y) / 3;
  const ladoNeg = media(ruedas[0], ruedas[1], ruedas[2]);
  const ladoPos = media(ruedas[3], ruedas[4], ruedas[5]);
  const tras = (ruedas[0].y + ruedas[3].y) / 2;
  const del = (ruedas[2].y + ruedas[5].y) / 2;

  // Ejes locales a partir de las pendientes del terreno bajo las ruedas
  const rumbo = rover.userData.rumbo;
  ejeZ.set(Math.sin(rumbo) * 2 * RUEDA_Z, del - tras, Math.cos(rumbo) * 2 * RUEDA_Z).normalize();
  ejeX.set(Math.cos(rumbo) * 2 * RUEDA_X, ladoPos - ladoNeg, -Math.sin(rumbo) * 2 * RUEDA_X).normalize();
  ejeY.crossVectors(ejeZ, ejeX).normalize();
  ejeX.crossVectors(ejeY, ejeZ).normalize();
  base.makeBasis(ejeX, ejeY, ejeZ);
  qObjetivo.setFromRotationMatrix(base);

  rover.quaternion.slerp(qObjetivo, mezcla);
  const altura = (ladoNeg + ladoPos) / 2;
  rover.position.y = THREE.MathUtils.lerp(rover.position.y, altura, mezcla);
}
