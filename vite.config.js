// Configuración de Vite.
// usePolling: en WSL, los archivos bajo /mnt/c no emiten eventos de cambio,
// así que se consulta periódicamente para que la recarga en vivo funcione.
import { defineConfig } from 'vite';

const URL_NASA_WAYPOINTS = 'https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json';
const RUTA_PROXY_WAYPOINTS = '/nasa-api/mmgis-maps/M20/Layers/json/M20_waypoints.json';
const CACHE_TTL_MS = 10 * 60 * 1000;

// Proxy con caché en memoria para leer el JSON oficial de la NASA sin bloqueo CORS
// y sin esperar decenas de segundos en cada recarga desde WSL.
function proxyNasaWaypoints() {
  let cacheTexto = null;
  let cacheExpira = 0;
  let enVuelo = null;

  async function obtenerWaypoints() {
    if (cacheTexto && Date.now() < cacheExpira) return cacheTexto;
    if (!enVuelo) {
      enVuelo = fetch(URL_NASA_WAYPOINTS)
        .then(async (resp) => {
          if (!resp.ok) throw new Error(`HTTP ${resp.status} desde NASA`);
          const texto = await resp.text();
          cacheTexto = texto;
          cacheExpira = Date.now() + CACHE_TTL_MS;
          return texto;
        })
        .finally(() => {
          enVuelo = null;
        });
    }
    return enVuelo;
  }

  return {
    name: 'proxy-nasa-waypoints',
    configureServer(server) {
      // Precalienta en segundo plano al arrancar Vite para respuesta instantánea
      obtenerWaypoints().catch(() => {});

      server.middlewares.use(RUTA_PROXY_WAYPOINTS, async (_req, res) => {
        try {
          const texto = await obtenerWaypoints();
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.end(texto);
        } catch (err) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: err.message }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [proxyNasaWaypoints()],
  server: {
    port: 5173,
    strictPort: true,
    watch: { usePolling: true, interval: 300 },
  },
});
