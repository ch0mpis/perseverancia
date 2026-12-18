// Control de vistas de cámara: órbita exterior y cámaras reales a bordo del Perseverance.
import * as THREE from 'three';

const VISTA_EXTERIOR = Object.freeze({
  id: 'exterior',
  nombre: 'Exterior',
  tipo: 'exterior',
});

// Distancia local del punto al que mira cada cámara a bordo
const DISTANCIA_OBJETIVO = 10;

// Perfiles de las cámaras conocidas del modelo oficial (en orden útil de exploración).
// En el sistema local del rover: +Z es el frente, +Y es arriba y +X es el lado izquierdo.
const PERFILES_CAMARA = [
  {
    patron: /mastcam/i,
    id: 'mastcam',
    nombre: 'Mastcam-Z',
    usarTopeY: true,
    minY: 2.08,
    dir: [0, -0.10, 1],
    offset: [0, 0.06, 0.55],
    up: [0, 1, 0],
    fov: 38,
  },
  {
    patron: /navcam/i,
    id: 'navcam',
    nombre: 'NavCam',
    usarTopeY: true,
    minY: 1.98,
    dir: [0, -0.16, 1],
    offset: [0, 0.02, 0.55],
    up: [0, 1, 0],
    fov: 58,
  },
  {
    patron: /hazcam.*front|front.*hazcam/i,
    id: 'hazcam-front',
    nombre: 'Hazcam del.',
    dir: [0, -0.35, 1],
    offset: [0, 0, 0.22],
    up: [0, 1, 0],
    fov: 82,
  },
  {
    patron: /hazcam.*rear|rear.*hazcam/i,
    id: 'hazcam-rear',
    nombre: 'Hazcam tras.',
    dir: [0, -0.35, -1],
    offset: [0, 0, -0.22],
    up: [0, 1, 0],
    fov: 82,
  },
  {
    patron: /watson/i,
    id: 'watson',
    nombre: 'WATSON',
    dir: [0, -0.22, 1],
    offset: [0.22, 0.12, 0.45],
    up: [0, 1, 0],
    fov: 52,
  },
  {
    patron: /up[_-]?look/i,
    id: 'uplook',
    nombre: 'Cámara cenit',
    dir: [0, 1, 0.12],
    offset: [0, 0.15, 0],
    up: [0, 0, -1],
    fov: 75,
  },
  {
    patron: /down[_-]?look/i,
    id: 'downlook',
    nombre: 'Cámara suelo',
    dir: [0, -1, 0.12],
    offset: [0, -0.12, 0],
    up: [0, 0, 1],
    fov: 75,
  },
];

// Piezas genéricas ambiguas que solo se usan si no se encontró ninguna cámara principal
const ES_GENERICA = /^lens(_\d+)?$/i;

function crearIdSeguro(nombre, idsUsados) {
  const base = nombre
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'camara';
  let id = base;
  let n = 2;
  while (idsUsados.has(id)) {
    id = `${base}-${n++}`;
  }
  return id;
}

function calcularCajaLocal(rover, objeto) {
  const cajaLocal = new THREE.Box3();
  const invRover = new THREE.Matrix4().copy(rover.matrixWorld).invert();
  const matrizLocal = new THREE.Matrix4();
  const cajaMesh = new THREE.Box3();

  objeto.traverse((nodo) => {
    if (!nodo.isMesh || !nodo.geometry) return;
    if (!nodo.geometry.boundingBox) nodo.geometry.computeBoundingBox();
    if (!nodo.geometry.boundingBox) return;
    matrizLocal.multiplyMatrices(invRover, nodo.matrixWorld);
    cajaMesh.copy(nodo.geometry.boundingBox).applyMatrix4(matrizLocal);
    cajaLocal.union(cajaMesh);
  });

  return cajaLocal;
}

function construirVistaABordo(rover, objeto, perfil) {
  const caja = calcularCajaLocal(rover, objeto);
  const posLocal = new THREE.Vector3();
  if (caja.isEmpty()) {
    objeto.getWorldPosition(posLocal);
    rover.worldToLocal(posLocal);
  } else {
    caja.getCenter(posLocal);
    if (perfil.usarTopeY) {
      posLocal.y = caja.max.y;
    }
  }

  if (typeof perfil.minY === 'number') {
    posLocal.y = Math.max(posLocal.y, perfil.minY);
  }

  const dirLocal = new THREE.Vector3(...perfil.dir).normalize();
  const offsetLocal = new THREE.Vector3(...perfil.offset);
  posLocal.add(offsetLocal);

  const objetivoLocal = posLocal.clone().addScaledVector(dirLocal, DISTANCIA_OBJETIVO);
  const upLocal = new THREE.Vector3(...perfil.up).normalize();
  // Evita que el vector arriba sea colineal con la dirección de mirada
  if (Math.abs(dirLocal.dot(upLocal)) > 0.98) {
    upLocal.set(0, 0, 1);
  }

  return {
    id: perfil.id,
    nombre: perfil.nombre,
    tipo: 'abordo',
    fov: perfil.fov,
    posLocal,
    objetivoLocal,
    upLocal,
    objeto,
  };
}

export function crearControlCamaras({ camera, controls, contenedor = null }) {
  let roverVinculado = null;
  let vistas = [VISTA_EXTERIOR];
  let indiceActivo = 0;

  // Estado guardado de la vista exterior para restaurarlo al volver desde una cámara a bordo
  const offsetExterior = new THREE.Vector3();
  let fovExterior = camera.fov;
  let exteriorGuardado = false;

  // Vectores auxiliares reutilizados en cada fotograma
  const posMundo = new THREE.Vector3();
  const objetivoMundo = new THREE.Vector3();
  const upMundo = new THREE.Vector3();

  function esExterior() {
    return vistas[indiceActivo]?.tipo === 'exterior';
  }

  function activa() {
    return vistas[indiceActivo];
  }

  function lista() {
    return vistas.slice();
  }

  function actualizarBotones() {
    if (!contenedor) return;
    const idActivo = vistas[indiceActivo]?.id;
    for (const btn of contenedor.querySelectorAll('.btn-camara')) {
      const esActiva = btn.dataset.camaraId === idActivo;
      btn.classList.toggle('activa', esActiva);
      btn.setAttribute('aria-pressed', String(esActiva));
    }
  }

  function renderizarBotones() {
    if (!contenedor) return;
    contenedor.replaceChildren();
    const fragmento = document.createDocumentFragment();
    vistas.forEach((vista, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-camara';
      btn.dataset.camaraId = vista.id;
      btn.textContent = i < 9 ? `${i + 1} · ${vista.nombre}` : vista.nombre;
      const esActiva = i === indiceActivo;
      btn.classList.toggle('activa', esActiva);
      btn.setAttribute('aria-pressed', String(esActiva));
      btn.addEventListener('click', () => {
        seleccionar(vista.id);
        btn.blur();
      });
      fragmento.appendChild(btn);
    });
    contenedor.appendChild(fragmento);
  }

  function actualizar() {
    if (esExterior() || !roverVinculado) return;
    const vista = vistas[indiceActivo];
    roverVinculado.updateMatrixWorld();

    posMundo.copy(vista.posLocal).applyMatrix4(roverVinculado.matrixWorld);
    objetivoMundo.copy(vista.objetivoLocal).applyMatrix4(roverVinculado.matrixWorld);
    upMundo.copy(vista.upLocal).transformDirection(roverVinculado.matrixWorld);

    if (camera.fov !== vista.fov) {
      camera.fov = vista.fov;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(posMundo);
    camera.up.copy(upMundo);
    camera.lookAt(objetivoMundo);
  }

  function seleccionar(indiceOId) {
    let nuevoIndice = -1;
    if (typeof indiceOId === 'number') {
      if (Number.isInteger(indiceOId) && indiceOId >= 0 && indiceOId < vistas.length) {
        nuevoIndice = indiceOId;
      }
    } else if (typeof indiceOId === 'string') {
      nuevoIndice = vistas.findIndex((v) => v.id === indiceOId);
    }

    if (nuevoIndice === -1) return vistas[indiceActivo];
    if (nuevoIndice === indiceActivo) {
      actualizarBotones();
      return vistas[indiceActivo];
    }

    const estabaEnExterior = esExterior();
    const vaAExterior = vistas[nuevoIndice].tipo === 'exterior';

    if (estabaEnExterior && !vaAExterior) {
      offsetExterior.subVectors(camera.position, controls.target);
      fovExterior = camera.fov;
      exteriorGuardado = true;
      controls.enabled = false;
    }

    indiceActivo = nuevoIndice;

    if (vaAExterior) {
      camera.up.set(0, 1, 0);
      if (camera.fov !== fovExterior) {
        camera.fov = fovExterior;
        camera.updateProjectionMatrix();
      }
      if (exteriorGuardado) {
        camera.position.copy(controls.target).add(offsetExterior);
      }
      camera.lookAt(controls.target);
      controls.enabled = true;
    } else {
      actualizar();
    }

    actualizarBotones();
    return vistas[indiceActivo];
  }

  function siguiente() {
    if (vistas.length <= 1) return vistas[indiceActivo];
    return seleccionar((indiceActivo + 1) % vistas.length);
  }

  function vincularRover(rover) {
    if (!rover) {
      if (!esExterior()) seleccionar('exterior');
      roverVinculado = null;
      vistas = [VISTA_EXTERIOR];
      indiceActivo = 0;
      renderizarBotones();
      return lista();
    }

    const idPrevio = vistas[indiceActivo]?.id ?? 'exterior';
    roverVinculado = rover;
    rover.updateMatrixWorld(true);

    const piezas = Array.isArray(rover.userData?.camaras) ? rover.userData.camaras : [];
    const usadas = new Set();
    const idsUsados = new Set(['exterior']);
    const nuevasVistas = [VISTA_EXTERIOR];

    // 1. Cámaras conocidas en el orden definido
    for (const perfil of PERFILES_CAMARA) {
      const obj = piezas.find((p) => !usadas.has(p) && p?.name && perfil.patron.test(p.name));
      if (!obj) continue;
      usadas.add(obj);
      idsUsados.add(perfil.id);
      nuevasVistas.push(construirVistaABordo(rover, obj, perfil));
    }

    // 2. Otras cámaras no genéricas si existieran en el modelo
    const genericas = [];
    for (const obj of piezas) {
      if (usadas.has(obj) || !obj?.name) continue;
      if (ES_GENERICA.test(obj.name)) {
        genericas.push(obj);
        continue;
      }
      const id = crearIdSeguro(obj.name, idsUsados);
      idsUsados.add(id);
      nuevasVistas.push(construirVistaABordo(rover, obj, {
        id,
        nombre: obj.name.replace(/[_-]+/g, ' '),
        dir: [0, -0.12, 1],
        offset: [0, 0, 0.16],
        up: [0, 1, 0],
        fov: 55,
      }));
    }

    // 3. Pieza genérica como 'lens' solo si no apareció ninguna cámara principal
    if (nuevasVistas.length === 1 && genericas.length > 0) {
      const obj = genericas[0];
      const id = crearIdSeguro(obj.name, idsUsados);
      idsUsados.add(id);
      nuevasVistas.push(construirVistaABordo(rover, obj, {
        id,
        nombre: 'Cámara rover',
        dir: [0, -0.12, 1],
        offset: [0, 0, 0.16],
        up: [0, 1, 0],
        fov: 55,
      }));
    }

    const indicePrevio = nuevasVistas.findIndex((v) => v.id === idPrevio);
    if (indicePrevio === -1 && !esExterior()) {
      seleccionar('exterior');
    }
    vistas = nuevasVistas;
    if (indicePrevio !== -1) {
      indiceActivo = indicePrevio;
      if (!esExterior()) actualizar();
    } else {
      indiceActivo = 0;
    }

    renderizarBotones();
    return lista();
  }

  function manejarTeclado(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
      return;
    }

    if (e.code === 'KeyC') {
      siguiente();
      return;
    }
    if (e.code === 'Escape') {
      if (!esExterior()) seleccionar('exterior');
      return;
    }
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      if (n >= 1 && n <= 9 && n - 1 < vistas.length) {
        seleccionar(n - 1);
      }
    }
  }

  addEventListener('keydown', manejarTeclado);
  renderizarBotones();

  function destruir() {
    removeEventListener('keydown', manejarTeclado);
    if (!esExterior()) seleccionar('exterior');
    roverVinculado = null;
    if (contenedor) contenedor.replaceChildren();
  }

  return {
    vincularRover,
    seleccionar,
    siguiente,
    esExterior,
    activa,
    lista,
    actualizar,
    destruir,
  };
}
