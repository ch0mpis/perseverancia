// Polvo suspendido: miles de partículas que derivan con el viento alrededor de la cámara
import * as THREE from 'three';

const CANTIDAD = 5000;
const CAJA = new THREE.Vector3(240, 45, 240);

// Textura circular suave generada en un canvas
function texturaPunto() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function crearPolvo() {
  const pos = new Float32Array(CANTIDAD * 3);
  for (let i = 0; i < CANTIDAD; i++) {
    pos[i * 3] = (Math.random() - 0.5) * CAJA.x;
    pos[i * 3 + 1] = Math.pow(Math.random(), 2) * CAJA.y; // más denso cerca del suelo
    pos[i * 3 + 2] = (Math.random() - 0.5) * CAJA.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  const mat = new THREE.PointsMaterial({
    map: texturaPunto(),
    color: '#ffcf9a',
    size: 0.35,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const puntos = new THREE.Points(geo, mat);
  puntos.frustumCulled = false;

  // Animación: deriva con el viento y reaparece al salir de la caja
  puntos.userData.actualizar = (dt, t) => {
    const p = geo.attributes.position.array;
    for (let i = 0; i < CANTIDAD; i++) {
      const k = i * 3;
      p[k] += dt * (3.2 + Math.sin(i * 0.37 + t * 0.6) * 0.8);
      p[k + 1] += dt * Math.sin(i * 1.3 + t * 0.9) * 0.25;
      p[k + 2] += dt * 1.1;
      if (p[k] > CAJA.x / 2) p[k] -= CAJA.x;
      if (p[k + 2] > CAJA.z / 2) p[k + 2] -= CAJA.z;
      if (p[k + 1] < 0) p[k + 1] += CAJA.y;
      if (p[k + 1] > CAJA.y) p[k + 1] -= CAJA.y;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return puntos;
}
