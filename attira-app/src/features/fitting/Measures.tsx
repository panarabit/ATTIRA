import { useState } from 'react';
import type { FormEvent } from 'react';
import { Ruler } from 'lucide-react';
import { useApp } from '../../app/store';
import { useCustomerAction } from '../../components/ui';
import { validMeasures, zoneLimits, zoneNames } from '../../domain/rules';
import type { Body, FitPreference, Measures, Zone } from '../../domain/types';
import { owns } from '../../domain/operations';

export const basicZones: Zone[] = ['height', 'chest', 'waist', 'hip', 'shoulder'];
const extraZones = (Object.keys(zoneNames) as Zone[]).filter((zone) => !basicZones.includes(zone));
const labels: Partial<Record<Zone, string>> = {
  height: 'Del piso a la cabeza, sin calzado.',
  chest: 'Rodea la parte más amplia del pecho.',
  waist: 'Rodea la cintura natural sin apretar.',
  hip: 'Rodea la parte más amplia de la cadera.',
  shoulder: 'Mide de un extremo del hombro al otro.',
};
const preferenceValues: FitPreference[] = ['Regular', 'Entallado', 'Holgado'];
export function MeasuresForm({
  body,
  onChange,
  compact = false,
}: {
  body?: Body;
  onChange: (body: Body) => void;
  compact?: boolean;
}) {
  const [imperial, setImperial] = useState(false);
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<Zone, string>>>({});
  const { run, account } = useApp();
  const requireCustomer = useCustomerAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    requireCustomer(() => {
      void run((state, actor) => {
        owns(actor, actor.id);
        if (!consent || !body || !validMeasures(body.measures))
          throw new Error('Completa una medida válida y autoriza guardarla en este navegador.');
        state.customers[actor.id]!.body = { ...body, updated: new Date().toISOString() };
        return state.customers[actor.id]!.body;
      }, 'Perfil de medidas guardado.').then((saved) => {
        if (saved) onChange(saved);
      });
    });
  }
  const field = (zone: Zone) => {
    const value = body?.measures[zone];
    const [min, max] = zoneLimits[zone];
    const factor = imperial ? 2.54 : 1;
    const invalid = value !== undefined && (value < min || value > max);
    return (
      <label key={zone}>
        {zoneNames[zone]} <span className="muted">({imperial ? 'pulg.' : 'cm'})</span>
        <input
          type="number"
          step="any"
          inputMode="decimal"
          aria-invalid={invalid || undefined}
          value={draft[zone] ?? (value === undefined ? '' : Number((value / factor).toFixed(1)))}
          onChange={(event) => {
            const text = event.currentTarget.value;
            setDraft((curr) => ({ ...curr, [zone]: text }));
            const measures: Measures = { ...body?.measures };
            if (!text) delete measures[zone];
            else measures[zone] = Number((Number(text) * factor).toFixed(2));
            onChange({
              measures,
              preference: body?.preference ?? 'Regular',
              updated: body?.updated ?? '',
            });
          }}
          placeholder={compact ? '' : String(Math.round((min + max) / (2 * factor)))}
        />
        {invalid ? (
          <small className="field-error">
            Usa un valor entre {(min / factor).toFixed(imperial ? 1 : 0)} y{' '}
            {(max / factor).toFixed(imperial ? 1 : 0)}.
          </small>
        ) : (
          !compact && labels[zone] && <small>{labels[zone]}</small>
        )}
      </label>
    );
  };
  return (
    <form className="form-stack" onSubmit={submit}>
      <div className="subheading">
        <Ruler size={19} />
        <h2>Mis medidas</h2>
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setImperial((x) => !x);
            setDraft({});
          }}
        >
          {imperial ? 'Usar cm' : 'Usar pulgadas'}
        </button>
      </div>
      <p className="muted small">
        {basicZones.filter((zone) => body?.measures[zone] !== undefined).length} de 5 medidas básicas.
        Usa una cinta flexible.
      </p>
      <div className="form-grid">{basicZones.map(field)}</div>
      <details>
        <summary>Medidas adicionales y guía</summary>
        <p>
          Mide largos y contornos con una postura relajada. Para la entrepierna, mide desde la unión del
          pantalón al borde inferior.
        </p>
        <div className="form-grid">{extraZones.map(field)}</div>
      </details>
      <label>
        Preferencia de ajuste
        <select
          value={body?.preference ?? 'Regular'}
          onChange={(event) =>
            onChange({
              measures: body?.measures ?? {},
              preference: event.currentTarget.value as FitPreference,
              updated: body?.updated ?? '',
            })
          }
        >
          {preferenceValues.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.currentTarget.checked)} />{' '}
        Acepto guardar estas medidas en este navegador para el probador.
      </label>
      <button className="button outline" type="submit">
        {account.role === 'customer' ? 'Guardar mis medidas' : 'Entrar para guardar'}
      </button>
      {body?.updated && (
        <p className="muted small">
          Actualizado el {new Date(body.updated).toLocaleDateString('es-DO')}
        </p>
      )}
    </form>
  );
}
