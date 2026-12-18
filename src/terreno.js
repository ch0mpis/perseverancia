// Terreno marciano: dunas de cresta, ondulaciones de viento y el borde del cráter a lo lejos
import * as THREE from 'three';
import { fbm, ruido } from './ruido.js';

const TAM = 1400;       // ancho del terreno en metros
const SEGMENTOS = 360;  // resolución de la malla

// Dirección del viento dominante: las crestas de las dunas son perpendiculares a ella
const VIENTO = new THREE.Vector2(0.8, 0.6).normalize();

// Altura del terreno en (x, z). Se exporta para apoyar rocas y cámara sobre el suelo.
export function alturaEn(x, z) {
  // Deformación del dominio para que las crestas no sean rectas
  const wx = x + fbm(x * 0.008, z * 0.008, 1.7) * 40;
  const wz = z + fbm(x * 0.008, z * 0.008, 8.3) * 40;

  // Dunas: perfil asimétrico de cresta (1 - |sin|) a lo largo del viento
  const u = (wx * VIENTO.x + wz * VIENTO.y) * 0.045;
  const cresta = 1 - Math.abs(Math.sin(u));
  const intensidad = 0.55 + 0.45 * fbm(x * 0.006, z * 0.006, 3.1);
  let h = Math.pow(cresta, 2.2) * 6.5 * intensidad;

  // Ondulación grande del suelo
  h += fbm(x * 0.0035, z * 0.0035, 5.0, 3) * 9;

  // Ondulitas finas de arena (ripples)
  const v = (x * VIENTO.y - z * VIENTO.x) * 0.9 + ruido(x * 0.05, z * 0.05) * 3;
  h += Math.sin(v) * 0.06;

  // Borde del cráter Jezero: un anillo montañoso lejano
  const r = Math.hypot(x, z);
  const borde = THREE.MathUtils.smoothstep(r, 360, 620);
  h += borde * (35 + fbm(x * 0.006, z * 0.006, 9.9, 5) * 45 + Math.abs(fbm(x * 0.02, z * 0.02, 2.2)) * 25);

  return h;
}

// Alturas de los vértices de la malla, guardadas al crearla (fila = z, columna = x)
let rejilla = null;
const LADO = SEGMENTOS + 1;
const CELDA = TAM / SEGMENTOS;

// Altura de la superficie tal como se dibuja: interpola el mismo triángulo de la malla
// que contiene (x, z). Las celdas miden ~3,9 m, así que alturaEn() puede diferir unos
// centímetros; para apoyar el rover y sus huellas hace falta la altura exacta.
export function alturaSuelo(x, z) {
  if (!rejilla) return alturaEn(x, z);
  const fx = (x + TAM / 2) / CELDA, fz = (z + TAM / 2) / CELDA;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  if (ix < 0 || iz < 0 || ix >= SEGMENTOS || iz >= SEGMENTOS) return alturaEn(x, z);
  const u = fx - ix, v = fz - iz;
  // Esquinas como en PlaneGeometry: a (ix,iz), b (ix,iz+1), c (ix+1,iz+1), d (ix+1,iz).
  // Cada celda se divide por la diagonal b-d en los triángulos (a,b,d) y (b,c,d).
  const ha = rejilla[iz * LADO + ix], hb = rejilla[(iz + 1) * LADO + ix];
  const hc = rejilla[(iz + 1) * LADO + ix + 1], hd = rejilla[iz * LADO + ix + 1];
  if (u + v <= 1) return ha + u * (hd - ha) + v * (hb - ha);
  return hc + (1 - u) * (hb - hc) + (1 - v) * (hd - hc);
}

// Normal de la superficie dibujada en (x, z), por diferencias finitas
export function normalSuelo(x, z, salida = new THREE.Vector3()) {
  const e = 0.25;
  const dx = alturaSuelo(x + e, z) - alturaSuelo(x - e, z);
  const dz = alturaSuelo(x, z + e) - alturaSuelo(x, z - e);
  return salida.set(-dx, 2 * e, -dz).normalize();
}

export function crearTerreno() {
  const geo = new THREE.PlaneGeometry(TAM, TAM, SEGMENTOS, SEGMENTOS);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colores = new Float32Array(pos.count * 3);
  rejilla = new Float32Array(pos.count);

  // Colores de la arena: óxido en los valles, ocre claro en las crestas
  const valle = new THREE.Color('#7a3a1c');
  const base = new THREE.Color('#a85a2e');
  const cresta = new THREE.Color('#d08a52');
  const roca = new THREE.Color('#6a4434');
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = alturaEn(x, z);
    pos.setY(i, h);
    // Tras rotateX(-π/2) el orden de los vértices va por filas de z creciente
    rejilla[i] = h;

    // Mezcla de color según altura local y algo de ruido
    const t = THREE.MathUtils.clamp((h + 6) / 16, 0, 1);
    c.copy(valle).lerp(base, Math.min(1, t * 1.6));
    if (t > 0.55) c.lerp(cresta, (t - 0.55) * 1.6);
    const manchas = fbm(x * 0.03, z * 0.03, 4.4);
    c.lerp(roca, THREE.MathUtils.clamp(manchas * 0.9, 0, 0.45));
    // Las montañas del borde, algo más oscuras y rocosas
    const r = Math.hypot(x, z);
    c.lerp(roca, THREE.MathUtils.smoothstep(r, 380, 560) * 0.5);
    const var_ = 1 + ruido(x * 0.4, z * 0.4) * 0.06;
    colores.set([c.r * var_, c.g * var_, c.b * var_], i * 3);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colores, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.97,
    metalness: 0,
  });
  const malla = new THREE.Mesh(geo, mat);
  malla.receiveShadow = true;
  malla.castShadow = false; // ahorra ~259k triángulos en el pase de sombras; el rover y las rocas siguen proyectando sombra sobre el suelo
  return malla;
}
