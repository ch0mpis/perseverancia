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
import { crearTerreno, alturaEn } from './terreno.js';
import { crearRocas } from './rocas.js';
import { crearCielo } from './cielo.js';
import { crearLunas } from './lunas.js';
import { crearPolvo } from './polvo.js';

// --- Renderizador ---------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap; // sombras de borde suave
document.body.appendChild(renderer.domElement);

// --- Escena y cámara --------------------------------------------------------
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(COLORES.niebla, 0.0042); // bruma de polvo

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 4000);
const objetivo = new THREE.Vector3(-4, 0, -30);
objetivo.y = alturaEn(objetivo.x, objetivo.z) + 4;
camera.position.set(4, 0, 32);
camera.position.y = alturaEn(camera.position.x, camera.position.z) + 3.2;

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(objetivo);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.12; // giro lento, tipo travelling
controls.minDistance = 8;
controls.maxDistance = 220;
controls.maxPolarAngle = Math.PI * 0.495; // no atravesar el suelo

// --- Elementos del paisaje -------------------------------------------------
scene.add(crearCielo());
scene.add(crearTerreno());
scene.add(crearRocas());
scene.add(crearLunas());
const polvo = crearPolvo();
scene.add(polvo);

// --- Iluminación: sol de tarde y luz ambiental del cielo -------------------
const sol = new THREE.DirectionalLight(COLORES.luzSol, 3.2);
sol.castShadow = true;
sol.shadow.mapSize.set(4096, 4096);
sol.shadow.bias = -0.0004;
sol.shadow.normalBias = 0.04;
const cam = sol.shadow.camera;
cam.left = -140; cam.right = 140; cam.top = 140; cam.bottom = -140;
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

// --- Bucle de animación -----------------------------------------------------
const reloj = new THREE.Clock();
let fotogramas = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(reloj.getDelta(), 0.05);
  const t = reloj.elapsedTime;

  controls.update();
  colocarSol();

  // El polvo acompaña a la cámara
  polvo.position.set(camera.position.x, 0, camera.position.z);
  polvo.position.y = alturaEn(camera.position.x, camera.position.z) - 2;
  polvo.userData.actualizar(dt, t);

  composer.render();

  // Señal para "npm run check": la escena ya se dibujó varias veces
  if (++fotogramas === 15) window.__sceneReady = true;
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});
