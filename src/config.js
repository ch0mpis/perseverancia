// Parámetros compartidos de la escena: dirección del sol, colores y posiciones.
import * as THREE from 'three';

// Sol de tarde: bajo sobre el horizonte, un poco a la izquierda de la vista inicial
export const DIR_SOL = new THREE.Vector3(-0.38, 0.11, -1).normalize();

// Lunas en el cielo (direcciones desde el observador)
export const DIR_FOBOS = new THREE.Vector3(0.5, 0.3, -0.82).normalize();
export const DIR_DEIMOS = new THREE.Vector3(-0.02, 0.52, -0.85).normalize();

// Paleta "caramelo" del cielo y del polvo
export const COLORES = {
  horizonte: new THREE.Color('#d6a06a'),
  medio: new THREE.Color('#b0764a'),
  cenit: new THREE.Color('#5a3a2a'),
  niebla: new THREE.Color('#c58e5e'),
  luzSol: new THREE.Color('#ffc58a'),
};

export const RADIO_CIELO = 1500;
