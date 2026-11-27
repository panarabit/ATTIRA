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

const photoFormats =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.heic,.heif,.avif';
type PhotoProgress = 'start' | PhotoStage;
const analysisTimeout =
  'El análisis de la figura tardó demasiado. Vuelve a elegir la foto o continúa con medidas manuales.';
const stages: Record<PhotoProgress, { value: number; text: string; wait: number; timeout: string }> = {
  start: {
    value: 5,
    text: 'Iniciando el análisis…',
    wait: 8_000,
    timeout: 'El análisis no pudo iniciar. Recarga el probador y vuelve a elegir la foto.',
  },
  read: {
    value: 22,
    text: 'Preparando la foto…',
    wait: 45_000,
    timeout: 'El navegador no terminó de leer la foto. Vuelve a elegirla desde tu dispositivo.',
  },
  load: {
    value: 43,
    text: 'Cargando el modelo en tu dispositivo…',
    wait: 45_000,
    timeout: 'El modelo del probador tardó demasiado en cargar. Vuelve a intentarlo.',
  },
  detect: {
    value: 67,
    text: 'Detectando la pose y los contornos…',
    wait: 18_000,
    timeout: analysisTimeout,
  },
  trace: {
    value: 88,
    text: 'Reconstruyendo las proporciones…',
    wait: 10_000,
    timeout: analysisTimeout,
  },
};
const processingError =
  'No pudimos procesar la foto en este navegador. Inténtalo de nuevo o usa las medidas manuales.';
type PhotoJob = { worker?: Worker; timeout?: number; controller: AbortController };
const createWorker = () => new Worker(new URL('./photoWorker.ts', import.meta.url), { type: 'module' });

function PhotoPicker({
  label,
  instructions,
  ready,
  disabled,
  onSelect,
}: {
  label: string;
  instructions: string;
  ready: boolean;
  disabled: boolean;
  onSelect: (file?: File) => void;
}) {
  return (
    <label>
      {label}
      <span className="photo-picker">
        <span aria-hidden="true">{ready ? 'Cambiar foto' : 'Elegir foto'}</span>
        <input
          aria-label={label}
          aria-describedby={instructions}
          type="file"
          accept={photoFormats}
          disabled={disabled}
          onChange={(event) => {
            onSelect(event.currentTarget.files?.[0]);
            event.currentTarget.value = '';
          }}
        />
      </span>
    </label>
  );
}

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
  const [stage, setStage] = useState<PhotoProgress>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const active = useRef<PhotoJob | undefined>(undefined);
  const idleWorker = useRef<Worker | undefined>(undefined);
  const releaseIdle = useCallback(() => {
    idleWorker.current?.terminate();
    idleWorker.current = undefined;
  }, []);
  const stop = useCallback((keepWorker = false) => {
    const job = active.current;
    if (!job) return;
    active.current = undefined;
    window.clearTimeout(job.timeout);
    if (keepWorker && job.worker) {
      job.worker.onmessage = null;
      job.worker.onerror = null;
      job.worker.onmessageerror = null;
      idleWorker.current = job.worker;
    } else {
      job.worker?.terminate();
    }
    job.controller.abort();
  }, []);
  useEffect(
    () => () => {
      stop();
      releaseIdle();
    },
    [stop, releaseIdle],
  );
  const heightValid = validMeasures({ height: Number(height) });
  const [minHeight, maxHeight] = zoneLimits.height;

  function clear() {
    stop();
    releaseIdle();
    onFront(undefined);
    setSide(undefined);
    onReview(undefined);
    setStage(undefined);
    setStatus('');
    setError('');
    setHeight('');
  }

  function warmWorker() {
    if (idleWorker.current || typeof OffscreenCanvas === 'undefined') return;
    try {
      const worker = createWorker();
      idleWorker.current = worker;
      worker.onerror = (event) => {
        event.preventDefault();
        if (idleWorker.current === worker) releaseIdle();
      };
    } catch {
      // A later upload can use the same CPU model in the page.
    }
  }

  function upload(view: PhotoView, file?: File) {
    if (!consent || !file || (view === 'side' && !front)) return;
    stop();
    setStatus('');
    setError('');
    const request: PhotoRequest = { view, file, frontShoulder: front?.shoulderSpan };
    const job: PhotoJob = { controller: new AbortController() };
    active.current = job;
    function advance(next: PhotoProgress) {
      window.clearTimeout(job.timeout);
      setStage(next);
      job.timeout = window.setTimeout(() => {
        if (active.current !== job) return;
        if (job.worker) void processOnPage();
        else fail(stages[next].timeout);
      }, stages[next].wait);
    }
    function fail(message: string) {
      if (active.current !== job) return;
      stop();
      setStage(undefined);
      setError(message);
    }
    function receive(data: PhotoResponse) {
      if (active.current !== job) return;
      if (data.kind === 'stage') {
        advance(data.stage);
        return;
      }
      if (data.kind === 'error') {
        if (data.message) fail(data.message);
        else void processOnPage();
        return;
      }
      stop(true);
      setStage(undefined);
      onReview(undefined);
      if (data.observation.view === 'front') {
        onFront(data.observation);
        setSide(undefined);
        setRevision((previous) => previous + 1);
        setStatus('Foto frontal lista. Arma tu look y genera la foto.');
      } else {
        setSide(data.observation);
        setStatus('Foto lateral procesada. Revisa los contornos estimados.');
      }
    }
    async function processOnPage() {
      if (active.current !== job) return;
      job.worker?.terminate();
      job.worker = undefined;
      advance('start');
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
      const worker = idleWorker.current ?? createWorker();
      idleWorker.current = undefined;
      job.worker = worker;
      advance('start');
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
        <p className="small muted">
          Usa la foto original. El probador ajusta la resolución automáticamente.
        </p>
      </div>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => {
            const checked = event.currentTarget.checked;
            setConsent(checked);
            if (checked) warmWorker();
            else clear();
          }}
        />
        <span>
          Autorizo el análisis de mis fotos en este dispositivo y la generación local de las pruebas de
          ropa. Las fotos se borran de la sesión al quitarlas o salir del probador.
        </span>
      </label>
      <PhotoPicker
        label="Foto frontal"
        instructions={instructions}
        ready={!!front}
        disabled={!consent}
        onSelect={(file) => upload('front', file)}
      />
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
          <PhotoPicker
            label="Foto lateral (opcional)"
            instructions={instructions + '-side'}
            ready={!!side}
            disabled={!consent}
            onSelect={(file) => upload('side', file)}
          />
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
            <span>
              {stages[stage].text} {stages[stage].value}%
            </span>
            <progress aria-label="Progreso del procesamiento" value={stages[stage].value} max={100} />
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
            Ver la vista previa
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
