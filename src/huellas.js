// Huellas del rover: tiras de marcas en la arena detrás de cada fila de ruedas.
// Cada marca es un rectángulo pegado al suelo (InstancedMesh) con el dibujo de los
// tacos de las ruedas del Perseverance, generado en un canvas.
import * as THREE from 'three';
import { alturaSuelo, normalSuelo } from './terreno.js';
import { ANCHO_RUEDA } from './rover.js';

const MAX_MARCAS = 6000;   // al llenarse, se reutilizan las más antiguas
const PASO = 0.3;          // metros recorridos entre marcas
const ELEVACION = 0.015;   // separación del suelo para que no parpadee

// Dibujo de la banda de rodadura: tacos en V, como los de las ruedas reales.
// Se repite a lo largo de la huella, así que el patrón se cierra sobre sí mismo.
// alphaMap lee el canal verde: blanco = huella marcada, negro = transparente.
function texturaRodadura() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 64);
  // Base: arena aplastada, más oscura en el centro de la banda
  const grad = g.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.12, 'rgba(255,255,255,0.35)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.88, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  // Tacos: dos marcas curvas por cada vuelta del patrón
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = 6;
  g.lineCap = 'round';
  for (const y of [8, 40]) {
    g.beginPath();
    g.moveTo(8, y + 10);
    g.quadraticCurveTo(32, y - 6, 56, y + 10);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function crearHuellas() {
  // Rectángulo tumbado: ancho en X, largo en Z (sentido de avance)
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    color: '#3a1a0c',
    alphaMap: texturaRodadura(),
    transparent: true,
    depthWrite: false,
    roughness: 1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const malla = new THREE.InstancedMesh(geo, mat, MAX_MARCAS);
  malla.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  malla.count = 0;
  malla.receiveShadow = true;
  malla.frustumCulled = false; // las marcas se reparten por todo el terreno
  malla.renderOrder = 1;

  let siguiente = 0;          // posición del búfer circular
  const ultimas = [];         // último punto marcado por cada rueda
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qGiro = new THREE.Quaternion();
  const n = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const centro = new THREE.Vector3();
  const escala = new THREE.Vector3();
  const ARRIBA = new THREE.Vector3(0, 1, 0);

  function marcar(desde, hasta) {
    dir.subVectors(hasta, desde);
    dir.y = 0;
    const largo = dir.length();
    centro.addVectors(desde, hasta).multiplyScalar(0.5);
    centro.y = alturaSuelo(centro.x, centro.z) + ELEVACION;

    // Orientación: girar hacia la dirección de avance y luego inclinar según el suelo
    qGiro.setFromAxisAngle(ARRIBA, Math.atan2(dir.x, dir.z));
    q.setFromUnitVectors(ARRIBA, normalSuelo(centro.x, centro.z, n)).multiply(qGiro);
    escala.set(ANCHO_RUEDA, 1, largo);
    m.compose(centro, q, escala);
    malla.setMatrixAt(siguiente, m);

    siguiente = (siguiente + 1) % MAX_MARCAS;
    malla.count = Math.max(malla.count, siguiente === 0 ? MAX_MARCAS : siguiente);
    malla.instanceMatrix.needsUpdate = true;
  }

  // Se llama cada fotograma con las posiciones de las ruedas que dejan huella
  malla.userData.actualizar = (ruedas) => {
    ruedas.forEach((p, i) => {
      if (!ultimas[i]) {
        ultimas[i] = p.clone();
        return;
      }
      const d = Math.hypot(p.x - ultimas[i].x, p.z - ultimas[i].z);
      if (d >= PASO) {
        marcar(ultimas[i], p);
        ultimas[i].copy(p);
      }
    });
  };

  return malla;
}
