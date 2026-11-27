import { useEffect, useRef, useState } from 'react';
import type { Product } from '../../domain/types';
import type { AccessorySides } from './mannequinMesh';
import type { FrontPhoto } from './photoAnalysis';
import type { PhotoOutfit, PhotoRenderProgress } from './photoOutfit';

type Portrait = NonNullable<FrontPhoto['portrait']>;
type Output = {
  portrait: Portrait;
  key: string;
  progress: PhotoRenderProgress;
  result?: PhotoOutfit;
  error?: boolean;
};

function useImageUrl(blob?: Blob) {
  const [reference, setReference] = useState<{ blob?: Blob; url?: string }>({});
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setReference({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return reference.blob === blob ? reference.url : undefined;
}

export function PhotographicPreview({
  portrait,
  products,
  accessorySides,
}: {
  portrait: Portrait;
  products: Product[];
  accessorySides?: AccessorySides;
}) {
  const [output, setOutput] = useState<Output>();
  const active = useRef<AbortController>(undefined);
  const outfit = JSON.stringify([
    products.map(({ id, cut, image, hex }) => [id, cut, image, hex]),
    accessorySides,
  ]);
  useEffect(() => {
    setOutput((previous) =>
      previous?.portrait === portrait && previous.key === outfit ? previous : undefined,
    );
    return () => active.current?.abort();
  }, [portrait, outfit]);
  const current = output?.portrait === portrait && output.key === outfit ? output : undefined;
  const working = current && !current.result && !current.error;
  const original = useImageUrl(portrait.image);
  const generated = useImageUrl(current?.result?.image);
  const names = products.map(({ name }) => name).join(', ');

  async function generate() {
    if (!products.length) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    const initial: Output = {
      portrait,
      key: outfit,
      progress: { value: 0, message: 'Iniciando la generación…' },
    };
    setOutput(initial);
    try {
      const { renderPhotoOutfit } = await import('./photoOutfit');
      signal.throwIfAborted();
      const result = await renderPhotoOutfit(
        portrait,
        products,
        signal,
        (progress) => {
          if (signal.aborted) return;
          setOutput((previous) => ({
            ...initial,
            progress: { ...progress, value: Math.max(progress.value, previous?.progress.value ?? 0) },
          }));
        },
        accessorySides,
      );
      if (!signal.aborted)
        setOutput({ ...initial, result, progress: { value: 100, message: 'Foto lista' } });
    } catch {
      if (!signal.aborted) setOutput({ ...initial, error: true });
    }
  }

  return (
    <div className="photographic-try-on">
      {(original || generated) && (
        <img
          className="try-on-photo"
          src={generated ?? original}
          alt={generated ? 'Tu foto con ' + names : 'Tu foto original'}
        />
      )}
      <div className="photo-render-controls">
        {working ? (
          <div className="photo-render-progress">
            <div>
              <span>{current.progress.message}</span>
              <strong>{current.progress.value}%</strong>
            </div>
            <progress
              max={100}
              value={current.progress.value}
              aria-label="Progreso de generación de la foto"
            />
          </div>
        ) : (
          <>
            {generated && current?.result && (
              <p className="small" role="status">
                Foto lista · 100% ·{' '}
                {current.result.enhanced ? 'Vista con IA local' : 'Montaje orientativo'}
              </p>
            )}
            {!generated && !current?.error && (
              <p className="small">
                {products.length
                  ? `${products.length} ${products.length === 1 ? 'pieza' : 'piezas'} en tu selección`
                  : 'Añade prendas o accesorios al look.'}
              </p>
            )}
            {current?.error && (
              <p role="alert" className="field-error">
                No se pudo generar la foto. Puedes intentarlo de nuevo.
              </p>
            )}
            {!!current?.result?.hidden.length && (
              <p className="small field-error">
                Sin punto visible para colocar {current.result.hidden.join(', ')}.
              </p>
            )}
            {current?.result?.illustrated && (
              <p className="small">El resultado incluye piezas ilustradas.</p>
            )}
            <button
              className="button primary"
              type="button"
              disabled={!products.length}
              onClick={generate}
            >
              {current?.error ? 'Volver a intentar' : generated ? 'Volver a generar' : 'Generar foto'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
