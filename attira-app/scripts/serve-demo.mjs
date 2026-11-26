import { createServer } from 'node:http';
import { stat, readFile } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const origin = '127.0.0.1';
const port = Number(process.argv[2] ?? 4173);
const mime = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.webp', 'image/webp'],
  ['.woff2', 'font/woff2'],
  ['.wasm', 'application/wasm'],
  ['.json', 'application/json'],
  ['.bin', 'application/octet-stream'],
  ['.webmanifest', 'application/manifest+json'],
]);
const missing = (response, status = 404) =>
  response
    .writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' })
    .end(status === 400 ? 'Ruta inválida.' : 'Recurso no encontrado.');
const hasFile = async (path) => (await stat(path).catch(() => undefined))?.isFile() ?? false;

if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('Usa un puerto entre 1024 y 65535.');
if (!(await hasFile(resolve(root, 'index.html'))))
  throw new Error('Falta la compilación dist. Ejecuta npm run build.');
const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
  let path;
  try {
    const pathname = decodeURIComponent(
      new URL(request.url ?? '/', `http://${origin}:${port}`).pathname,
    );
    path = resolve(root, '.' + pathname);
    const fragment = relative(root, path);
    if (fragment.startsWith('..') || isAbsolute(fragment) || pathname.includes('\0'))
      return missing(response, 400);
    let extension = extname(path).toLowerCase();
    if (!extension) {
      path = resolve(root, 'index.html');
      extension = '.html';
    }
    const contentType = mime.get(extension);
    if (!contentType || !(await hasFile(path))) return missing(response);
    const data = await readFile(path);
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control':
        extension === '.html' || path.endsWith('sw.js') ? 'no-cache' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; worker-src 'self'",
    });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch {
    missing(response, 400);
  }
});
server.listen(port, origin, () => console.log(`ATTIRA · http://${origin}:${port}/`));
server.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
