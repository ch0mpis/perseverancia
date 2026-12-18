// Rocas dispersas: varias formas base deformadas, repetidas con InstancedMesh
import * as THREE from 'three';
import { fbm, ruido } from './ruido.js';
import { alturaEn } from './terreno.js';

// Generador aleatorio con semilla, para que el paisaje sea siempre el mismo
function aleatorio(semilla) {
  return () => {
    semilla = (semilla * 16807) % 2147483647;
    return (semilla - 1) / 2147483646;
  };
}

// Crea una roca irregular a partir de un icosaedro
function formaRoca(semilla, detalle = 2) {
  const geo = new THREE.IcosahedronGeometry(1, detalle);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 0.9 + semilla, v.y * 0.9, v.z * 0.9, 4);
    const facetas = Math.abs(ruido(v.x * 2.5 + semilla, v.y * 2.5, v.z * 2.5)) * 0.25;
    v.multiplyScalar(1 + n * 0.55 - facetas);
    v.y *= 0.62; // rocas más achatadas
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function crearRocas() {
  const grupo = new THREE.Group();
  const rnd = aleatorio(12345);
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
  });

  const FORMAS = 6;
  const POR_FORMA = 70;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const pos = new THREE.Vector3();
  const esc = new THREE.Vector3();
  const color = new THREE.Color();

  for (let f = 0; f < FORMAS; f++) {
    const inst = new THREE.InstancedMesh(formaRoca(f * 17.3), material, POR_FORMA);
    inst.castShadow = true;
    inst.receiveShadow = true;

    for (let i = 0; i < POR_FORMA; i++) {
      // Más rocas cerca del observador: radio con distribución cuadrática
      const ang = rnd() * Math.PI * 2;
      const r = 6 + Math.pow(rnd(), 1.8) * 230;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r - 10;

      // Unas pocas rocas grandes, la mayoría pequeñas
      const grande = rnd() < 0.06;
      const s = grande ? 2.5 + rnd() * 3 : 0.25 + Math.pow(rnd(), 2) * 1.4;

      e.set(rnd() * 0.5, rnd() * Math.PI * 2, rnd() * 0.5);
      q.setFromEuler(e);
      const y = alturaEn(x, z) - s * 0.18; // ligeramente enterradas
      pos.set(x, y, z);
      esc.set(s * (0.8 + rnd() * 0.6), s, s * (0.8 + rnd() * 0.6));
      m.compose(pos, q, esc);
      inst.setMatrixAt(i, m);

      // Tonos de basalto marrón grisáceo con polvo rojizo
      color.setHSL(0.04 + rnd() * 0.03, 0.35 + rnd() * 0.15, 0.2 + rnd() * 0.12);
      inst.setColorAt(i, color);
    }
    grupo.add(inst);
  }

  // Una roca protagonista en primer plano
  const heroe = new THREE.Mesh(formaRoca(99.1, 3), material.clone());
  heroe.material.color.set('#5a3a2c');
  const hx = 7, hz = 14;
  heroe.position.set(hx, alturaEn(hx, hz) + 0.4, hz);
  heroe.scale.set(3.2, 2.6, 2.4);
  heroe.rotation.y = 0.7;
  heroe.castShadow = heroe.receiveShadow = true;
  grupo.add(heroe);

  return grupo;
}
