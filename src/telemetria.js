// Telemetría real de Perseverance con el patrón de Open MCT:
// cada dato (canal) define su nombre, unidad, frase explicativa y dominio/rango,
// y se conecta a un proveedor con solicitar() (histórico) y suscribir() (en vivo).

const URL_NASA_DIRECTA = 'https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json';
const URL_NASA_PROXY = '/nasa-api/mmgis-maps/M20/Layers/json/M20_waypoints.json';

// Aterrizaje real de Perseverance en el cráter Jezero (Sol 0): 18 feb 2021, 20:55 UTC
const ATERRIZAJE_MS = Date.UTC(2021, 1, 18, 20, 55, 0);
const SOL_MS = 88775.244 * 1000; // duración de 1 día marciano (24 h 39 m 35.244 s)

// Constantes físicas para el tiempo de luz Tierra–Marte
const UA_KM = 149597870.7;
const VELOCIDAD_LUZ_KMS = 299792.458;
const MIN_POR_UA = UA_KM / (VELOCIDAD_LUZ_KMS * 60); // ~8.31675 min/UA
const DEG2RAD = Math.PI / 180;

// Elementos orbitales heliocéntricos J2000 (JPL / Standish, válidos 1800–2050)
const TIERRA = {
  a: 1.00000261, da: 0.00000562,
  e: 0.01671123, de: -0.00004392,
  i: -0.00001531, di: -0.01294668,
  L: 100.46457166, dL: 35999.37244981,
  wBar: 102.93768193, dwBar: 0.32327364,
  omega: 0.0, dOmega: 0.0,
};

const MARTE = {
  a: 1.52371034, da: 0.00001847,
  e: 0.09339410, de: 0.00007882,
  i: 1.84969142, di: -0.00813131,
  L: -4.55343205, dL: 19140.30268499,
  wBar: -23.94362959, dwBar: 0.44441088,
  omega: 49.55953891, dOmega: -0.29257343,
};

function posicionPlanetaUA(el, siglosJ2000) {
  const a = el.a + el.da * siglosJ2000;
  const e = el.e + el.de * siglosJ2000;
  const i = (el.i + el.di * siglosJ2000) * DEG2RAD;
  const L = el.L + el.dL * siglosJ2000;
  const wBar = el.wBar + el.dwBar * siglosJ2000;
  const omega = (el.omega + el.dOmega * siglosJ2000) * DEG2RAD;
  const w = (wBar - (el.omega + el.dOmega * siglosJ2000)) * DEG2RAD;

  // Anomalía media normalizada a [-π, π]
  let M = ((L - wBar) % 360 + 540) % 360 - 180;
  M *= DEG2RAD;

  // Ecuación de Kepler: M = E - e·sin(E) (5 iteraciones de Newton-Raphson)
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 5; k++) {
    E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  }

  // Coordenadas en el plano orbital
  const xOrb = a * (Math.cos(E) - e);
  const yOrb = a * Math.sqrt(1 - e * e) * Math.sin(E);

  // Rotación a coordenadas eclípticas heliocéntricas J2000
  const cosO = Math.cos(omega), sinO = Math.sin(omega);
  const cosW = Math.cos(w), sinW = Math.sin(w);
  const cosI = Math.cos(i), sinI = Math.sin(i);

  const x = (cosW * cosO - sinW * sinO * cosI) * xOrb + (-sinW * cosO - cosW * sinO * cosI) * yOrb;
  const y = (cosW * sinO + sinW * cosO * cosI) * xOrb + (-sinW * sinO + cosW * cosO * cosI) * yOrb;
  const z = (sinW * sinI) * xOrb + (cosW * sinI) * yOrb;
  return [x, y, z];
}

// Calcula el tiempo de luz (un solo sentido, en minutos) entre la Tierra y Marte en una fecha UTC
export function calcularTiempoLuzMin(fechaMs = Date.now()) {
  const jd = fechaMs / 86400000 + 2440587.5;
  const siglosJ2000 = (jd - 2451545.0) / 36525.0;
  const [tx, ty, tz] = posicionPlanetaUA(TIERRA, siglosJ2000);
  const [mx, my, mz] = posicionPlanetaUA(MARTE, siglosJ2000);
  const distUA = Math.hypot(mx - tx, my - ty, mz - tz);
  return distUA * MIN_POR_UA;
}

export function solActual(fechaMs = Date.now()) {
  return Math.max(0, Math.floor((fechaMs - ATERRIZAJE_MS) / SOL_MS));
}

// --- Central de Telemetría (inspirada en TelemetryAPI de Open MCT) -----------
export function crearCentralTelemetria() {
  const canales = [];
  const mapaCanales = new Map();
  const proveedores = [];

  function registrarCanal(canal) {
    canales.push(canal);
    mapaCanales.set(canal.id, canal);
  }

  function registrarProveedor(proveedor) {
    // Igual que Open MCT: el último proveedor registrado tiene prioridad (LIFO)
    proveedores.unshift(proveedor);
  }

  function buscarProveedor(canal, metodo) {
    return proveedores.find((p) => typeof p[metodo] === 'function' && p.soporta(canal));
  }

  async function solicitar(canalId) {
    const canal = mapaCanales.get(canalId);
    if (!canal) throw new Error(`Canal de telemetría desconocido: ${canalId}`);
    const proveedor = buscarProveedor(canal, 'solicitar');
    if (!proveedor) throw new Error(`Sin proveedor histórico para ${canalId}`);
    return proveedor.solicitar(canal);
  }

  function suscribir(canalId, callback) {
    const canal = mapaCanales.get(canalId);
    if (!canal) return () => {};
    const proveedor = buscarProveedor(canal, 'suscribir');
    if (!proveedor) return () => {};
    return proveedor.suscribir(canal, callback);
  }

  return {
    registrarCanal,
    registrarProveedor,
    solicitar,
    suscribir,
    canales: () => canales.slice(),
    canal: (id) => mapaCanales.get(id) ?? null,
  };
}

// --- Proveedor 1: Historial de manejos de la NASA (M20_waypoints.json) -------
function esNumeroValido(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > -9000;
}

function crearProveedorNasaWaypoints() {
  let promesaDatos = null;

  async function cargarWaypoints() {
    if (promesaDatos) return promesaDatos;
    promesaDatos = (async () => {
      // En desarrollo usamos el proxy local de Vite para evitar bloqueo CORS;
      // si no está disponible, intentamos la URL directa de la NASA.
      const urls = import.meta.env.DEV
        ? [URL_NASA_PROXY, URL_NASA_DIRECTA]
        : [URL_NASA_DIRECTA, URL_NASA_PROXY];

      let ultimoError = null;
      for (const url of urls) {
        try {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error(`HTTP ${resp.status} en ${url}`);
          const geojson = await resp.json();
          if (!Array.isArray(geojson?.features) || geojson.features.length === 0) {
            throw new Error('El GeoJSON de la NASA no contiene waypoints.');
          }
          // Extrae solo los campos numéricos necesarios (sin fotos) y ordena por sol/distancia
          const filas = geojson.features
            .map((f) => f?.properties)
            .filter((p) => p && esNumeroValido(p.sol))
            .sort((a, b) => a.sol - b.sol || (a.dist_total_m ?? 0) - (b.dist_total_m ?? 0));
          return filas;
        } catch (err) {
          ultimoError = err;
        }
      }
      throw ultimoError ?? new Error('No se pudo cargar M20_waypoints.json');
    })();
    return promesaDatos;
  }

  return {
    id: 'nasa-waypoints',
    nombre: 'NASA · M20 Waypoints',
    soporta: (canal) => canal.proveedorId === 'nasa-waypoints',
    async solicitar(canal) {
      const filas = await cargarWaypoints();
      const puntos = [];
      for (const p of filas) {
        let valor;
        if (canal.id === 'distancia') {
          valor = esNumeroValido(p.dist_total_m)
            ? p.dist_total_m / 1000
            : esNumeroValido(p.dist_km) ? p.dist_km : NaN;
        } else if (canal.id === 'altura') {
          valor = esNumeroValido(p.elev_geoid) ? p.elev_geoid : NaN;
        } else if (canal.id === 'inclinacion') {
          valor = esNumeroValido(p.tilt) ? p.tilt : NaN;
        }
        if (Number.isFinite(valor)) {
          puntos.push({ sol: p.sol, valor });
        }
      }
      return puntos;
    },
  };
}

// --- Proveedor 2: Tiempo de luz Tierra–Marte calculado en vivo ---------------
function crearProveedorTiempoLuz() {
  return {
    id: 'orbital-vivo',
    nombre: 'Órbita J2000 en vivo',
    soporta: (canal) => canal.proveedorId === 'orbital-vivo',
    async solicitar() {
      const ahora = Date.now();
      const pasos = 240;
      const puntos = [];
      for (let i = 0; i <= pasos; i++) {
        const f = i / pasos;
        const fechaMs = ATERRIZAJE_MS + f * (ahora - ATERRIZAJE_MS);
        puntos.push({
          sol: Math.round((fechaMs - ATERRIZAJE_MS) / SOL_MS),
          valor: calcularTiempoLuzMin(fechaMs),
        });
      }
      return puntos;
    },
    suscribir(_canal, callback) {
      const emitir = () => {
        const ahora = Date.now();
        callback({
          sol: solActual(ahora),
          valor: calcularTiempoLuzMin(ahora),
        });
      };
      emitir();
      const timer = setInterval(emitir, 1000);
      return () => clearInterval(timer);
    },
  };
}

// --- Fábrica lista para Perseverance (4 canales reales + 2 proveedores) ------
export function crearTelemetriaPercy() {
  const central = crearCentralTelemetria();

  central.registrarProveedor(crearProveedorNasaWaypoints());
  central.registrarProveedor(crearProveedorTiempoLuz());

  central.registrarCanal({
    id: 'distancia',
    nombre: 'Distancia recorrida',
    unidad: 'km',
    decimales: 2,
    proveedorId: 'nasa-waypoints',
    proveedorNombre: 'NASA · M20 Waypoints',
    dominio: { key: 'sol', nombre: 'Sol marciano' },
    rango: { key: 'valor', nombre: 'Distancia', unidad: 'km' },
    significado: 'Todo lo que Percy ha rodado por el cráter Jezero desde su aterrizaje.',
    color: '#f09a58',
  });

  central.registrarCanal({
    id: 'altura',
    nombre: 'Altura del terreno',
    unidad: 'm',
    decimales: 0,
    proveedorId: 'nasa-waypoints',
    proveedorNombre: 'NASA · M20 Waypoints',
    dominio: { key: 'sol', nombre: 'Sol marciano' },
    rango: { key: 'valor', nombre: 'Elevación', unidad: 'm' },
    significado: 'Elevación respecto al nivel medio de Marte; muestra la subida por el delta.',
    color: '#e6c07b',
  });

  central.registrarCanal({
    id: 'inclinacion',
    nombre: 'Inclinación',
    unidad: '°',
    decimales: 1,
    proveedorId: 'nasa-waypoints',
    proveedorNombre: 'NASA · M20 Waypoints',
    dominio: { key: 'sol', nombre: 'Sol marciano' },
    rango: { key: 'valor', nombre: 'Inclinación', unidad: '°' },
    significado: 'Pendiente del suelo donde se detuvo el rover en cada trayecto.',
    color: '#e57c68',
  });

  central.registrarCanal({
    id: 'tiempo-luz',
    nombre: 'Tiempo de luz Tierra–Marte',
    unidad: 'min',
    decimales: 2,
    enVivo: true,
    proveedorId: 'orbital-vivo',
    proveedorNombre: 'Órbita en vivo',
    dominio: { key: 'sol', nombre: 'Sol marciano' },
    rango: { key: 'valor', nombre: 'Retardo de señal', unidad: 'min' },
    significado: 'Lo que tarda hoy un mensaje de radio en viajar entre la Tierra y Percy.',
    color: '#7ec8e3',
  });

  return central;
}
