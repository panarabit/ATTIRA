# Pruebas

Ejecuta estas comprobaciones desde `attira-app`:

```bash
npm ci
npm run lint
npm run format:check
npm test
npm run test:db
npm run build
npx playwright install chromium
npm run test:e2e
```

## Cobertura

- **Unitarias.** Fechas, márgenes, moneda, búsqueda, disponibilidad futura, medidas, recomendación y asesoría.
- **Integración.** Carrito, asignación atómica, idempotencia, compra agotada, choque de períodos y extensiones, roles, propiedad, capacidad de cita, ajustes, retorno e inspección.
- **SQL.** Migración ejecutada contra PostgreSQL en WASM con roles y funciones de autenticación de prueba. Comprueba idempotencia, precios autoritativos, expiración, bloqueo superpuesto y aislamiento de perfiles y reservas.
- **Navegador.** Boda con avatar y alquiler hasta control de calidad. Compra masculina directa, ajuste y corrección de inventario. Navegación móvil, búsqueda vacía, accesibilidad automatizada, recarga de ruta y caché sin conexión.
- **Acceso.** Registro local, inicio de sesión con correo, rechazo de contraseñas inválidas y correos duplicados, restauración de la sesión al recargar y apertura del panel con el usuario administrativo de prueba.
- **Probador con foto.** Análisis frontal y lateral con el modelo real, corrección de medidas, cambio de prenda y variante, disponibilidad por fecha y modalidad, retirada del consentimiento y recuperación de errores en el perfil móvil. [Pruebas del recorrido](PHOTO_FITTING.md#pruebas-del-recorrido)

La revisión automatizada comprueba parte de WCAG en la portada móvil. Una auditoría AA completa requiere además revisión manual con teclado, lector de pantalla y varios dispositivos. Las pruebas de interfaz y dominio ejercitan el alcance demo. La migración conectada requiere disponer de un entorno SQL y ejecutar pruebas con usuarios/roles diferentes antes de usarse comercialmente.

## Resultados de la entrega

- Build de producción, comprobación de TypeScript, ESLint y formato Prettier correctos.
- 11 pruebas unitarias y de integración correctas.
- Migración ejecutada en PostgreSQL local con usuarios de prueba. Se verificaron políticas de lectura, precio, idempotencia, conflicto y expiración de bloqueos.
- 4 recorridos Playwright en Chrome correctos. Incluyen compra y alquiler, ajustes, citas, devolución y calidad, navegación móvil con axe, y reapertura del catálogo sin conexión.
- Portada revisada en 1440 × 900 y 390 × 844. El servidor local devolvió HTTP 200 y Chrome cargó las imágenes sin errores.
- La auditoría npm de dependencias de producción informó cero vulnerabilidades conocidas en el momento de la comprobación.
- Pendientes la validación con una instancia Supabase administrada y la verificación del enlace Netlify tras la publicación.
