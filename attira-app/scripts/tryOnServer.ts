import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { Plugin } from 'vite';
import { demoProducts } from '../src/data/demo';
import type { PhotoMarks } from '../src/features/fitting/photoAnalysis';

const engineRoot = resolve('.tryon');
const route = '/api/try-on';
const maxPayload = 2_000_000;
const accessoryCuts = new Set(['bag', 'jewelry', 'tie', 'cufflinks']);
const python = resolve(
  engineRoot,
  process.platform === 'win32' ? 'venv/Scripts/python.exe' : 'venv/bin/python',
);
const weights = [
  'model.safetensors',
  'dwpose/yolox_l.onnx',
  'dwpose/dw-ll_ucoco_384.onnx',
  'parser/config.json',
  'parser/model.safetensors',
];

function json(response: ServerResponse, status: number, data: object) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

const normalized = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
function point(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const mark = value as { x?: unknown; y?: unknown };
  return normalized(mark.x) && normalized(mark.y);
}
function validMarks(value: unknown): value is PhotoMarks {
  if (!value || typeof value !== 'object') return false;
  const marks = value as Partial<PhotoMarks>;
  return (
    normalized(marks.preserveAbove) &&
    normalized(marks.shoulderWidth) &&
    point(marks.neck) &&
    Array.isArray(marks.ears) &&
    marks.ears.length <= 2 &&
    marks.ears.every(point) &&
    Array.isArray(marks.wrists) &&
    marks.wrists.length <= 2 &&
    marks.wrists.every(point)
  );
}

export function photographicTryOn(): Plugin {
  let child: ChildProcessWithoutNullStreams | undefined;
  let answer: ((value: { image?: string; error?: string }) => void) | undefined;

  function engine() {
    if (child) return child;
    const processHandle = spawn(python, ['-u', resolve('scripts/try-on.py')], {
      env: { ...process.env, HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1' },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child = processHandle;
    processHandle.stderr.pipe(process.stderr, { end: false });
    function stopped() {
      if (child !== processHandle) return;
      child = undefined;
      answer?.({ error: 'engine_stopped' });
    }
    processHandle.on('error', stopped);
    processHandle.on('close', stopped);
    processHandle.stdin.on('error', stopped);
    createInterface({ input: processHandle.stdout }).on('line', (line) => {
      if (child !== processHandle) return;
      try {
        answer?.(JSON.parse(line));
      } catch {
        answer?.({ error: 'engine_stopped' });
      }
    });
    return processHandle;
  }

  async function handler(request: IncomingMessage, response: ServerResponse) {
    if (request.method !== 'POST') {
      json(response, 405, { error: 'method' });
      return;
    }
    const address = request.socket.remoteAddress;
    const origin = request.headers.origin;
    if (
      !['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(address ?? '') ||
      (origin && origin !== 'http://' + request.headers.host) ||
      request.headers['sec-fetch-site'] === 'cross-site'
    ) {
      json(response, 403, { error: 'local_only' });
      return;
    }
    if (answer) {
      json(response, 429, { error: 'busy' });
      return;
    }
    try {
      let payload = '';
      for await (const chunk of request) {
        payload += chunk.toString();
        if (payload.length > maxPayload) return json(response, 413, { error: 'photo_size' });
      }
      const { photo, productId, marks } = JSON.parse(payload);
      const product = demoProducts.find(({ id }) => id === productId);
      if (
        typeof photo !== 'string' ||
        !photo.startsWith('/9j/') ||
        !product?.image ||
        !validMarks(marks)
      ) {
        json(response, 400, { error: 'invalid_photo' });
        return;
      }
      if (
        !existsSync(python) ||
        (!accessoryCuts.has(product.cut) &&
          !weights.every((file) => existsSync(resolve(engineRoot, 'weights', file))))
      ) {
        json(response, 503, { error: 'engine_unavailable' });
        return;
      }
      if (answer) {
        json(response, 429, { error: 'busy' });
        return;
      }
      const worker = engine();
      const result = await new Promise<{ image?: string; error?: string }>((resolveRender) => {
        const timeout = setTimeout(() => {
          if (child === worker) child = undefined;
          worker.kill();
          answer?.({ error: 'engine_timeout' });
        }, 300_000);
        answer = (value) => {
          clearTimeout(timeout);
          answer = undefined;
          resolveRender(value);
        };
        worker.stdin.write(
          JSON.stringify({ photo, asset: product.image, cut: product.cut, marks }) + '\n',
        );
      });
      if (result.image) {
        response.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        response.end(Buffer.from(result.image, 'base64'));
      } else {
        json(response, result.error === 'missing_anchor' ? 422 : 503, result);
      }
    } catch {
      json(response, 400, { error: 'invalid_photo' });
    }
  }

  function install(server: {
    middlewares: { use: (path: string, middleware: typeof handler) => void };
    httpServer: { once: (event: 'close', callback: () => void) => void } | null;
  }) {
    server.middlewares.use(route, handler);
    server.httpServer?.once('close', () => child?.kill());
  }

  return {
    name: 'attira-photographic-try-on',
    configureServer: install,
    configurePreviewServer: install,
  };
}
