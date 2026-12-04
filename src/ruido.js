// Ruido fractal (fBm) basado en ImprovedNoise de Three.js
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

const perlin = new ImprovedNoise();

// Suma de octavas de ruido Perlin; devuelve aproximadamente [-1, 1]
export function fbm(x, y, z = 0, octavas = 4) {
  let suma = 0, amp = 1, frec = 1, norma = 0;
  for (let i = 0; i < octavas; i++) {
    suma += perlin.noise(x * frec, y * frec, z * frec) * amp;
    norma += amp;
    amp *= 0.5;
    frec *= 2.03;
  }
  return suma / norma;
}

export const ruido = (x, y, z = 0) => perlin.noise(x, y, z);
