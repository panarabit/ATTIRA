# Hoja de ruta

| Fase | Resultado |
| --- | --- |
| 0 · Auditoría | Dos rutas inventariadas y fuente de requisitos identificada. Pendiente aportar entregables empresariales aprobados. |
| 1 · Base visual | PWA editorial, paleta y fuentes locales, portada, navegación, fotos generadas y logotipo oficial. |
| 2 · Catálogo | 24 modelos, variantes, unidades, filtros, ficha y disponibilidad con fechas. |
| 3 · Probador | Avatar SVG, perfil de medidas y recomendación por prenda. |
| 4 · Comercio | Asesoría de reglas, looks, favoritos, carrito, confirmación y agenda. Compra y alquiler simulados. |
| 5 · Operaciones | Catálogo editable, unidades, bloqueos, ajustes, agenda, logística, devoluciones y ATTIRA Care. Indicadores locales. |
| 6 · Conexión | Esquema inicial, políticas RLS y operación SQL de bloqueo de alquiler. Pendiente conectar Supabase Auth, repositorio remoto, sincronización y flujos comerciales de servidor. |
| 7 · Publicación | Build estático, manifiesto, worker, Netlify y pruebas reproducibles. La publicación se realiza en una cuenta Netlify autorizada. |
| 8 · Evolución | Validar tallas con patronaje, aprobar políticas, ampliar galerías, promociones, operaciones masivas y notificaciones. Evaluar activos 3D, pruebas por fotografía, cámara y pagos reales con requisitos de privacidad. |

Para una salida comercial, valida primero las políticas con las fuentes empresariales, prueba RLS y concurrencia en el entorno conectado y comprueba la experiencia con prendas físicas. Registra el resultado de cada validación en la matriz.

## Investigación de la evolución del probador

- **Avatar 3D.** Three.js puede cargar glTF 2.0 y React Three Fiber permite integrarlo por ruta en React. Un piloto requiere un cuerpo GLB con esqueleto y formas de deformación, prendas con anclajes y medidas verificadas, y pruebas de memoria en móvil. Conserva SVG como alternativa. Una malla deformable puede cambiar de forma y rotarse. La caída textil exige patrones, colisiones, parámetros del tejido y validación física. [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) · [React Three Fiber](https://r3f.docs.pmnd.rs/getting-started/introduction)
- **Prueba sobre fotografía.** Google Cloud documenta un servicio que acepta una imagen de la persona y una de la prenda. Su tabla consultada el 26 de noviembre de 2026 lista USD 0.06 por imagen generada antes de costos de infraestructura o almacenamiento. Un piloto necesitaría consentimiento explícito, imágenes de prendas autorizadas, procesamiento del lado servidor, evaluación de retención y región, pruebas de latencia y revisión visual. La salida sirve como referencia estética. La talla seguiría evaluándose con medidas verificadas y prueba física. [API](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/capabilities/generate-virtual-try-on-images) · [Precios](https://cloud.google.com/model-garden/pricing) · [Retención](https://docs.cloud.google.com/gemini-enterprise-agent-platform/resources/zero-data-retention)
- **Cámara.** MediaPipe Pose Landmarker permite explorar puntos corporales en imágenes o video. Los puntos son estimaciones de pose. Para inferir largos y contornos, un piloto debe comparar resultados con mediciones manuales, controlar postura y perspectiva, añadir referencias de escala y medir errores en distintas siluetas y dispositivos. Procesar en el dispositivo limita la transferencia de datos. La entrada manual permanece disponible. [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web)
