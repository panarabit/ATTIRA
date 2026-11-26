import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { validMeasures, zoneLimits } from '../../domain/rules';
import type { Body, FitPreference } from '../../domain/types';
import { PhotoMeasuresForm } from './Measures';
import { estimatePhotoMeasures, PhotoInputError } from './photoAnalysis';
import type {
  FrontPhoto,
  PhotoRequest,
  PhotoResponse,
  PhotoStage,
  PhotoView,
  SidePhoto,
} from './photoAnalysis';

const photoFormats = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
const stages: Record<PhotoStage, { value: number; text: string }> = {
  read: { value: 1, text: 'Preparando la foto…' },
  load: { value: 2, text: 'Cargando el modelo en tu dispositivo…' },
  detect: { value: 3, text: 'Detectando la pose y los contornos…' },
  trace: { value: 4, text: 'Reconstruyendo las proporciones…' },
};
const processingError =
  'No pudimos procesar la foto en este navegador. Inténtalo de nuevo o usa las medidas manuales.';
type PhotoJob = { worker?: Worker; timeout: number; controller: AbortController };

export function PhotoFitting({
  front,
  onFront,
  confirmed,
  onReview,
  initialPreference,
  onManual,
}: {
  front?: FrontPhoto;
  onFront: (front: FrontPhoto | undefined) => void;
  confirmed: boolean;
  onReview: (body: Body | undefined) => void;
  initialPreference: FitPreference;
  onManual: () => void;
}) {
  const instructions = useId();
  const [consent, setConsent] = useState(false);
  const [height, setHeight] = useState('');
  const [side, setSide] = useState<SidePhoto>();
  const [revision, setRevision] = useState(0);
  const [stage, setStage] = useState<PhotoStage>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const active = useRef<PhotoJob | undefined>(undefined);
  const stop = useCallback(() => {
    const job = active.current;
    if (!job) return;
    active.current = undefined;
    window.clearTimeout(job.timeout);
    job.worker?.terminate();
    job.controller.abort();
  }, []);
  useEffect(() => stop, [stop]);
  const heightValid = validMeasures({ height: Number(height) });
  const [minHeight, maxHeight] = zoneLimits.height;

  function clear() {
    stop();
    onFront(undefined);
    setSide(undefined);
    onReview(undefined);
    setStage(undefined);
    setStatus('');
    setError('');
    setHeight('');
  }

  function upload(view: PhotoView, file?: File) {
    if (!consent || !file || (view === 'side' && !front)) return;
    stop();
    setStage('read');
    setStatus('');
    setError('');
    const request: PhotoRequest = { view, file, frontShoulder: front?.shoulderSpan };
    const job: PhotoJob = {
      controller: new AbortController(),
      timeout: window.setTimeout(
        () => fail('El procesamiento tardó demasiado. Intenta con una foto más ligera.'),
        75_000,
      ),
    };
    active.current = job;
    function fail(message: string) {
      if (active.current !== job) return;
      stop();
      setStage(undefined);
      setError(message);
    }
    function receive(data: PhotoResponse) {
      if (active.current !== job) return;
      if (data.kind === 'stage') {
        setStage(data.stage);
        return;
      }
      if (data.kind === 'error') {
        if (data.message) fail(data.message);
        else void processOnPage();
        return;
      }
      stop();
      setStage(undefined);
      onReview(undefined);
      if (data.observation.view === 'front') {
        onFront(data.observation);
        setSide(undefined);
        setRevision((previous) => previous + 1);
        setStatus('Tu recreación está lista.');
      } else {
        setSide(data.observation);
        setStatus('Foto lateral procesada. Revisa los contornos estimados.');
      }
    }
    async function processOnPage() {
      job.worker?.terminate();
      job.worker = undefined;
      try {
        const { processPhotoOnPage } = await import('./photoOnPage');
        const observation = await processPhotoOnPage(
          request,
          (stage) => receive({ kind: 'stage', stage }),
          job.controller.signal,
        );
        receive({ kind: 'success', observation });
      } catch (error) {
        fail(error instanceof PhotoInputError ? error.message : processingError);
      }
    }
    if (typeof OffscreenCanvas === 'undefined') {
      void processOnPage();
      return;
    }
    try {
      const worker = new Worker(new URL('./photoWorker.ts', import.meta.url), { type: 'module' });
      job.worker = worker;
      worker.onmessage = ({ data }: MessageEvent<PhotoResponse>) => {
        if (job.worker === worker) receive(data);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        if (active.current === job && job.worker === worker) void processOnPage();
      };
      worker.onmessageerror = () => {
        if (active.current === job && job.worker === worker) void processOnPage();
      };
      worker.postMessage(request);
    } catch {
      void processOnPage();
    }
  }

  return (
    <div className="form-stack photo-fitting">
      <div className="photo-guide" id={instructions}>
        <h2>Tu foto de cuerpo completo</h2>
        <p>
          Ponte de frente, con buena luz y ropa ceñida. Deja visibles la cabeza y los pies y separa un
          poco los brazos del torso.
        </p>
        <p className="small muted">JPG, PNG o WebP · hasta 15 MB por foto.</p>
      </div>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => {
            const checked = event.currentTarget.checked;
            setConsent(checked);
            if (!checked) clear();
          }}
        />
        <span>
          Autorizo el procesamiento de mis fotos en este dispositivo. Se descartan al terminar el
          análisis.
        </span>
      </label>
      <label>
        Foto frontal
        <input
          aria-describedby={instructions}
          type="file"
          accept={photoFormats}
          disabled={!consent}
          onChange={(event) => {
            upload('front', event.currentTarget.files?.[0]);
            event.currentTarget.value = '';
          }}
        />
      </label>
      <label>
        Estatura de referencia (cm)
        <input
          type="number"
          inputMode="decimal"
          min={minHeight}
          max={maxHeight}
          step="any"
          value={height}
          aria-invalid={!!height && !heightValid ? true : undefined}
          onChange={(event) => {
            setHeight(event.currentTarget.value);
            onReview(undefined);
          }}
        />
        <small className={height && !heightValid ? 'field-error' : 'muted'}>
          {height && !heightValid
            ? 'Usa una estatura entre ' + minHeight + ' y ' + maxHeight + ' cm o deja el campo vacío.'
            : 'Opcional. Indícala para convertir las proporciones observadas en centímetros.'}
        </small>
      </label>
      {front && (
        <div className="form-stack photo-side">
          <label>
            Foto lateral (opcional)
            <input
              type="file"
              accept={photoFormats}
              aria-describedby={instructions + '-side'}
              disabled={!consent}
              onChange={(event) => {
                upload('side', event.currentTarget.files?.[0]);
                event.currentTarget.value = '';
              }}
            />
          </label>
          <small className="muted" id={instructions + '-side'}>
            Para estimar contornos, añade una foto de perfil con los brazos un poco adelantados. Usa la
            misma ropa y mantén visible el cuerpo completo.
          </small>
          {side && (
            <button
              className="link-button"
              type="button"
              onClick={() => {
                stop();
                setSide(undefined);
                setStage(undefined);
                setError('');
                setStatus('Quitaste la foto lateral.');
                onReview(undefined);
              }}
            >
              Quitar foto lateral
            </button>
          )}
        </div>
      )}
      <div role="status" className="photo-status small">
        {stage ? (
          <>
            {stages[stage].text}
            <progress aria-label="Progreso del procesamiento" value={stages[stage].value} max={5} />
          </>
        ) : (
          status
        )}
      </div>
      {error && (
        <p role="alert" className="field-error small">
          {error}
        </p>
      )}
      {front && (
        <>
          <a className="text-link fitting-preview-link" href="#vista-probador">
            Ver mi recreación
          </a>
          <PhotoMeasuresForm
            key={revision}
            estimates={estimatePhotoMeasures(front, side, heightValid ? Number(height) : undefined)}
            confirmed={confirmed}
            onReview={onReview}
            initialPreference={initialPreference}
          />
        </>
      )}
      <button className="link-button" type="button" onClick={onManual}>
        {front || stage ? 'Quitar fotos y usar medidas manuales' : 'Usar medidas manuales'}
      </button>
    </div>
  );
}
