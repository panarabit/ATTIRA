import type { Product } from '../../domain/types';
import type { FrontPhoto } from './photoAnalysis';
import { hostedFittingOrigin, localFittingOrigin, tryOnRoute, tryOnService } from './photoEndpoint';
import type { PhotoRenderProgress } from './photoOutfit';

type LocalEvent =
  | { kind: 'progress'; value: number; message: string }
  | { kind: 'result'; image: string }
  | { kind: 'error' };

export class PhotoEngineError extends Error {
  constructor(public readonly code: 'unavailable' | 'busy' | 'missing_reference') {
    super(code);
  }
}

function base64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]!);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function readResult(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  report: (progress: PhotoRenderProgress) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let result: Blob | undefined;
  function readEvent(line: string) {
    const event = JSON.parse(line) as LocalEvent;
    if (event.kind === 'progress') {
      report({
        value: Math.round(14 + Math.min(100, Math.max(0, event.value)) * 0.65),
        message: event.message,
      });
    } else if (event.kind === 'result') {
      result = new Blob([Uint8Array.from(atob(event.image), (char) => char.charCodeAt(0))], {
        type: 'image/png',
      });
    } else if (event.kind === 'error') {
      throw new Error('El generador no pudo completar la foto.');
    }
  }
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      let newline: number;
      while ((newline = pending.indexOf('\n')) !== -1) {
        const line = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        if (line) readEvent(line);
      }
      if (done) {
        if (pending.trim()) readEvent(pending);
        if (!result?.size) throw new Error('El generador no devolvió una imagen.');
        return result;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function checkLocalService(endpoint: string, options: RequestInit) {
  const response = await fetch(endpoint, options);
  if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) {
    await response.body?.cancel();
    throw new PhotoEngineError('unavailable');
  }
  const status = (await response.json()) as { service?: string; available?: boolean };
  if (status?.service !== tryOnService || status.available !== true)
    throw new PhotoEngineError('unavailable');
}

export async function generateLocalClothes(
  portrait: NonNullable<FrontPhoto['portrait']>,
  clothes: Product[],
  signal: AbortSignal,
  report: (progress: PhotoRenderProgress) => void,
) {
  if (clothes.some((product) => !product.image)) throw new PhotoEngineError('missing_reference');
  const hosted = location.origin === hostedFittingOrigin;
  const local =
    location.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!hosted && !local) throw new PhotoEngineError('unavailable');
  const endpoint = hosted ? localFittingOrigin + tryOnRoute : tryOnRoute;
  const options: RequestInit & { targetAddressSpace?: 'loopback' } = {
    signal,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  };
  if (hosted) options.targetAddressSpace = 'loopback';
  report({ value: 14, message: 'Conectando con el generador local…' });
  let response: Response;
  try {
    // Identify the companion before sending the photo to a port used by local apps.
    if (hosted) await checkLocalService(endpoint, options);
    const photo = await base64(portrait.image);
    signal.throwIfAborted();
    response = await fetch(endpoint, {
      ...options,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({
        photo,
        productIds: clothes.map(({ id }) => id),
        marks: portrait.marks,
      }),
    });
  } catch {
    signal.throwIfAborted();
    throw new PhotoEngineError('unavailable');
  }
  const type = response.headers.get('content-type') ?? '';
  if (response.ok && type.startsWith('image/')) return response.blob();
  if (response.ok && type.includes('application/x-ndjson') && response.body)
    return readResult(response.body, signal, report);
  await response.body?.cancel();
  if (response.status === 429) throw new PhotoEngineError('busy');
  if (response.ok || [403, 404, 405, 503].includes(response.status))
    throw new PhotoEngineError('unavailable');
  if (response.status === 422) throw new PhotoEngineError('missing_reference');
  throw new Error('El generador no pudo completar la foto.');
}
