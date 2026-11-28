import { useEffect, useRef, useState } from 'react';
import { isAccessory } from '../../domain/garments';
import type { Product } from '../../domain/types';
import type { AccessorySides } from './mannequinMesh';
import type { FrontPhoto } from './photoAnalysis';
import { usesHostedTryOn } from './photoEndpoint';
import { PhotoEngineError } from './photoEngine';
import type { PhotoOutfit, PhotoRenderProgress } from './photoOutfit';

type Portrait = NonNullable<FrontPhoto['portrait']>;
const errorMessages = {
  unavailable: 'El generador de IA no está disponible en este momento.',
  busy: 'El generador está ocupado. Espera un momento y vuelve a intentar.',
  missing_reference: 'El generador no tiene una referencia fotográfica para una de estas prendas.',
  consent_required: 'Autoriza el envío de la foto para generar la prueba en línea.',
  quota: 'El probador alcanzó su cupo de generación. Vuelve a intentarlo más adelante.',
  timeout: 'La generación tardó demasiado. Puedes intentarlo de nuevo.',
  failed: 'No se pudo generar la foto. Puedes intentarlo de nuevo.',
};
type Output = {
  portrait: Portrait;
  key: string;
  progress: PhotoRenderProgress;
  result?: PhotoOutfit;
  error?: keyof typeof errorMessages;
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
  const [authorizedPhoto, setAuthorizedPhoto] = useState<Portrait>();
  const active = useRef<{ controller: AbortController; portrait: Portrait; key: string }>(undefined);
  const outfit = JSON.stringify([
    products.map(({ id, cut, image, hex }) => [id, cut, image, hex]),
    accessorySides,
  ]);
  useEffect(() => {
    setAuthorizedPhoto((previous) => (previous === portrait ? previous : undefined));
    setOutput((previous) =>
      previous?.portrait === portrait && previous.key === outfit ? previous : undefined,
    );
    return () => {
      const job = active.current;
      if (job?.portrait === portrait && job.key === outfit) job.controller.abort();
    };
  }, [portrait, outfit]);
  const current = output?.portrait === portrait && output.key === outfit ? output : undefined;
  const working = current && !current.result && !current.error;
  const original = useImageUrl(portrait.image);
  const generated = useImageUrl(current?.result?.image);
  const names = products.map(({ name }) => name).join(', ');
  const hosted = usesHostedTryOn(location);
  const needsConsent = hosted && products.some(({ cut }) => !isAccessory(cut));
  const allowUpload = authorizedPhoto === portrait;
  const canGenerate = products.length > 0 && (!needsConsent || allowUpload);

  async function generate() {
    if (!canGenerate) return;
    active.current?.controller.abort();
    const controller = new AbortController();
    active.current = { controller, portrait, key: outfit };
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
        allowUpload,
      );
      if (!signal.aborted)
        setOutput({ ...initial, result, progress: { value: 100, message: 'Foto lista' } });
    } catch (error) {
      if (!signal.aborted)
        setOutput({ ...initial, error: error instanceof PhotoEngineError ? error.code : 'failed' });
    } finally {
      if (active.current?.controller === controller) active.current = undefined;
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
        {needsConsent && (
          <label className="checkbox small">
            <input
              type="checkbox"
              checked={allowUpload}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setAuthorizedPhoto(checked ? portrait : undefined);
                if (!checked) {
                  active.current?.controller.abort();
                  setOutput(undefined);
                }
              }}
            />
            <span>
              Autorizo el envío de mi foto frontal a Netlify y Google Gemini para generar esta prueba.
            </span>
          </label>
        )}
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
                {current.result.enhanced
                  ? 'Foto lista · 100% · Generada con IA'
                  : 'Vista de accesorios · 100%'}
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
                {current.error === 'unavailable' && !hosted
                  ? 'El generador local de IA no está disponible en este dispositivo.'
                  : errorMessages[current.error]}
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
            <button className="button primary" type="button" disabled={!canGenerate} onClick={generate}>
              {current?.error ? 'Volver a intentar' : generated ? 'Volver a generar' : 'Generar foto'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
