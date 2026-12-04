// Configuración de Vite.
// usePolling: en WSL, los archivos bajo /mnt/c no emiten eventos de cambio,
// así que se consulta periódicamente para que la recarga en vivo funcione.
import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    watch: { usePolling: true, interval: 300 },
  },
});
