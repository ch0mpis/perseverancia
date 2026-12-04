# Proyecto Perseverancia: simulación 3D del rover Perseverance

Este proyecto es una pequeña simulación 3D del viaje del rover Perseverance de la NASA a Marte. Se construye como una página web con **Three.js**: un archivo `index.html` que se abre directamente en el navegador, sin pasos de compilación. La simulación pasa por cuatro fases: el lanzamiento desde la Tierra, el viaje interplanetario (una órbita de transferencia de Hohmann simplificada entre la Tierra y Marte), el aterrizaje en el cráter Jezero (entrada, paracaídas y grúa celeste) y el rover recorriendo la superficie marciana. Prioriza que funcione y se vea bien con figuras geométricas simples, como esferas, cajas y cilindros, antes de añadir modelos o texturas detalladas. El código debe estar comentado en español y organizado para que cada fase se pueda entender y modificar por separado. La cámara debe poder rotarse con `OrbitControls`. Añade también controles básicos, como pausar y cambiar la velocidad, y un pequeño panel con datos reales de la misión: lanzamiento el 30 de julio de 2020, aterrizaje el 18 de febrero de 2021 y unos 7 meses de viaje.

## Convenciones
- Idioma: español en comentarios, textos de la interfaz y mensajes.
- Mantener todo en pocos archivos (`index.html`, `main.js`, `style.css`) mientras el proyecto sea pequeño.
- Cargar Three.js desde un CDN con módulos ES (`importmap`).
- Para probarla, abrir `index.html` con un servidor local, por ejemplo `python3 -m http.server`.
