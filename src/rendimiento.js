// Monitor de rendimiento, detección de GPU y calidad adaptativa automática.
// Mide tiempos reales entre fotogramas y ajusta resolución, bloom y sombras
// si el rendimiento sostenido cae por debajo de ~35 FPS.

const CAPACIDAD_MUESTRAS = 120;
const VENTANA_DEGRADACION = 60;
const UMBRAL_FRAME_MS = 28; // > 28 ms ≈ < 35.7 FPS sostenidos
const ENFRIAMIENTO_MS = 3000;
const SALTO_MAX_MS = 1000;

const REGEX_SOFTWARE = /swiftshader|llvmpipe|softpipe|microsoft basic render/i;

const ORDEN_NIVELES = ['alto', 'medio', 'bajo'];
const NIVELES = {
  alto: { bloom: true, shadowMapSize: 2048 },
  medio: { bloom: true, shadowMapSize: 2048 },
  bajo: { bloom: false, shadowMapSize: 1024 },
};

function detectarGpu(renderer) {
  let gpu = 'desconocida';
  let vendor = '';

  try {
    const gl = renderer?.getContext?.();
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        const nombreRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        const nombreVendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
        if (nombreRenderer) gpu = String(nombreRenderer);
        if (nombreVendor) vendor = String(nombreVendor);
      }
      if (gpu === 'desconocida') {
        const respaldo = gl.getParameter(gl.RENDERER);
        if (respaldo) gpu = String(respaldo);
      }
      if (gpu === 'desconocida' && vendor) {
        gpu = vendor;
      }
    }
  } catch {
    // Algunos contextos restringen la consulta de información de la GPU
  }

  const esSoftware = REGEX_SOFTWARE.test(`${vendor} ${gpu}`);
  return { gpu, esSoftware };
}

function calcularPixelRatio(nivel) {
  const dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
  if (nivel === 'alto') return Math.min(dpr, 2);
  if (nivel === 'medio') return Math.min(dpr, 1.25);
  return 1;
}

function redondear(valor, decimales = 2) {
  const factor = 10 ** decimales;
  return Math.round(valor * factor) / factor;
}

function calcularPercentil(ordenados, fraccion) {
  if (ordenados.length === 0) return 0;
  const pos = Math.min(ordenados.length - 1, Math.max(0, Math.ceil(ordenados.length * fraccion) - 1));
  return ordenados[pos];
}

export function crearMonitorRendimiento({ renderer, composer, bloom, sol }) {
  const inicioMs = performance.now();
  const { gpu, esSoftware } = detectarGpu(renderer);

  // Búfer circular de los últimos 120 tiempos reales entre fotogramas (ms)
  const muestrasMs = new Float64Array(CAPACIDAD_MUESTRAS);
  let indice = 0;
  let totalMuestras = 0;
  let ultimoMs = null;

  let nivelActual = esSoftware ? 'bajo' : 'alto';
  let pixelRatioActual = calcularPixelRatio(nivelActual);
  let ultimoCambioMs = null;
  let tiempoCargaMs = null;

  function aplicarTamano(ancho, alto) {
    pixelRatioActual = calcularPixelRatio(nivelActual);
    renderer.setPixelRatio(pixelRatioActual);
    renderer.setSize(ancho, alto);
    if (composer) {
      composer.setPixelRatio(pixelRatioActual);
      composer.setSize(ancho, alto);
    }
  }

  function aplicarNivelInterno(nivel) {
    const cfg = NIVELES[nivel];
    if (!cfg) return false;

    nivelActual = nivel;
    const ancho = typeof innerWidth === 'number' && innerWidth > 0 ? innerWidth : 1;
    const alto = typeof innerHeight === 'number' && innerHeight > 0 ? innerHeight : 1;
    aplicarTamano(ancho, alto);

    if (bloom) {
      bloom.enabled = cfg.bloom;
    }

    if (sol?.shadow) {
      const tam = cfg.shadowMapSize;
      if (sol.shadow.mapSize.x !== tam || sol.shadow.mapSize.y !== tam) {
        sol.shadow.mapSize.set(tam, tam);
        if (sol.shadow.map) {
          sol.shadow.map.dispose();
          sol.shadow.map = null;
        }
        if (sol.shadow.mapPass) {
          sol.shadow.mapPass.dispose();
          sol.shadow.mapPass = null;
        }
        if (renderer?.shadowMap) {
          renderer.shadowMap.needsUpdate = true;
        }
      }
    }

    return true;
  }

  function aplicarNivel(nivel) {
    if (!aplicarNivelInterno(nivel)) return nivelActual;
    if (ultimoMs !== null) {
      ultimoCambioMs = ultimoMs;
    }
    return nivelActual;
  }

  function promedioUltimos(cantidad) {
    let suma = 0;
    for (let i = 0; i < cantidad; i++) {
      const pos = (indice - 1 - i + CAPACIDAD_MUESTRAS) % CAPACIDAD_MUESTRAS;
      suma += muestrasMs[pos];
    }
    return suma / cantidad;
  }

  function evaluarDegradacion(ahora) {
    // Esperar a que la escena esté lista y hayan pasado al menos 60 frames de calentamiento
    if (tiempoCargaMs === null) return;
    if (totalMuestras < VENTANA_DEGRADACION) return;
    if (ultimoCambioMs !== null && ahora - ultimoCambioMs < ENFRIAMIENTO_MS) return;

    const idxActual = ORDEN_NIVELES.indexOf(nivelActual);
    if (idxActual < 0 || idxActual >= ORDEN_NIVELES.length - 1) return;

    const media60 = promedioUltimos(VENTANA_DEGRADACION);
    if (media60 > UMBRAL_FRAME_MS) {
      const nivelAnterior = nivelActual;
      const siguiente = ORDEN_NIVELES[idxActual + 1];
      aplicarNivelInterno(siguiente);
      ultimoCambioMs = ahora;
      console.info(
        `[rendimiento] Calidad adaptativa: ${nivelAnterior} -> ${siguiente} (media ${VENTANA_DEGRADACION} frames: ${media60.toFixed(1)} ms)`
      );
    }
  }

  function registrarFotograma(ahora = performance.now()) {
    if (ultimoMs !== null) {
      const dtMs = ahora - ultimoMs;
      if (dtMs > 0 && dtMs <= SALTO_MAX_MS) {
        muestrasMs[indice] = dtMs;
        indice = (indice + 1) % CAPACIDAD_MUESTRAS;
        if (totalMuestras < CAPACIDAD_MUESTRAS) totalMuestras++;
        evaluarDegradacion(ahora);
      }
    }
    ultimoMs = ahora;
  }

  function marcarListo() {
    if (tiempoCargaMs === null) {
      tiempoCargaMs = Math.round(performance.now() - inicioMs);
      // Limpiar muestras previas para que los picos de carga/compilación no sesguen el calentamiento
      muestrasMs.fill(0);
      indice = 0;
      totalMuestras = 0;
      ultimoMs = null;
    }
  }

  function pausar() {
    ultimoMs = null;
  }

  function redimensionar(ancho = innerWidth, alto = innerHeight) {
    aplicarTamano(ancho, alto);
  }

  function resumen() {
    const valores = new Array(totalMuestras);
    let suma = 0;
    for (let i = 0; i < totalMuestras; i++) {
      const v = muestrasMs[i];
      valores[i] = v;
      suma += v;
    }
    valores.sort((a, b) => a - b);

    const frameMsMedio = totalMuestras > 0 ? suma / totalMuestras : 0;
    const frameMsP50 = calcularPercentil(valores, 0.5);
    const frameMsP95 = calcularPercentil(valores, 0.95);
    const fps = frameMsMedio > 0 ? 1000 / frameMsMedio : 0;

    const infoRender = renderer?.info?.render;
    const infoMemory = renderer?.info?.memory;

    return {
      gpu,
      esSoftware,
      nivelCalidad: nivelActual,
      pixelRatio: pixelRatioActual,
      bloomActivo: Boolean(bloom?.enabled),
      shadowMapSize: sol?.shadow?.mapSize?.x ?? NIVELES[nivelActual].shadowMapSize,
      fps: redondear(fps, 1),
      frameMsMedio: redondear(frameMsMedio, 2),
      frameMsP50: redondear(frameMsP50, 2),
      frameMsP95: redondear(frameMsP95, 2),
      muestras: totalMuestras,
      drawCalls: infoRender?.calls ?? 0,
      triangulos: infoRender?.triangles ?? 0,
      geometrias: infoMemory?.geometries ?? 0,
      texturas: infoMemory?.textures ?? 0,
      tiempoCargaMs,
    };
  }

  // Aplicar nivel inicial (bajo en renderizado por software, alto con GPU real)
  aplicarNivelInterno(nivelActual);

  return {
    registrarFotograma,
    marcarListo,
    pausar,
    aplicarNivel,
    redimensionar,
    resumen,
  };
}
