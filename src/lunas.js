// Fobos y Deimos: lunas pequeñas e irregulares, iluminadas por el sol.
// Su tamaño aparente está exagerado (es una escena "de película").
import * as THREE from 'three';
import { fbm } from './ruido.js';
import { DIR_FOBOS, DIR_DEIMOS, RADIO_CIELO } from './config.js';

// Cuerpo irregular tipo "patata" con cráteres suaves
function cuerpoIrregular(semilla, alargamiento) {
  const geo = new THREE.IcosahedronGeometry(1, 5);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 1.4 + semilla, v.y * 1.4, v.z * 1.4, 5);
    v.multiplyScalar(1 + n * 0.35);
    v.x *= alargamiento;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function crearLuna(semilla, alargamiento, radio, dir, color) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 1, fog: false });
  const luna = new THREE.Mesh(cuerpoIrregular(semilla, alargamiento), mat);
  luna.scale.setScalar(radio);
  luna.position.copy(dir).multiplyScalar(RADIO_CIELO * 0.8);
  luna.rotation.set(semilla, semilla * 2, 0.3);
  return luna;
}

export function crearLunas() {
  const grupo = new THREE.Group();
  // Fobos: más grande y alargada
  const fobos = crearLuna(3.7, 1.45, 26, DIR_FOBOS, '#9a8476');
  // Deimos: más pequeña y lejana
  const deimos = crearLuna(11.2, 1.2, 9, DIR_DEIMOS, '#b09a8a');
  grupo.add(fobos, deimos);
  grupo.userData = { fobos, deimos };
  return grupo;
}
