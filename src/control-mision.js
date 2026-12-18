// Control de misión dentro del juego: muestra los 4 datos reales de Percy
// con su valor actual, una gráfica de toda la misión (dibujada una sola vez en Canvas 2D)
// y una frase simple. Se oculta o muestra con la tecla T sin afectar los FPS del 3D.
import { crearTelemetriaPercy } from './telemetria.js';

function formatearValor(canal, valor) {
  if (!Number.isFinite(valor)) return '—';
  if (canal.id === 'tiempo-luz') {
    const totalSeg = Math.round(valor * 60);
    const min = Math.floor(totalSeg / 60);
    const seg = String(totalSeg % 60).padStart(2, '0');
    return `${valor.toFixed(2)} ${canal.unidad} (${min}m ${seg}s)`;
  }
  const num = valor.toFixed(canal.decimales);
  return `${num} ${canal.unidad}`;
}

// Dibuja la curva de toda la misión una sola vez por canal (coste 0 en el bucle 3D)
function dibujarGraficaMision(canvas, puntos, color) {
  const anchoCss = canvas.clientWidth || 256;
  const altoCss = canvas.clientHeight || 48;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(anchoCss * dpr);
  canvas.height = Math.round(altoCss * dpr);

  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  g.clearRect(0, 0, anchoCss, altoCss);

  if (!puntos || puntos.length < 2) return;

  let minSol = Infinity, maxSol = -Infinity;
  let minVal = Infinity, maxVal = -Infinity;
  for (const p of puntos) {
    if (p.sol < minSol) minSol = p.sol;
    if (p.sol > maxSol) maxSol = p.sol;
    if (p.valor < minVal) minVal = p.valor;
    if (p.valor > maxVal) maxVal = p.valor;
  }

  const rangoSol = Math.max(1, maxSol - minSol);
  const rangoVal = Math.max(1e-6, maxVal - minVal);
  const padX = 4;
  const padY = 5;
  const w = anchoCss - padX * 2;
  const h = altoCss - padY * 2;

  const aX = (sol) => padX + ((sol - minSol) / rangoSol) * w;
  const aY = (val) => padY + h - ((val - minVal) / rangoVal) * h;

  // Línea base muy sutil
  g.strokeStyle = 'rgba(255, 228, 196, 0.12)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(padX, altoCss - padY);
  g.lineTo(anchoCss - padX, altoCss - padY);
  g.stroke();

  // Relleno degradado bajo la curva
  const grad = g.createLinearGradient(0, padY, 0, altoCss - padY);
  grad.addColorStop(0, `${color}44`);
  grad.addColorStop(1, `${color}00`);

  g.beginPath();
  g.moveTo(aX(puntos[0].sol), altoCss - padY);
  for (const p of puntos) {
    g.lineTo(aX(p.sol), aY(p.valor));
  }
  g.lineTo(aX(puntos[puntos.length - 1].sol), altoCss - padY);
  g.closePath();
  g.fillStyle = grad;
  g.fill();

  // Curva principal de toda la misión
  g.beginPath();
  puntos.forEach((p, i) => {
    const x = aX(p.sol);
    const y = aY(p.valor);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.strokeStyle = color;
  g.lineWidth = 1.5;
  g.lineJoin = 'round';
  g.stroke();

  // Punto luminoso en la última lectura (actual)
  const ultimo = puntos[puntos.length - 1];
  const ux = aX(ultimo.sol);
  const uy = aY(ultimo.valor);
  g.beginPath();
  g.arc(ux, uy, 2.6, 0, Math.PI * 2);
  g.fillStyle = '#fff4e6';
  g.fill();
}

export function crearControlMision({ contenedor }) {
  const telemetria = crearTelemetriaPercy();
  const canales = telemetria.canales();
  const desuscripciones = [];
  const estadoCanales = new Map();
  let visible = true;

  const elementos = new Map();

  function construirDOM() {
    if (!contenedor) return;
    contenedor.replaceChildren();

    const cabecera = document.createElement('div');
    cabecera.className = 'mision-cabecera';
    cabecera.innerHTML =
      '<span class="mision-titulo">CONTROL DE MISIÓN · PERCY</span>' +
      '<button type="button" class="mision-cerrar" title="Ocultar o mostrar con la tecla T">T</button>';
    cabecera.querySelector('.mision-cerrar').addEventListener('click', (e) => {
      alternar();
      e.currentTarget.blur();
    });
    contenedor.appendChild(cabecera);

    const lista = document.createElement('div');
    lista.className = 'mision-lista';

    for (const canal of canales) {
      const tarjeta = document.createElement('article');
      tarjeta.className = 'mision-tarjeta';
      tarjeta.dataset.telemetriaId = canal.id;
      tarjeta.dataset.cargado = 'false';

      const filaTop = document.createElement('div');
      filaTop.className = 'mision-fila';

      const nombre = document.createElement('span');
      nombre.className = 'mision-nombre';
      nombre.textContent = canal.nombre;

      const prov = document.createElement('span');
      prov.className = 'mision-proveedor';
      prov.textContent = canal.enVivo ? `● ${canal.proveedorNombre}` : canal.proveedorNombre;
      if (canal.enVivo) prov.classList.add('en-vivo');

      filaTop.append(nombre, prov);

      const valorEl = document.createElement('div');
      valorEl.className = 'mision-valor';
      valorEl.textContent = 'Cargando…';

      const canvas = document.createElement('canvas');
      canvas.className = 'mision-grafica';
      canvas.setAttribute('aria-label', `Gráfica de ${canal.nombre} en toda la misión`);

      const rangoEl = document.createElement('div');
      rangoEl.className = 'mision-rango';

      const desc = document.createElement('p');
      desc.className = 'mision-desc';
      desc.textContent = canal.significado;

      tarjeta.append(filaTop, valorEl, canvas, rangoEl, desc);
      lista.appendChild(tarjeta);

      elementos.set(canal.id, { tarjeta, valorEl, canvas, rangoEl });
      estadoCanales.set(canal.id, {
        id: canal.id,
        nombre: canal.nombre,
        unidad: canal.unidad,
        proveedor: canal.proveedorNombre,
        cargado: false,
        valor: null,
        puntos: 0,
        error: null,
      });
    }

    contenedor.appendChild(lista);
  }

  function actualizarTarjeta(canal, puntos) {
    const ui = elementos.get(canal.id);
    const est = estadoCanales.get(canal.id);
    if (!ui || !est || !puntos.length) return;

    const primero = puntos[0];
    const ultimo = puntos[puntos.length - 1];

    est.cargado = true;
    est.valor = ultimo.valor;
    est.puntos = puntos.length;
    est.solUltimo = ultimo.sol;

    ui.tarjeta.dataset.cargado = 'true';
    ui.tarjeta.dataset.valor = String(ultimo.valor);
    ui.valorEl.textContent = formatearValor(canal, ultimo.valor);
    ui.rangoEl.textContent = `Sol ${primero.sol} → Sol ${ultimo.sol} (${puntos.length} puntos)`;

    dibujarGraficaMision(ui.canvas, puntos, canal.color);
  }

  function actualizarValorVivo(canal, punto) {
    const ui = elementos.get(canal.id);
    const est = estadoCanales.get(canal.id);
    if (!ui || !est || !Number.isFinite(punto?.valor)) return;

    est.cargado = true;
    est.valor = punto.valor;
    est.solUltimo = punto.sol;

    ui.tarjeta.dataset.cargado = 'true';
    ui.tarjeta.dataset.valor = String(punto.valor);
    const texto = formatearValor(canal, punto.valor);
    if (ui.valorEl.textContent !== texto) {
      ui.valorEl.textContent = texto;
    }
  }

  async function cargarTodos() {
    await Promise.all(
      canales.map(async (canal) => {
        try {
          const puntos = await telemetria.solicitar(canal.id);
          actualizarTarjeta(canal, puntos);
          const desuscribir = telemetria.suscribir(canal.id, (punto) => {
            actualizarValorVivo(canal, punto);
          });
          desuscripciones.push(desuscribir);
        } catch (err) {
          console.error(`Error cargando telemetría "${canal.id}":`, err);
          const ui = elementos.get(canal.id);
          const est = estadoCanales.get(canal.id);
          if (est) est.error = err.message;
          if (ui) ui.valorEl.textContent = 'Sin señal';
        }
      })
    );
    const resumen = estado();
    if (resumen.todosCargados) {
      const detalle = resumen.canales
        .map((c) => `${c.id}=${c.valor.toFixed(2)}${c.unidad}`)
        .join(' | ');
      console.log(`Control de misión cargado (4/4): ${detalle}`);
    }
  }

  function alternar(forzar) {
    visible = typeof forzar === 'boolean' ? forzar : !visible;
    if (contenedor) {
      contenedor.classList.toggle('oculto', !visible);
      contenedor.setAttribute('aria-hidden', String(!visible));
    }
    return visible;
  }

  function manejarTeclado(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
      return;
    }
    if (e.code === 'KeyT') {
      alternar();
    }
  }

  construirDOM();
  addEventListener('keydown', manejarTeclado);
  const carga = cargarTodos();

  function estado() {
    const lista = Array.from(estadoCanales.values());
    return {
      visible,
      todosCargados: lista.length === 4 && lista.every((c) => c.cargado && Number.isFinite(c.valor)),
      canales: lista,
    };
  }

  function destruir() {
    removeEventListener('keydown', manejarTeclado);
    for (const off of desuscripciones) off();
    desuscripciones.length = 0;
    if (contenedor) contenedor.replaceChildren();
  }

  return {
    alternar,
    visible: () => visible,
    estado,
    carga,
    telemetria,
    destruir,
  };
}
