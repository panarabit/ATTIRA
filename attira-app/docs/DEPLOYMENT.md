# Despliegue

## Entorno local

Con Node.js 22.12 o posterior de la rama 22, abre una terminal en `attira-app`. Ejecuta `npm ci`, `npm run dev` y abre la URL indicada por Vite. Para verificar el resultado de producción, ejecuta `npm run build` y `npm run preview`.

La compilación entregada puede abrirse con `node scripts/serve-demo.mjs` desde la carpeta del proyecto. La URL local de ese servidor es `http://127.0.0.1:4173/`.

La demostración carece de variables obligatorias y funciona sin proveedores externos. `.env.example` lista los nombres reservados para un futuro adaptador Supabase. Los secretos de pagos, proveedores e integraciones deben vivir en el servidor. Todavía no hay funciones Netlify en ejecución.

## Netlify Drop

1. Ejecuta `npm ci` y `npm run build`.
2. Verifica que `dist` contenga `index.html`, `_redirects`, `_headers`, `sw.js` y `manifest.webmanifest`.
3. Desde una sesión autorizada, abre Netlify Drop y arrastra la carpeta `dist`. [Netlify Drop](https://app.netlify.com/drop)
4. Abre la URL emitida por Netlify. Comprueba HTTPS, la portada, la recarga directa de `/producto/vestido-amatista`, la agenda, el acceso a Admin y el manifiesto.
5. Si deseas asociar un subdominio `.netlify.app`, elige uno disponible desde la configuración del proyecto. Para dominio propio, agrega el dominio, aplica los registros DNS mostrados y verifica el certificado gestionado.

## Integración con GitHub

Publica el código de la aplicación en el repositorio autorizado. Importa el repositorio en Netlify. Si `attira-app` es una subcarpeta, fija **Base directory** a `attira-app`. Si el repositorio contiene directamente la aplicación, deja la base en su raíz. Usa **Build command** `npm run build` y **Publish directory** `dist` relativo a la base. El repositorio raíz incluye un workflow de GitHub Actions que compila y ejecuta lint, dominio, SQL y Playwright en cambios de la app. Habilita deploy previews para ramas o PR de prueba. [Configuración de build](https://docs.netlify.com/build/configure-builds/overview/)

Las reglas `public/_redirects` y `public/_headers` se copian a la compilación y funcionan en ambos métodos. Para actualizar un sitio manual, vuelve a generar `dist` y súbelo en ese mismo proyecto. Para recuperar, elige un deploy anterior en Netlify y publícalo. Restablecer los datos demo de un navegador es independiente del deploy. [Publicación de producción](https://docs.netlify.com/deploy/deploy-types/production-deploy/)

La demostración pública usa el proyecto `attira-rd`. El código del probador se mantiene en la rama `codex/probador-3d` y la compilación se publica en el mismo proyecto Netlify. [Probador público](https://attira-rd.netlify.app/probador-virtual)
