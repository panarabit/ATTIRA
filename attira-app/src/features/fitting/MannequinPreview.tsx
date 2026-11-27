import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Rotate3D } from 'lucide-react';
import { Avatar } from './Avatar';
import type { MannequinOptions } from './mannequinMesh';
import type { createMannequinViewer } from './mannequinViewer';

const angles = [
  { label: 'Frente', yaw: 0 },
  { label: 'Perfil', yaw: Math.PI / 2 },
  { label: 'Espalda', yaw: Math.PI },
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
  const drag = useRef<{ id: number; x: number; yaw: number } | undefined>(undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [angle, setAngle] = useState<number | undefined>(0);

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
    if (status !== 'ready') return;
    api.current?.update(options);
    api.current?.rotate(turn.current);
  }, [options, status]);

  function rotate(yaw: number, preset?: number) {
    turn.current = yaw % (2 * Math.PI);
    setAngle(preset);
    api.current?.rotate(turn.current);
  }
  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, yaw: turn.current };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    const active = drag.current;
    if (active?.id !== event.pointerId) return;
    const distance = event.clientX - active.x;
    if (Math.abs(distance) < 3 && angle !== undefined) return;
    rotate(active.yaw - distance * 0.017);
  }
  function end(event: PointerEvent<HTMLCanvasElement>) {
    if (drag.current?.id === event.pointerId) drag.current = undefined;
  }

  const ready = status === 'ready';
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
          aria-label="Maniquí 3D. Usa las flechas izquierda y derecha para girar."
          aria-describedby={ready ? 'mannequin-hint' : undefined}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onLostPointerCapture={end}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) return;
            event.preventDefault();
            if (event.key === 'Home') rotate(0, 0);
            else rotate(turn.current + ((event.key === 'ArrowRight' ? 1 : -1) * Math.PI) / 12);
          }}
        />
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
          <p id="mannequin-hint">
            <Rotate3D size={15} aria-hidden="true" /> Arrastra para girar
          </p>
          <button
            type="button"
            className="link-button mannequin-skirt"
            aria-pressed={options.sampleSkirt}
            onClick={onSampleSkirt}
          >
            Falda de muestra
          </button>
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
