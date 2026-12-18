// npm run check: abre la página en Chrome/Chromium/Edge sin interfaz,
// guarda una captura en screenshots/check.png y lista los errores de consola.
// Funciona en Windows, macOS y Linux nativos (Playwright directo) y en WSL
// (Chrome de Windows vía CDP o modo de respaldo; ver CLAUDE.md).
import { spawn, spawnSync, execSync, execFileSync } from 'node:child_process';
import { mkdirSync, copyFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { chromium } from 'playwright-core';

const URL_PAGINA = process.env.CHECK_URL || 'http://localhost:5173/';
const PUERTO_CDP = 9222;
const ESPERA_EXTRA_MS = 2500; // tiempo para que se asiente la escena antes de capturar
const CANALES_ESPERADOS = ['distancia', 'altura', 'inclinacion', 'tiempo-luz'];
const ARGS_WEBGL = process.env.CHECK_SWIFTSHADER === '1'
  ? [
      '--window-size=1600,900',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ]
  : [
      '--window-size=1600,900',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ];

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function esWSL() {
  if (process.platform !== 'linux') return false;
  if (process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP) return true;
  try {
    return /microsoft|wsl/i.test(readFileSync('/proc/version', 'utf8'));
  } catch {
    return false;
  }
}

function buscarEnPath(nombre) {
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    const candidato = join(dir, nombre);
    if (existsSync(candidato)) return candidato;
  }
  return null;
}

// Localiza el ejecutable de Chrome/Chromium/Edge según el sistema o CHROME_PATH
function encontrarNavegador(enWsl) {
  const personalizado = process.env.CHROME_PATH?.trim();
  if (personalizado) {
    if (existsSync(personalizado)) return personalizado;
    const enPath = buscarEnPath(personalizado);
    if (enPath) return enPath;
    console.error(`✗ CHROME_PATH apunta a un ejecutable inexistente: ${personalizado}`);
    process.exit(1);
  }

  let candidatos = [];
  if (enWsl) {
    candidatos = [
      '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
      '/mnt/c/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      '/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/mnt/c/Program Files/Microsoft/Edge/Application/msedge.exe',
    ];
  } else if (process.platform === 'win32') {
    const pf = process.env.PROGRAMFILES || 'C:\\Program Files';
    const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA;
    candidatos = [
      join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      ...(local ? [join(local, 'Google', 'Chrome', 'Application', 'chrome.exe')] : []),
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      ...(local ? [join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe')] : []),
    ];
  } else if (process.platform === 'darwin') {
    candidatos = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
  } else {
    candidatos = [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
      '/usr/bin/microsoft-edge',
    ];
  }

  for (const ruta of candidatos) {
    if (existsSync(ruta)) return ruta;
  }

  // En WSL, comprobar también instalación de Chrome/Edge en %LOCALAPPDATA%
  if (enWsl) {
    try {
      const localWin = execSync('cmd.exe /c echo %LOCALAPPDATA%', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString().trim();
      if (localWin && !localWin.includes('%LOCALAPPDATA%')) {
        const localWsl = execFileSync('wslpath', [localWin], { stdio: ['ignore', 'pipe', 'ignore'] })
          .toString().trim();
        for (const rel of [
          'Google/Chrome/Application/chrome.exe',
          'Microsoft/Edge/Application/msedge.exe',
        ]) {
          const ruta = `${localWsl}/${rel}`;
          if (existsSync(ruta)) return ruta;
        }
      }
    } catch { /* ignorar si cmd.exe o wslpath no están disponibles */ }
  }

  // En Linux nativo, buscar también binarios en PATH
  if (process.platform === 'linux' && !enWsl) {
    for (const bin of [
      'google-chrome',
      'google-chrome-stable',
      'chromium',
      'chromium-browser',
      'microsoft-edge',
    ]) {
      const encontrado = buscarEnPath(bin);
      if (encontrado) return encontrado;
    }
  }

  return null;
}

// Carpeta temporal de Windows (solo WSL) para un perfil limpio sin tocar el perfil del usuario
function obtenerTempWindows() {
  try {
    const temp = execSync('cmd.exe /c echo %TEMP%', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim();
    if (temp && !temp.includes('%TEMP%')) return temp;
  } catch { /* usar ruta por defecto */ }
  return 'C:\\Windows\\Temp';
}

function perfilTemporalWSL() {
  return `${obtenerTempWindows()}\\marte-check-perfil`;
}

async function cdpListo() {
  try {
    const r = await fetch(`http://localhost:${PUERTO_CDP}/json/version`);
    return r.ok;
  } catch {
    return false;
  }
}

async function revisarPagina(pagina) {
  const errores = [];
  const mensajes = []; // console.log de la página, se muestran al final

  pagina.on('console', (m) => {
    if (m.type() === 'error') errores.push(`[consola] ${m.text()}`);
    else if (m.type() === 'log' || m.type() === 'info') mensajes.push(m.text());
  });
  pagina.on('pageerror', (e) => errores.push(`[excepción] ${e.message}`));
  pagina.on('requestfailed', (r) =>
    errores.push(`[red] ${r.url()} → ${r.failure()?.errorText}`));

  // Cargar la página y esperar a que la escena y los 4 datos de telemetría estén listos
  try {
    await pagina.goto(URL_PAGINA, { waitUntil: 'load', timeout: 30000 });
    await pagina.waitForFunction(() => window.__sceneReady === true, null, { timeout: 30000 });
  } catch (e) {
    errores.push(`[check] La escena no se marcó como lista: ${e.message.split('\n')[0]}`);
  }

  // Confirmar que los 4 canales reales del Control de Misión cargaron con números válidos
  try {
    await pagina.waitForFunction(
      (ids) => ids.every((id) => {
        const el = document.querySelector(`[data-telemetria-id="${id}"]`);
        return el?.dataset.cargado === 'true' && Number.isFinite(Number(el.dataset.valor));
      }),
      CANALES_ESPERADOS,
      { timeout: 20000 }
    );
    const lecturas = await pagina.evaluate((ids) => ids.map((id) => {
      const el = document.querySelector(`[data-telemetria-id="${id}"]`);
      return {
        id,
        texto: el?.querySelector('.mision-valor')?.textContent?.trim() ?? '',
        valor: Number(el?.dataset.valor),
      };
    }), CANALES_ESPERADOS);
    console.log(
      '✓ Telemetría real cargada (4/4): ' +
      lecturas.map((l) => `${l.id}=${l.texto}`).join(' | ')
    );
  } catch (e) {
    errores.push(`[telemetría] No cargaron los 4 datos reales: ${e.message.split('\n')[0]}`);
  }

  await espera(ESPERA_EXTRA_MS);

  mkdirSync('screenshots', { recursive: true });
  await pagina.screenshot({ path: 'screenshots/check.png' });
  console.log('📸 Captura guardada en screenshots/check.png');

  // Confirmar que la tecla T oculta y vuelve a mostrar el Control de Misión
  try {
    await pagina.keyboard.press('KeyT');
    const ocultoTrasT = await pagina.evaluate(
      () => document.getElementById('control-mision')?.classList.contains('oculto') === true
    );
    if (!ocultoTrasT) {
      errores.push('[telemetría] La tecla T no ocultó #control-mision');
    } else {
      await pagina.keyboard.press('KeyT');
      const visibleTrasT2 = await pagina.evaluate(
        () => document.getElementById('control-mision')?.classList.contains('oculto') === false
      );
      if (!visibleTrasT2) {
        errores.push('[telemetría] Pulsar T por segunda vez no volvió a mostrar #control-mision');
      } else {
        console.log('✓ Tecla T oculta y muestra el Control de Misión');
      }
    }
  } catch (e) {
    errores.push(`[telemetría] Error probando tecla T: ${e.message.split('\n')[0]}`);
  }

  // Confirmar que las 4 cámaras tienen punto brillante, hacer clic en una y guardar captura con la foto abierta
  try {
    await pagina.waitForFunction(
      () => document.querySelectorAll('.punto-camara').length === 4,
      null,
      { timeout: 15000 }
    );
    await pagina.click('[data-foto-camara="hazcams_front"]');
    await pagina.waitForFunction(
      () => {
        const visor = document.getElementById('visor-foto');
        const img = visor?.querySelector('.visor-imagen');
        return Boolean(
          visor?.classList.contains('abierto') &&
          img &&
          img.complete &&
          img.naturalWidth > 0
        );
      },
      null,
      { timeout: 20000 }
    );
    await espera(1600); // espera a que termine el revelado progresivo
    await pagina.screenshot({ path: 'screenshots/check-foto.png' });
    const metaFoto = await pagina.evaluate(() => ({
      camara: document.querySelector('.visor-camara')?.textContent?.trim() ?? '',
      meta: document.querySelector('.visor-meta')?.textContent?.trim() ?? '',
    }));
    console.log(`📸 Captura con foto abierta guardada en screenshots/check-foto.png (${metaFoto.camara} · ${metaFoto.meta})`);
  } catch (e) {
    errores.push(`[fotos] No se pudo abrir la foto real de cámara: ${e.message.split('\n')[0]}`);
  }

  return { mensajes, errores };
}

function finalizar(mensajes, errores) {
  if (mensajes.length) {
    console.log('\nConsola de la página:');
    for (const t of mensajes) console.log('  ' + t.replaceAll('\n', '\n  '));
  }

  if (errores.length) {
    console.log(`\n✗ ${errores.length} error(es):`);
    for (const e of errores) console.log('  ' + e);
    process.exit(1);
  }
  console.log('✓ Sin errores');
  process.exit(0);
}

// Flujo para Windows nativo, macOS y Linux nativo: Playwright lanza el navegador directamente
async function ejecutarNativo(rutaNavegador) {
  const browser = await chromium.launch({
    executablePath: rutaNavegador,
    headless: true,
    args: ARGS_WEBGL,
  });
  let resultado;
  try {
    const contexto = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const pagina = await contexto.newPage();
    resultado = await revisarPagina(pagina);
  } finally {
    await browser.close();
  }
  finalizar(resultado.mensajes, resultado.errores);
}

// Flujo para WSL: lanza Chrome de Windows con CDP y conecta por connectOverCDP
async function ejecutarWSL(rutaNavegador) {
  const chrome = spawn(rutaNavegador, [
    '--headless=new',
    `--remote-debugging-port=${PUERTO_CDP}`,
    `--user-data-dir=${perfilTemporalWSL()}`,
    ...ARGS_WEBGL,
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { stdio: 'ignore' });

  let listo = false;
  for (let i = 0; i < 40 && !listo; i++) {
    listo = await cdpListo();
    if (!listo) await espera(250);
  }
  if (!listo) {
    chrome.kill();
    console.warn(
      `⚠ No se pudo conectar con Chrome en localhost:${PUERTO_CDP} (WSL sin red en espejo).\n` +
      '  Para usar Playwright activa en C:\\Users\\<tú>\\.wslconfig:\n' +
      '    [wsl2]\n    networkingMode=mirrored\n' +
      '  y ejecuta "wsl --shutdown" desde PowerShell.\n' +
      '  Mientras tanto uso el modo de respaldo: Chrome --screenshot + registro de consola.\n'
    );
    return modoRespaldo(rutaNavegador);
  }

  let browser = null;
  let resultado;
  try {
    browser = await chromium.connectOverCDP(`http://localhost:${PUERTO_CDP}`);
    const contexto = browser.contexts()[0] ?? (await browser.newContext());
    const pagina = await contexto.newPage();
    await pagina.setViewportSize({ width: 1600, height: 900 });
    resultado = await revisarPagina(pagina);
  } finally {
    // Cerrar Chrome por CDP (cierra el proceso de Windows de verdad)
    if (browser) {
      try {
        const sesion = await browser.newBrowserCDPSession();
        await sesion.send('Browser.close');
      } catch { /* ya estaba cerrado */ }
    }
    chrome.kill();
  }

  finalizar(resultado.mensajes, resultado.errores);
}

// Respaldo para WSL sin red en espejo: Chrome hace la captura él solo y los mensajes
// de consola se leen de su archivo de registro (ERROR:CONSOLE y excepciones).
function modoRespaldo(rutaNavegador) {
  const tempWin = obtenerTempWindows();
  const tempWsl = execFileSync('wslpath', [tempWin], { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString().trim();
  const png = `${tempWsl}/marte-check.png`;
  const log = `${tempWsl}/marte-check.log`;
  for (const f of [png, log]) rmSync(f, { force: true });

  spawnSync(rutaNavegador, [
    '--headless=new',
    `--user-data-dir=${tempWin}\\marte-check-respaldo`,
    ...ARGS_WEBGL,
    '--enable-logging',
    `--log-file=${tempWin}\\marte-check.log`,
    '--v=0',
    '--virtual-time-budget=15000',
    `--screenshot=${tempWin}\\marte-check.png`,
    URL_PAGINA,
  ], { stdio: 'ignore', timeout: 90000 });

  const errores = [];
  const mensajes = [];
  let telemetriaConfirmada = false;
  if (existsSync(png)) {
    mkdirSync('screenshots', { recursive: true });
    copyFileSync(png, 'screenshots/check.png');
    console.log('📸 Captura guardada en screenshots/check.png');
  } else {
    errores.push('[check] Chrome no generó la captura');
  }
  if (existsSync(log)) {
    for (const linea of readFileSync(log, 'utf8').split(/\r?\n/)) {
      if (!linea.includes(':CONSOLE')) continue;
      if (/ERROR:CONSOLE|__CHECK_ERROR__|Uncaught|Failed to load/.test(linea)) {
        errores.push('[consola] ' + linea.replace(/^\[[^\]]*\]\s*/, '').replace('__CHECK_ERROR__ ', ''));
      } else if (linea.includes('Control de misión cargado (4/4):')) {
        telemetriaConfirmada = true;
        const idx = linea.indexOf('Control de misión cargado (4/4):');
        mensajes.push(linea.slice(idx).replace(/",\s*source:.*$/, ''));
      }
    }
  }
  if (!telemetriaConfirmada) {
    errores.push('[telemetría] No se confirmó la carga de los 4 datos en el registro de consola');
  } else {
    console.log('✓ Telemetría real cargada (4/4) confirmada en consola');
  }

  // Segunda captura en modo respaldo con la foto de una cámara abierta
  const pngFoto = `${tempWsl}/marte-check-foto.png`;
  const logFoto = `${tempWsl}/marte-check-foto.log`;
  for (const f of [pngFoto, logFoto]) rmSync(f, { force: true });
  const sep = URL_PAGINA.includes('?') ? '&' : '?';
  spawnSync(rutaNavegador, [
    '--headless=new',
    `--user-data-dir=${tempWin}\\marte-check-respaldo-foto`,
    ...ARGS_WEBGL,
    '--enable-logging',
    `--log-file=${tempWin}\\marte-check-foto.log`,
    '--v=0',
    '--virtual-time-budget=15000',
    `--screenshot=${tempWin}\\marte-check-foto.png`,
    `${URL_PAGINA}${sep}abrirFoto=hazcams_front`,
  ], { stdio: 'ignore', timeout: 90000 });

  let fotoConfirmada = false;
  if (existsSync(pngFoto)) {
    mkdirSync('screenshots', { recursive: true });
    copyFileSync(pngFoto, 'screenshots/check-foto.png');
    console.log('📸 Captura con foto abierta guardada en screenshots/check-foto.png');
  } else {
    errores.push('[fotos] Chrome no generó screenshots/check-foto.png');
  }
  if (existsSync(logFoto)) {
    for (const linea of readFileSync(logFoto, 'utf8').split(/\r?\n/)) {
      if (!linea.includes(':CONSOLE')) continue;
      if (/ERROR:CONSOLE|__CHECK_ERROR__|Uncaught|Failed to load/.test(linea)) {
        errores.push('[consola-foto] ' + linea.replace(/^\[[^\]]*\]\s*/, '').replace('__CHECK_ERROR__ ', ''));
      } else if (linea.includes('Foto de cámara abierta:')) {
        fotoConfirmada = true;
        const idx = linea.indexOf('Foto de cámara abierta:');
        mensajes.push(linea.slice(idx).replace(/",\s*source:.*$/, ''));
      }
    }
  }
  if (!fotoConfirmada) {
    errores.push('[fotos] No se confirmó la apertura de la foto real en consola');
  } else {
    console.log('✓ Foto real de cámara abierta confirmada en consola');
  }

  finalizar(mensajes, errores);
}

async function main() {
  // 1. Comprobar que el servidor de Vite responde
  try {
    await fetch(URL_PAGINA);
  } catch {
    console.error(`✗ No responde ${URL_PAGINA}. Arranca primero "npm run dev".`);
    process.exit(1);
  }

  // 2. Localizar Chrome/Chromium/Edge según el sistema operativo
  const enWsl = esWSL();
  const rutaNavegador = encontrarNavegador(enWsl);
  if (!rutaNavegador) {
    console.error(
      '✗ No se encontró Chrome, Chromium ni Edge instalado.\n' +
      '  Indica la ruta del ejecutable con la variable de entorno CHROME_PATH.'
    );
    process.exit(1);
  }

  // 3. Ejecutar con Playwright directo en sistemas nativos, o con CDP/respaldo en WSL
  if (enWsl) {
    await ejecutarWSL(rutaNavegador);
  } else {
    await ejecutarNativo(rutaNavegador);
  }
}

main().catch((e) => {
  console.error('✗ Fallo del check:', e);
  process.exit(1);
});
