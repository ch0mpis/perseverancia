// Cielo marciano: degradado caramelo, halo del sol (cálido y con núcleo azulado,
// como en los atardeceres reales de Marte) y disco solar brillante para el bloom.
import * as THREE from 'three';
import { COLORES, DIR_SOL, RADIO_CIELO } from './config.js';

export function crearCielo() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uDirSol: { value: DIR_SOL.clone() },
      uHorizonte: { value: COLORES.horizonte },
      uMedio: { value: COLORES.medio },
      uCenit: { value: COLORES.cenit },
      uTiempo: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // siempre al fondo
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uDirSol, uHorizonte, uMedio, uCenit;
      uniform float uTiempo;
      varying vec3 vDir;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);

        // Degradado vertical: caramelo en el horizonte, marrón polvoriento arriba
        vec3 col = mix(uHorizonte, uMedio, smoothstep(0.0, 0.25, h));
        col = mix(col, uCenit, smoothstep(0.2, 0.9, h));
        // Bajo el horizonte, polvo denso
        col = mix(col, uHorizonte * 0.85, smoothstep(0.0, -0.15, h));

        // Halo del sol
        float cosAng = dot(d, normalize(uDirSol));
        float halo = pow(max(cosAng, 0.0), 6.0) * 0.55;
        float haloAncho = pow(max(cosAng, 0.0), 2.0) * 0.18;
        col += vec3(1.0, 0.72, 0.42) * (halo + haloAncho);
        // Núcleo azulado alrededor del sol (dispersión del polvo fino)
        float azul = pow(max(cosAng, 0.0), 90.0);
        col = mix(col, vec3(0.78, 0.85, 0.95), azul * 0.55);
        // Disco solar (supera 1.0 para que el bloom lo haga brillar)
        float disco = smoothstep(0.99965, 0.99985, cosAng);
        col += vec3(4.0, 3.6, 3.0) * disco;

        // Banda de polvo brillante cerca del horizonte
        col += uHorizonte * 0.12 * exp(-abs(h) * 18.0);

        // Leve granulado para evitar bandas de color
        col += (hash(gl_FragCoord.xy + uTiempo) - 0.5) / 255.0;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const cielo = new THREE.Mesh(new THREE.SphereGeometry(RADIO_CIELO, 64, 32), material);
  cielo.frustumCulled = false;
  cielo.renderOrder = -1;
  return cielo;
}
