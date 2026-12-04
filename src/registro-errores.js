// Solo en desarrollo: repite errores y excepciones con la marca __CHECK_ERROR__
// para que el modo de respaldo de "npm run check" los encuentre en el registro de Chrome.
if (import.meta.env.DEV) {
  const marca = (...a) => console.log('__CHECK_ERROR__', ...a.map((x) => (x instanceof Error ? x.stack || x.message : String(x))));
  const original = console.error.bind(console);
  console.error = (...a) => { marca(...a); original(...a); };
  addEventListener('error', (e) => marca('Excepción:', e.error || e.message));
  addEventListener('unhandledrejection', (e) => marca('Promesa rechazada:', e.reason));
}
