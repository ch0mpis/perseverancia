// Polvo suspendido: miles de partículas animadas en GPU que derivan con el viento alrededor de la cámara
import * as THREE from 'three';

const CANTIDAD = 5000;
const CAJA = new THREE.Vector3(240, 45, 240);

export function crearPolvo() {
  const pos = new Float32Array(CANTIDAD * 3);
  const semillas = new Float32Array(CANTIDAD);
  for (let i = 0; i < CANTIDAD; i++) {
    pos[i * 3] = (Math.random() - 0.5) * CAJA.x;
    pos[i * 3 + 1] = 0.35 + Math.pow(Math.random(), 2) * (CAJA.y - 0.7); // más denso cerca del suelo, con margen de oscilación
    pos[i * 3 + 2] = (Math.random() - 0.5) * CAJA.z;
    semillas[i] = i;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSemilla', new THREE.BufferAttribute(semillas, 1));

  const escalaInicial =
    typeof window !== 'undefined'
      ? window.innerHeight * 0.5 * Math.min(window.devicePixelRatio || 1, 2)
      : 540;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uTiempo: { value: 0 },
      uCaja: { value: CAJA.clone() },
      uTam: { value: 0.35 },
      uEscala: { value: escalaInicial },
      uColor: { value: new THREE.Color('#ffcf9a') },
      uOpacidad: { value: 0.55 },
    },
    vertexShader: /* glsl */ `
      attribute float aSemilla;

      uniform float uTiempo;
      uniform float uTam;
      uniform float uEscala;
      uniform vec3 uCaja;

      varying float vAtenuacion;

      void main() {
        vec3 mitad = uCaja * 0.5;
        vec3 p = position;
        float velX = 3.2 + sin(aSemilla * 0.37) * 0.8;
        float rafagaX = sin(aSemilla * 0.37 + uTiempo * 0.6) * 0.8;
        p.x = mod(p.x + uTiempo * velX + rafagaX + mitad.x, uCaja.x) - mitad.x;
        p.y = clamp(p.y + sin(aSemilla * 1.3 + uTiempo * 0.9) * 0.35, 0.0, uCaja.y);
        p.z = mod(p.z + uTiempo * 1.1 + mitad.z, uCaja.z) - mitad.z;

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float dist = max(-mvPosition.z, 0.1);
        gl_PointSize = clamp(uTam * (uEscala / dist), 1.0, 48.0);

        // Atenuación suave cerca de la cámara y al fundirse con la bruma
        float niebla = dist * 0.0042;
        vAtenuacion = smoothstep(0.4, 2.0, dist) * exp(-niebla * niebla);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacidad;

      varying float vAtenuacion;

      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;

        // Gradiente radial suave equivalente al antiguo CanvasTexture
        float t = 1.0 - d * 2.0;
        float alfa = t * t * uOpacidad * vAtenuacion;

        gl_FragColor = vec4(uColor, alfa);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const puntos = new THREE.Points(geo, mat);
  puntos.frustumCulled = false;

  // Mantiene uEscala sincronizado con el tamaño real del buffer de dibujo
  const tamDibujo = new THREE.Vector2();
  puntos.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(tamDibujo);
    mat.uniforms.uEscala.value = tamDibujo.y * 0.5;
  };

  // Animación en GPU: solo actualiza el uniforme de tiempo, sin bucle JS ni subida de buffers
  puntos.userData.actualizar = (dt, t) => {
    mat.uniforms.uTiempo.value = t;
  };

  return puntos;
}
