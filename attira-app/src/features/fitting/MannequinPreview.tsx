import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Rotate3D, ZoomIn, ZoomOut } from 'lucide-react';
import { Avatar } from './Avatar';
import type { MannequinOptions } from './mannequinMesh';
import type { createMannequinViewer } from './mannequinViewer';

const angles = [
  { label: 'Frente', yaw: 0 },
  { label: 'Perfil', yaw: Math.PI / 2 },
  { label: 'Espalda', yaw: Math.PI },
];

const focusPresets = [
  { id: 'full' as const, label: 'Cuerpo entero' },
  { id: 'head' as const, label: 'Rostro y joyas' },
  { id: 'torso' as const, label: 'Torso' },
  { id: 'lower' as const, label: 'Falda / Bajo' },
];

export function MannequinPreview({
  options,
  onSampleSkirt,
}: {
  options: MannequinOptions;
  onSampleSkirt: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<Awaited<ReturnType<typeof createMannequinViewer>>>(undefined);
  const turn = useRef(0);
  const zoomRef = useRef(1);
  const drag = useRef<{ id: number; x: number; lastY: number; yaw: number } | undefined>(undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [angle, setAngle] = useState<number | undefined>(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [focusZone, setFocusZone] = useState<'full' | 'head' | 'torso' | 'lower'>('full');

  useEffect(() => {
    const element = canvas.current;
    const lifetime = new AbortController();
    void import('./mannequinViewer')
      .then(async ({ createMannequinViewer }) => {
        if (lifetime.signal.aborted || !element) return;
        const viewer = await createMannequinViewer(
          element,
          (ready) => setStatus(ready ? 'ready' : 'fallback'),
          lifetime.signal,
        );
        if (lifetime.signal.aborted) {
          viewer?.dispose();
          return;
        }
        api.current = viewer;
        setStatus(viewer ? 'ready' : 'fallback');
      })
      .catch(() => {
        if (!lifetime.signal.aborted) setStatus('fallback');
      });
    return () => {
      lifetime.abort();
      api.current?.dispose();
      api.current = undefined;
    };
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element || status !== 'ready') return;
    function onWheel(event: WheelEvent) {
      const viewer = api.current;
      if (!viewer || !element) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const ratioY = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5;
      const factor = Math.exp(-event.deltaY * 0.0015);
      const updated = viewer.setZoom(zoomRef.current * factor, ratioY);
      zoomRef.current = updated;
      setZoomLevel(updated);
      if (updated <= 1.02) setFocusZone('full');
    }
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [status]);

  useEffect(() => {
    if (status !== 'ready') return;
    api.current?.update(options);
    api.current?.rotate(turn.current);
  }, [options, status]);

  function rotate(yaw: number, preset?: number) {
    turn.current = yaw % (2 * Math.PI);
    setAngle(preset);
    api.current?.rotate(turn.current);
  }

  function stepZoom(multiplier: number) {
    const viewer = api.current;
    if (!viewer) return;
    const updated = viewer.setZoom(zoomRef.current * multiplier, 0.45);
    zoomRef.current = updated;
    setZoomLevel(updated);
    if (updated <= 1.02) setFocusZone('full');
  }

  function selectFocus(zone: 'full' | 'head' | 'torso' | 'lower') {
    const viewer = api.current;
    if (!viewer) return;
    const updated = viewer.focusZone(zone);
    zoomRef.current = updated;
    setZoomLevel(updated);
    setFocusZone(zone);
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      lastY: event.clientY,
      yaw: turn.current,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const active = drag.current;
    if (active?.id !== event.pointerId) return;
    const distanceX = event.clientX - active.x;
    const deltaY = event.clientY - active.lastY;
    active.lastY = event.clientY;
    if (zoomRef.current > 1.02 && Math.abs(deltaY) > 0) {
      api.current?.panVertical(deltaY);
    }
    if (Math.abs(distanceX) < 3 && angle !== undefined) return;
    rotate(active.yaw - distanceX * 0.017);
  }

  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.id === event.pointerId) drag.current = undefined;
  }

  const ready = status === 'ready';
  const zoomPercent = Math.round(zoomLevel * 100);

  return (
    <>
      <h2 className="eyebrow mannequin-title">
        {status === 'fallback' ? 'Maniquí ilustrativo' : 'Maniquí 3D'}
      </h2>
      <div className="mannequin-stage" data-mode={status}>
        <canvas
          ref={canvas}
          tabIndex={ready ? 0 : -1}
          aria-hidden={!ready}
          style={{ touchAction: zoomLevel > 1.02 ? 'none' : 'pan-y' }}
          aria-label="Maniquí 3D. Usa las flechas izquierda y derecha para girar y + o - para acercar."
          aria-describedby={ready ? 'mannequin-hint' : undefined}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
          onKeyDown={(event) => {
            if (['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) {
              event.preventDefault();
              if (event.key === 'Home') {
                rotate(0, 0);
                selectFocus('full');
              } else {
                rotate(turn.current + ((event.key === 'ArrowRight' ? 1 : -1) * Math.PI) / 12);
              }
              return;
            }
            if (event.key === '+' || event.key === '=') {
              event.preventDefault();
              stepZoom(1.22);
            } else if (event.key === '-' || event.key === '_') {
              event.preventDefault();
              stepZoom(1 / 1.22);
            } else if (event.key === '0') {
              event.preventDefault();
              selectFocus('full');
            } else if (
              zoomRef.current > 1.02 &&
              (event.key === 'ArrowUp' || event.key === 'ArrowDown')
            ) {
              event.preventDefault();
              api.current?.panVertical(event.key === 'ArrowUp' ? 28 : -28);
            }
          }}
        />
        {ready && (
          <>
            <div className="mannequin-focus-pills" role="group" aria-label="Zona de enfoque 3D">
              {focusPresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={focusZone === preset.id && (preset.id !== 'full' || zoomPercent === 100)}
                  onClick={() => selectFocus(preset.id)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="mannequin-zoom-controls" role="group" aria-label="Zoom del maniquí">
              <button
                type="button"
                aria-label="Alejar vista"
                disabled={zoomLevel <= 0.56}
                onClick={() => stepZoom(1 / 1.22)}
              >
                <ZoomOut size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="mannequin-zoom-readout"
                aria-label="Restablecer zoom"
                onClick={() => selectFocus('full')}
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                aria-label="Acercar vista"
                disabled={zoomLevel >= 3.18}
                onClick={() => stepZoom(1.22)}
              >
                <ZoomIn size={15} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
        {!ready && <Avatar {...options} products={options.garments.map(({ product }) => product)} />}
      </div>
      {ready ? (
        <div className="mannequin-toolbar">
          <div className="mannequin-angles" role="group" aria-label="Ángulo del maniquí">
            {angles.map(({ label, yaw }, index) => (
              <button
                type="button"
                key={label}
                aria-pressed={index === angle}
                onClick={() => rotate(yaw, index)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="link-button mannequin-skirt"
            aria-pressed={options.sampleSkirt}
            onClick={onSampleSkirt}
          >
            Falda de muestra
          </button>
          <p id="mannequin-hint">
            <Rotate3D size={14} aria-hidden="true" /> Arrastra para girar · Rueda o +/− para zoom
          </p>
        </div>
      ) : (
        <p role="status">
          {status === 'loading'
            ? 'Cargando el maniquí 3D…'
            : 'El navegador no pudo abrir la vista 3D. Puedes seguir ajustando la vista ilustrativa.'}
        </p>
      )}
      <p className="mannequin-caption">Caída orientativa de las prendas.</p>
    </>
  );
}
