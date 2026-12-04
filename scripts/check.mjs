// npm run check: abre la página en el Chrome de Windows sin interfaz,
// guarda una captura en screenshots/check.png y lista los errores de consola.
// Requiere WSL con networkingMode=mirrored (ver CLAUDE.md).
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, copyFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const URL_PAGINA = process.env.CHECK_URL || 'http://localhost:5173/';
const PUERTO_CDP = 9222;
const CHROME = '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe';
const ESPERA_EXTRA_MS = 2500; // tiempo para que se asiente la escena antes de capturar

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Carpeta temporal de Windows para un perfil limpio (no se toca tu perfil de Chrome)
function perfilTemporal() {
  try {
    const temp = execSync('cmd.exe /c echo %TEMP%', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim();
    return `${temp}\\marte-check-perfil`;
  } catch {
    return 'C:\\Windows\\Temp\\marte-check-perfil';
  }
}

async function cdpListo() {
  try {
    const r = await fetch(`http://localhost:${PUERTO_CDP}/json/version`);
    return r.ok;
  } catch {
    return false;
  }
}

async function main() {
  // 1. Comprobar que el servidor de Vite responde
  try {
    await fetch(URL_PAGINA);
  } catch {
    console.error(`✗ No responde ${URL_PAGINA}. Arranca primero "npm run dev".`);
    process.exit(1);
  }

  // 2. Lanzar Chrome sin interfaz con el puerto de depuración
  const chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${PUERTO_CDP}`,
    `--user-data-dir=${perfilTemporal()}`,
    '--window-size=1600,900',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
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
    return modoRespaldo();
  }

  // 3. Conectar con Playwright y registrar errores
  const browser = await chromium.connectOverCDP(`http://localhost:${PUERTO_CDP}`);
  const contexto = browser.contexts()[0] ?? (await browser.newContext());
  const pagina = await contexto.newPage();
  await pagina.setViewportSize({ width: 1600, height: 900 });

  const errores = [];
  const mensajes = []; // console.log de la página, se muestran al final
  pagina.on('console', (m) => {
    if (m.type() === 'error') errores.push(`[consola] ${m.text()}`);
    else if (m.type() === 'log' || m.type() === 'info') mensajes.push(m.text());
  });
  pagina.on('pageerror', (e) => errores.push(`[excepción] ${e.message}`));
  pagina.on('requestfailed', (r) =>
    errores.push(`[red] ${r.url()} → ${r.failure()?.errorText}`));

  // 4. Cargar la página y esperar a que la escena esté lista
  try {
    await pagina.goto(URL_PAGINA, { waitUntil: 'load', timeout: 30000 });
    await pagina.waitForFunction(() => window.__sceneReady === true, null, { timeout: 30000 });
  } catch (e) {
    errores.push(`[check] La escena no se marcó como lista: ${e.message.split('\n')[0]}`);
  }
  await espera(ESPERA_EXTRA_MS);

  mkdirSync('screenshots', { recursive: true });
  await pagina.screenshot({ path: 'screenshots/check.png' });
  console.log('📸 Captura guardada en screenshots/check.png');

  // 5. Cerrar Chrome por CDP (cierra el proceso de Windows de verdad)
  try {
    const sesion = await browser.newBrowserCDPSession();
    await sesion.send('Browser.close');
  } catch { /* ya estaba cerrado */ }
  chrome.kill();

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

// Respaldo sin Playwright: Chrome hace la captura él solo y los mensajes de
// consola se leen de su archivo de registro (ERROR:CONSOLE y excepciones).
function modoRespaldo() {
  const tempWin = execSync('cmd.exe /c echo %TEMP%', { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString().trim();
  const tempWsl = execSync(`wslpath '${tempWin}'`).toString().trim();
  const png = `${tempWsl}/marte-check.png`;
  const log = `${tempWsl}/marte-check.log`;
  for (const f of [png, log]) rmSync(f, { force: true });
  try {
    execSync([
      `"${CHROME}"`, '--headless=new',
      `--user-data-dir="${tempWin}\\marte-check-respaldo"`,
      '--window-size=1600,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-logging', `--log-file="${tempWin}\\marte-check.log"`, '--v=0',
      '--virtual-time-budget=10000', `--screenshot="${tempWin}\\marte-check.png"`, URL_PAGINA,
    ].join(' '), { stdio: 'ignore', timeout: 90000 });
  } catch { /* se valida abajo si hay captura */ }

  const errores = [];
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
      }
    }
  }
  if (errores.length) {
    console.log(`\n✗ ${errores.length} error(es):`);
    for (const e of errores) console.log('  ' + e);
    process.exit(1);
  }
  console.log('✓ Sin errores');
  process.exit(0);
}

main().catch((e) => {
  console.error('✗ Fallo del check:', e);
  process.exit(1);
});
