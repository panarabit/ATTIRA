import { useEffect, useRef, useState } from 'react';
import type { Product } from '../../domain/types';
import type { FrontPhoto } from './photoAnalysis';

type Portrait = NonNullable<FrontPhoto['portrait']>;
const accessory = new Set(['bag', 'jewelry', 'tie', 'cufflinks']);

function imageUrl(blob?: Blob) {
  return blob && URL.createObjectURL(blob);
}

function useImageUrl(blob?: Blob) {
  const [value, setValue] = useState<{ blob?: Blob; url?: string }>({});
  useEffect(() => {
    const url = imageUrl(blob);
    setValue({ blob, url });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [blob]);
  return value.blob === blob ? value.url : undefined;
}

function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]!);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function pause(ms: number, signal: AbortSignal) {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const complete = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', complete);
      resolve();
    };
    const timer = window.setTimeout(complete, ms);
    signal.addEventListener('abort', complete, { once: true });
  });
}

const errors: Record<string, string> = {
  engine_unavailable: 'El generador fotográfico local todavía necesita los archivos del modelo.',
  missing_anchor: 'El punto donde va este accesorio no se aprecia en la foto.',
  local_only: 'Abre ATTIRA en la computadora donde está instalado el generador fotográfico.',
  engine_timeout: 'La generación tardó demasiado. Puedes volver a intentarlo.',
};
const generationError = 'No se pudo generar la imagen. Puedes volver a intentarlo.';

export function PhotographicPreview({ portrait, product }: { portrait: Portrait; product?: Product }) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    portrait: Portrait;
    productId: string;
    image?: Blob;
    error?: string;
  }>();
  const cache = useRef(new Map<string, Blob>());
  const productId = product?.image ? product.id : undefined;
  useEffect(() => {
    cache.current.clear();
  }, [portrait]);
  useEffect(() => {
    if (!productId) return;
    const controller = new AbortController();
    const { signal } = controller;
    const snapshot = { portrait, productId };
    async function render() {
      const previous = cache.current.get(productId!);
      if (previous) {
        setResult({ ...snapshot, image: previous });
        return;
      }
      setResult(undefined);
      try {
        await pause(230, signal);
        const photo = await toBase64(portrait.image);
        const deadline = Date.now() + 300_000;
        while (!signal.aborted) {
          const response = await fetch('/api/try-on', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ photo, productId, marks: portrait.marks }),
            signal,
          });
          if (response.status === 429 && Date.now() < deadline) {
            await response.body?.cancel();
            await pause(1800, signal);
            continue;
          }
          const contentType = response.headers.get('Content-Type') ?? '';
          if (!response.ok || !contentType.startsWith('image/')) {
            const body = (await response.json().catch(() => ({}))) as { error?: string };
            const message =
              errors[body.error ?? ''] ??
              (response.status === 404 || contentType.includes('text/html')
                ? errors.engine_unavailable
                : generationError);
            if (!signal.aborted) setResult({ ...snapshot, error: message });
            return;
          }
          const image = await response.blob();
          if (signal.aborted) return;
          if (cache.current.size >= 8) cache.current.delete(cache.current.keys().next().value!);
          cache.current.set(productId!, image);
          setResult({ ...snapshot, image });
          return;
        }
      } catch {
        if (!signal.aborted) setResult({ ...snapshot, error: generationError });
      }
    }
    void render();
    return () => controller.abort();
  }, [portrait, productId, retry]);

  const current = result?.portrait === portrait && result.productId === productId ? result : undefined;
  const original = useImageUrl(portrait.image);
  const generated = useImageUrl(current?.image);
  return (
    <div className="photographic-try-on">
      {(generated || original) && (
        <img
          className="try-on-photo"
          src={generated ?? original}
          alt={generated ? 'Tu foto con ' + product?.name : 'Tu foto original'}
        />
      )}
      {product && !product.image && <p>Esta prenda necesita una foto de catálogo.</p>}
      {productId && !current && (
        <div role="status">
          <p>Aplicando {product?.name} a tu foto…</p>
          {!accessory.has(product?.cut ?? '') && (
            <p className="small muted">La generación puede tardar unos minutos.</p>
          )}
        </div>
      )}
      {generated && (
        <p>
          {accessory.has(product?.cut ?? '')
            ? 'Accesorio superpuesto sobre tu foto.'
            : 'Vista previa generada con IA.'}
        </p>
      )}
      {current?.error && (
        <div className="stack">
          <p role="alert" className="field-error">
            {current.error}
          </p>
          <button
            type="button"
            className="button outline"
            onClick={() => {
              setResult(undefined);
              setRetry((value) => value + 1);
            }}
          >
            Volver a intentar
          </button>
        </div>
      )}
    </div>
  );
}
