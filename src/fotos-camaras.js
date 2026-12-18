// Experiencia fotográfica de las 4 cámaras reales de Perseverance:
// - Puntos brillantes proyectados sobre las piezas reales del modelo 3D
//   (Mastcam_Z_cams, NavCams, hazcams_front, WATSON) con etiqueta al pasar el ratón.
// - Al hacer clic: sonido de obturador, flash y revelado progresivo de la foto real.
// - Clic en la foto para ampliar, flechas ←/→ para más fotos de esa cámara, Esc para volver.
// - Respaldo automático en cadena: URL NASA Mars 2020 → copia local → NASA Image Library API.
import * as THREE from 'three';
import { CAMARAS_FOTOS } from './fotos-datos.js';

const URL_API_RESPALDO_NASA = 'https://images-api.nasa.gov/search';

// Texto "hoy", "hace 1 día" o "hace N días" calculado respecto a la fecha actual
function formatearHaceDias(fechaUtc) {
  const fechaMs = Date.parse(fechaUtc);
  if (!Number.isFinite(fechaMs)) return 'reciente';
  const dias = Math.max(0, Math.floor((Date.now() - fechaMs) / 86400000));
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'hace 1 día';
  return `hace ${dias} días`;
}

// Sonido breve de obturador mecánico con Web Audio API (sin archivos de audio externos)
let audioCtx = null;
function sonarObturador() {
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

    const ahora = audioCtx.currentTime;
    // Dos pequeños clics filtrados (apertura y cierre del obturador)
    for (const [retardo, freq, dur] of [[0, 1400, 0.035], [0.055, 950, 0.045]]) {
      const muestras = Math.floor(audioCtx.sampleRate * dur);
      const buf = audioCtx.createBuffer(1, muestras, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < muestras; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (muestras * 0.28));
      }
      const fuente = audioCtx.createBufferSource();
      fuente.buffer = buf;

      const filtro = audioCtx.createBiquadFilter();
      filtro.type = 'bandpass';
      filtro.frequency.value = freq;
      filtro.Q.value = 1.6;

      const ganancia = audioCtx.createGain();
      ganancia.gain.setValueAtTime(0.18, ahora + retardo);
      ganancia.gain.exponentialRampToValueAtTime(0.001, ahora + retardo + dur);

      fuente.connect(filtro);
      filtro.connect(ganancia);
      ganancia.connect(audioCtx.destination);
      fuente.start(ahora + retardo);
    }
  } catch {
    // Si el navegador bloquea audio sin gesto previo, continuar en silencio
  }
}

// API secundaria de la NASA (Image & Video Library, sin clave API y con CORS)
// usada automáticamente si falla el enlace principal de Mars 2020.
const cacheRespaldoApi = new Map();
async function buscarEnNasaImageLibrary(consulta) {
  if (cacheRespaldoApi.has(consulta)) return cacheRespaldoApi.get(consulta);
  const url = `${URL_API_RESPALDO_NASA}?q=${encodeURIComponent(consulta)}&media_type=image&page_size=5`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} en NASA Image Library`);
  const json = await resp.json();
  const enlace = json?.collection?.items
    ?.map((it) => it?.links?.find((l) => l.render === 'image' || l.rel === 'preview')?.href)
    .find(Boolean);
  if (enlace) cacheRespaldoApi.set(consulta, enlace);
  return enlace ?? null;
}

// Calcula la posición local de una pieza respecto a rover sin deformación por pendiente
function calcularAnclaLocal(rover, objeto, ajuste = [0, 0, 0]) {
  const invRover = rover.matrixWorld.clone().invert();
  const cajaLocal = new THREE.Box3();
  const v = new THREE.Vector3();
  const matLocal = new THREE.Matrix4();

  objeto.traverse((hijo) => {
    if (!hijo.isMesh || !hijo.geometry) return;
    if (!hijo.geometry.boundingBox) hijo.geometry.computeBoundingBox();
    const bb = hijo.geometry.boundingBox;
    if (!bb || bb.isEmpty()) return;
    matLocal.multiplyMatrices(invRover, hijo.matrixWorld);
    for (const x of [bb.min.x, bb.max.x]) {
      for (const y of [bb.min.y, bb.max.y]) {
        for (const z of [bb.min.z, bb.max.z]) {
          v.set(x, y, z).applyMatrix4(matLocal);
          cajaLocal.expandByPoint(v);
        }
      }
    }
  });

  const pos = new THREE.Vector3();
  if (cajaLocal.isEmpty()) {
    objeto.getWorldPosition(pos);
    rover.worldToLocal(pos);
  } else {
    cajaLocal.getCenter(pos);
  }
  pos.x += ajuste[0];
  pos.y += ajuste[1];
  pos.z += ajuste[2];
  return pos;
}

export function crearFotosCamaras({ camera, capaPuntos, visor, flashEl }) {
  let roverVinculado = null;
  let camaraActiva = null;
  let indiceFoto = 0;
  let abierta = false;
  let ampliada = false;
  let animFlash = null;

  const puntos = []; // { config, posLocal, boton }
  const posMundo = new THREE.Vector3();
  const posNDC = new THREE.Vector3();

  // --- Construcción del visor de fotos --------------------------------------
  let imgEl = null;
  let metaCamaraEl = null;
  let metaDetalleEl = null;
  let descEl = null;
  let contadorEl = null;
  let btnPrev = null;
  let btnNext = null;
  let marcoEl = null;

  function construirVisor() {
    if (!visor) return;
    visor.replaceChildren();
    visor.setAttribute('aria-hidden', 'true');

    const tarjeta = document.createElement('div');
    tarjeta.className = 'visor-tarjeta';

    const topBar = document.createElement('div');
    topBar.className = 'visor-cabecera';

    const infoIzq = document.createElement('div');
    infoIzq.className = 'visor-info';

    metaCamaraEl = document.createElement('div');
    metaCamaraEl.className = 'visor-camara';

    metaDetalleEl = document.createElement('div');
    metaDetalleEl.className = 'visor-meta';

    infoIzq.append(metaCamaraEl, metaDetalleEl);

    const controlesDer = document.createElement('div');
    controlesDer.className = 'visor-acciones';

    contadorEl = document.createElement('span');
    contadorEl.className = 'visor-contador';

    const btnCerrar = document.createElement('button');
    btnCerrar.type = 'button';
    btnCerrar.className = 'visor-btn visor-cerrar';
    btnCerrar.textContent = '×';
    btnCerrar.title = 'Volver al juego (Esc)';
    btnCerrar.addEventListener('click', cerrar);

    controlesDer.append(contadorEl, btnCerrar);
    topBar.append(infoIzq, controlesDer);

    marcoEl = document.createElement('div');
    marcoEl.className = 'visor-marco';

    btnPrev = document.createElement('button');
    btnPrev.type = 'button';
    btnPrev.className = 'visor-nav visor-prev';
    btnPrev.textContent = '‹';
    btnPrev.title = 'Foto anterior (←)';
    btnPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      cambiarFoto(-1);
    });

    btnNext = document.createElement('button');
    btnNext.type = 'button';
    btnNext.className = 'visor-nav visor-next';
    btnNext.textContent = '›';
    btnNext.title = 'Siguiente foto (→)';
    btnNext.addEventListener('click', (e) => {
      e.stopPropagation();
      cambiarFoto(1);
    });

    imgEl = document.createElement('img');
    imgEl.className = 'visor-imagen';
    imgEl.alt = 'Foto real de Marte tomada por Perseverance';
    imgEl.addEventListener('click', (e) => {
      e.stopPropagation();
      alternarAmpliacion();
    });

    marcoEl.append(btnPrev, imgEl, btnNext);

    const pie = document.createElement('div');
    pie.className = 'visor-pie';

    descEl = document.createElement('p');
    descEl.className = 'visor-desc';

    const pista = document.createElement('span');
    pista.className = 'visor-pista';
    pista.textContent = 'Clic en foto · ampliar   ·   ← → · más fotos   ·   Esc · volver';

    pie.append(descEl, pista);
    tarjeta.append(topBar, marcoEl, pie);
    visor.appendChild(tarjeta);

    // Clic fuera de la tarjeta cierra el visor
    visor.addEventListener('click', (e) => {
      if (e.target === visor) cerrar();
    });
  }

  function dispararFlash() {
    if (!flashEl) return;
    clearTimeout(animFlash);
    flashEl.classList.remove('activo');
    void flashEl.offsetWidth; // reinicia animación CSS
    flashEl.classList.add('activo');
    animFlash = setTimeout(() => flashEl.classList.remove('activo'), 420);
  }

  function iniciarRevelado() {
    if (!imgEl) return;
    imgEl.classList.remove('revelando');
    void imgEl.offsetWidth;
    imgEl.classList.add('revelando');
  }

  function cargarImagenConRespaldo(cam, foto, usarGrande = false) {
    if (!imgEl) return;
    const principal = usarGrande ? (foto.urlGrande || foto.urlNasa) : foto.urlNasa;
    const candidatos = [principal, foto.urlLocal].filter(Boolean);
    let intento = 0;

    imgEl.dataset.fotoCargada = 'false';

    imgEl.onload = () => {
      imgEl.dataset.fotoCargada = 'true';
      iniciarRevelado();
      console.log(
        `Foto de cámara abierta: ${cam.nombre} · Sol ${foto.sol} · ${formatearHaceDias(foto.fechaUtc)}`
      );
    };

    imgEl.onerror = async () => {
      intento++;
      if (intento < candidatos.length) {
        imgEl.src = candidatos[intento];
        return;
      }
      // Tercer nivel de respaldo: API oficial NASA Image & Video Library
      if (intento === candidatos.length) {
        try {
          const urlRespaldo = await buscarEnNasaImageLibrary(cam.consultaRespaldo);
          if (urlRespaldo) {
            imgEl.src = urlRespaldo;
            return;
          }
        } catch {
          // Sin red disponible
        }
      }
      imgEl.dataset.fotoCargada = 'error';
    };

    imgEl.src = candidatos[0];
  }

  function mostrarFotoActual() {
    if (!camaraActiva) return;
    const fotos = camaraActiva.fotos;
    const foto = fotos[indiceFoto];
    if (!foto) return;

    metaCamaraEl.textContent = `${camaraActiva.nombre.toUpperCase()} · ${camaraActiva.subtitulo}`;
    metaDetalleEl.textContent = `Sol ${foto.sol} · ${formatearHaceDias(foto.fechaUtc)} · NASA Mars 2020 (${foto.instrumento})`;
    descEl.textContent = foto.descripcion;
    contadorEl.textContent = `${indiceFoto + 1} / ${fotos.length}`;
    visor.dataset.camaraActiva = camaraActiva.pieza;
    visor.dataset.solActivo = String(foto.sol);

    cargarImagenConRespaldo(camaraActiva, foto, ampliada);
  }

  function abrirCamara(piezaOIndice, conEfecto = true) {
    const cam = typeof piezaOIndice === 'number'
      ? CAMARAS_FOTOS[piezaOIndice]
      : CAMARAS_FOTOS.find((c) => c.pieza === piezaOIndice);
    if (!cam) return false;

    camaraActiva = cam;
    indiceFoto = 0;
    ampliada = false;
    abierta = true;

    if (conEfecto) {
      sonarObturador();
      dispararFlash();
    }

    visor.classList.remove('ampliada');
    visor.classList.add('abierto');
    visor.setAttribute('aria-hidden', 'false');
    mostrarFotoActual();
    return true;
  }

  function cambiarFoto(delta) {
    if (!abierta || !camaraActiva) return;
    const total = camaraActiva.fotos.length;
    indiceFoto = (indiceFoto + delta + total) % total;
    sonarObturador();
    mostrarFotoActual();
  }

  function alternarAmpliacion() {
    if (!abierta) return;
    ampliada = !ampliada;
    visor.classList.toggle('ampliada', ampliada);
    // Si hay versión grande de NASA, cargarla al ampliar
    const foto = camaraActiva?.fotos[indiceFoto];
    if (ampliada && foto?.urlGrande && imgEl.src === foto.urlNasa && foto.urlGrande !== foto.urlNasa) {
      imgEl.src = foto.urlGrande;
    }
  }

  function cerrar() {
    if (!abierta) return;
    abierta = false;
    ampliada = false;
    visor.classList.remove('abierto', 'ampliada');
    visor.setAttribute('aria-hidden', 'true');
  }

  // --- Puntos brillantes 3D → 2D sobre las 4 piezas del modelo --------------
  function vincularRover(rover) {
    roverVinculado = rover;
    if (!capaPuntos || !rover) return;
    capaPuntos.replaceChildren();
    puntos.length = 0;

    rover.updateMatrixWorld(true);
    const piezasModelo = Array.isArray(rover.userData?.camaras) ? rover.userData.camaras : [];

    for (const cfg of CAMARAS_FOTOS) {
      const obj = piezasModelo.find((p) => p?.name === cfg.pieza)
        ?? rover.getObjectByName(cfg.pieza);
      if (!obj) continue;

      const posLocal = calcularAnclaLocal(rover, obj, cfg.ajusteLocal);

      const boton = document.createElement('button');
      boton.type = 'button';
      boton.className = 'punto-camara';
      boton.dataset.fotoCamara = cfg.pieza;
      boton.setAttribute('aria-label', `Tomar foto real con ${cfg.nombre}`);
      boton.innerHTML =
        '<span class="punto-nucleo"></span>' +
        `<span class="punto-etiqueta">${cfg.nombre}</span>`;

      boton.addEventListener('click', (e) => {
        e.stopPropagation();
        abrirCamara(cfg.pieza, true);
        boton.blur();
      });

      capaPuntos.appendChild(boton);
      puntos.push({ config: cfg, posLocal, boton });
    }
  }

  function actualizar(ocultar = false) {
    if (!roverVinculado || !puntos.length) return;
    const ancho = window.innerWidth;
    const alto = window.innerHeight;
    const debeOcultar = ocultar || abierta;

    for (const p of puntos) {
      if (debeOcultar) {
        p.boton.style.display = 'none';
        continue;
      }
      posMundo.copy(p.posLocal).applyMatrix4(roverVinculado.matrixWorld);
      posNDC.copy(posMundo).project(camera);

      // Ocultar si está detrás de la cámara o fuera de pantalla
      if (posNDC.z < -1 || posNDC.z > 1) {
        p.boton.style.display = 'none';
        continue;
      }
      const x = (posNDC.x * 0.5 + 0.5) * ancho;
      const y = (-posNDC.y * 0.5 + 0.5) * alto;
      if (x < -20 || x > ancho + 20 || y < -20 || y > alto + 20) {
        p.boton.style.display = 'none';
        continue;
      }

      p.boton.style.display = '';
      p.boton.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  }

  // Captura de teclado prioritaria cuando el visor está abierto (antes que camaras.js)
  function manejarTeclado(e) {
    if (!abierta) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      cerrar();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      e.stopImmediatePropagation();
      cambiarFoto(1);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      e.stopImmediatePropagation();
      cambiarFoto(-1);
    }
  }

  construirVisor();
  // Fase de captura para que Escape cierre la foto antes de cambiar de cámara en camaras.js
  addEventListener('keydown', manejarTeclado, true);

  // Permite abrir una cámara automáticamente vía ?abrirFoto=... (útil para check en modo respaldo)
  const autoFoto = new URLSearchParams(window.location.search).get('abrirFoto');
  if (autoFoto) {
    setTimeout(() => abrirCamara(autoFoto, false), 400);
  }

  return {
    vincularRover,
    actualizar,
    abrirCamara,
    cerrar,
    estaAbierta: () => abierta,
    camaras: () => CAMARAS_FOTOS.map((c) => c.pieza),
    destruir() {
      removeEventListener('keydown', manejarTeclado, true);
      clearTimeout(animFlash);
      if (capaPuntos) capaPuntos.replaceChildren();
      if (visor) visor.replaceChildren();
    },
  };
}
