import type { Product } from '../../domain/types';
import type { FrontPhoto } from './photoAnalysis';
import type { PhotoRenderProgress } from './photoOutfit';

type LocalEvent =
  | { kind: 'progress'; value: number; message: string }
  | { kind: 'result'; image: string }
  | { kind: 'error' };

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
        return result;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function generateLocalClothes(
  portrait: NonNullable<FrontPhoto['portrait']>,
  clothes: Product[],
  signal: AbortSignal,
  report: (progress: PhotoRenderProgress) => void,
) {
  // The desktop engine accepts photos only on loopback. Hosted generation stays in the browser.
  if (
    location.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) ||
    !clothes.length ||
    clothes.some((product) => !product.image)
  )
    return;
  try {
    const photo = await base64(portrait.image);
    signal.throwIfAborted();
    const response = await fetch('/api/try-on', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({
        photo,
        productId: clothes[0]!.id,
        productIds: clothes.map(({ id }) => id),
        marks: portrait.marks,
      }),
      signal,
    });
    if (response.ok) {
      const type = response.headers.get('content-type') ?? '';
      if (type.startsWith('image/')) return await response.blob();
      if (type.includes('application/x-ndjson') && response.body)
        return await readResult(response.body, signal, report);
    }
    await response.body?.cancel();
  } catch {
    signal.throwIfAborted();
  }
  return undefined;
}
