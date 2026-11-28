import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { Plugin } from 'vite';
import { demoProducts } from '../src/data/demo';
import { isAccessory } from '../src/domain/garments';
import type { PhotoMarks } from '../src/features/fitting/photoAnalysis';
import {
  hostedFittingOrigin,
  localFittingOrigin,
  tryOnRoute,
  tryOnService,
} from '../src/features/fitting/photoEndpoint';

const engineRoot = resolve('.tryon');
const companionHost = new URL(localFittingOrigin).host;
const maxPayload = 2_000_000;
const legacyAccessories = new Set(['bag', 'jewelry', 'tie', 'cufflinks']);
type Progress = { value: number; message: string };
type RenderResult = { image?: string; error?: string; progress?: Progress };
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

function engineInstalled(needsWeights = true) {
  return (
    existsSync(python) &&
    (!needsWeights || weights.every((file) => existsSync(resolve(engineRoot, 'weights', file))))
  );
}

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
    marks.wrists.every(point) &&
    (marks.frame === undefined || point(marks.frame?.waist))
  );
}

export function photographicTryOn(): Plugin {
  let child: ChildProcessWithoutNullStreams | undefined;
  let answer: { finish: (value: RenderResult) => void; report: (value: Progress) => void } | undefined;

  function engine() {
    if (child) return child;
    const processHandle = spawn(python, ['-u', resolve('scripts/try-on.py')], {
      env: {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        HF_HUB_OFFLINE: '1',
        HF_HUB_DISABLE_TELEMETRY: '1',
      },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child = processHandle;
    processHandle.stderr.pipe(process.stderr, { end: false });
    function stopped() {
      if (child !== processHandle) return;
      child = undefined;
      answer?.finish({ error: 'engine_stopped' });
    }
    processHandle.on('error', stopped);
    processHandle.on('close', stopped);
    processHandle.stdin.on('error', stopped);
    createInterface({ input: processHandle.stdout }).on('line', (line) => {
      if (child !== processHandle) return;
      try {
        const event = JSON.parse(line) as RenderResult;
        if (event.progress) answer?.report(event.progress);
        else answer?.finish(event);
      } catch {
        answer?.finish({ error: 'engine_stopped' });
      }
    });
    return processHandle;
  }

  async function handler(request: IncomingMessage, response: ServerResponse) {
    const address = request.socket.remoteAddress;
    const origin = request.headers.origin;
    const hosted = origin === hostedFittingOrigin && request.headers.host === companionHost;
    if (
      !['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(address ?? '') ||
      (!hosted &&
        ((origin && origin !== 'http://' + request.headers.host) ||
          request.headers['sec-fetch-site'] === 'cross-site'))
    ) {
      json(response, 403, { error: 'local_only' });
      return;
    }
    response.setHeader('Vary', 'Origin');
    if (hosted) {
      response.setHeader('Access-Control-Allow-Origin', hostedFittingOrigin);
      if (request.method === 'OPTIONS') {
        response.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Cache-Control': 'no-store',
        });
        response.end();
        return;
      }
    }
    if (request.method === 'GET') {
      json(response, 200, { service: tryOnService, available: engineInstalled() });
      return;
    }
    if (request.method !== 'POST') {
      json(response, 405, { error: 'method' });
      return;
    }
    if (hosted && request.headers['content-type']?.split(';')[0] !== 'application/json') {
      json(response, 415, { error: 'content_type' });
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
      const { photo, productId, productIds, marks } = JSON.parse(payload);
      const ids: unknown = productIds ?? [productId];
      if (
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > 4 ||
        ids.some((id) => typeof id !== 'string') ||
        new Set(ids).size !== ids.length
      ) {
        json(response, 400, { error: 'invalid_outfit' });
        return;
      }
      const products = ids.map((id) => demoProducts.find((product) => product.id === id));
      const accessories = products.filter((product) => product && isAccessory(product.cut));
      if (products.some((product) => !product?.image)) {
        json(response, 422, { error: 'missing_reference' });
        return;
      }
      if (
        typeof photo !== 'string' ||
        !photo.startsWith('/9j/') ||
        (accessories.length &&
          (products.length !== 1 ||
            !legacyAccessories.has(accessories[0]!.cut) ||
            !accessories[0]!.image?.startsWith('/images/model-'))) ||
        !validMarks(marks)
      ) {
        json(response, 400, { error: 'invalid_photo' });
        return;
      }
      if (!engineInstalled(!accessories.length)) {
        json(response, 503, { error: 'engine_unavailable' });
        return;
      }
      if (answer) {
        json(response, 429, { error: 'busy' });
        return;
      }
      if (response.destroyed) return;
      const worker = engine();
      const stream = request.headers.accept?.includes('application/x-ndjson');
      if (stream) {
        response.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
        response.flushHeaders();
      }
      const result = await new Promise<RenderResult>((resolveRender) => {
        function stop(error: string) {
          if (child === worker) child = undefined;
          worker.kill();
          finish({ error });
        }
        function interrupted() {
          if (!response.writableEnded) stop('cancelled');
        }
        const timeout = setTimeout(() => {
          stop('engine_timeout');
        }, 540_000);
        function finish(value: RenderResult) {
          clearTimeout(timeout);
          response.off('close', interrupted);
          answer = undefined;
          resolveRender(value);
        }
        answer = {
          finish,
          report: ({ value, message }) => {
            if (stream && !response.destroyed)
              response.write(JSON.stringify({ kind: 'progress', value, message }) + '\n');
          },
        };
        response.once('close', interrupted);
        worker.stdin.write(
          JSON.stringify({
            photo,
            marks,
            items: products.map((product) => ({
              id: product!.id,
              name: product!.name,
              asset: product!.image,
              cut: product!.cut,
            })),
          }) + '\n',
        );
      });
      if (response.destroyed) return;
      if (stream) {
        response.end(
          JSON.stringify(
            result.image
              ? { kind: 'result', image: result.image }
              : { kind: 'error', error: result.error },
          ) + '\n',
        );
      } else if (result.image) {
        response.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
        response.end(Buffer.from(result.image, 'base64'));
      } else {
        json(response, result.error === 'missing_anchor' ? 422 : 503, result);
      }
    } catch {
      if (!response.headersSent) json(response, 400, { error: 'invalid_photo' });
      else response.end(JSON.stringify({ kind: 'error', error: 'generation_failed' }) + '\n');
    }
  }

  function install(server: {
    middlewares: { use: (path: string, middleware: typeof handler) => void };
    httpServer: { once: (event: 'close', callback: () => void) => void } | null;
  }) {
    server.middlewares.use(tryOnRoute, handler);
    server.httpServer?.once('close', () => child?.kill());
  }

  return {
    name: 'attira-photographic-try-on',
    configureServer: install,
    configurePreviewServer: install,
  };
}
