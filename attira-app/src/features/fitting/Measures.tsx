import { useId, useRef, useState } from 'react';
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
const preferenceValues: FitPreference[] = ['Entallado', 'Regular', 'Holgado'];
const preferenceDescriptions: Record<FitPreference, string> = {
  Entallado:
    'Ceñido a la silueta: acerca la tela al torso, cintura y cadera en el maniquí 3D y reduce la holgura objetivo (−1 a −2 cm).',
  Regular:
    'Caída clásica equilibrada: holgura estándar en el maniquí 3D para moverte con comodidad durante el evento.',
  Holgado:
    'Caída amplia y suelta: da más aire al torso y mayor vuelo a faldas y pantalones en 3D (+2 cm de holgura).',
};
function FitPreferenceField({
  value,
  onChange,
}: {
  value: FitPreference;
  onChange: (value: FitPreference) => void;
}) {
  return (
    <div className="fit-preference-box">
      <label>
        Preferencia de ajuste
        <select value={value} onChange={(event) => onChange(event.currentTarget.value as FitPreference)}>
          {preferenceValues.map((x) => (
            <option key={x} value={x}>
              {x === 'Entallado'
                ? 'Entallado · Ceñido al cuerpo'
                : x === 'Holgado'
                  ? 'Holgado · Amplio y fluido'
                  : 'Regular · Corte clásico'}
            </option>
          ))}
        </select>
      </label>
      <div className="fit-preference-pills" role="group" aria-label="Selector rápido de ajuste">
        {preferenceValues.map((item) => (
          <button key={item} type="button" aria-pressed={value === item} onClick={() => onChange(item)}>
            {item}
          </button>
        ))}
      </div>
      <p className="muted small fit-preference-note">{preferenceDescriptions[value]}</p>
    </div>
  );
}

function MeasureSlider({
  zone,
  cm,
  imperial,
  onChange,
}: {
  zone: Zone;
  cm: number;
  imperial: boolean;
  onChange: (cm: number | undefined) => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const typed = useRef(false);
  const [draft, setDraft] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const [min, max] = zoneLimits[zone];
  const factor = imperial ? 2.54 : 1;
  const unit = imperial ? 'pulg.' : 'cm';
  const name = zoneNames[zone];
  const format = (value: number) => Number((value / factor).toFixed(imperial ? 2 : 1));
  const shown = format(cm);
  const amount = shown.toLocaleString('es-DO') + ' ' + unit;
  function closeEditor(restoreFocus = false) {
    setDraft(undefined);
    setInvalid(false);
    typed.current = false;
    if (restoreFocus) requestAnimationFrame(() => button.current?.focus());
  }
  function commit(restoreFocus = false) {
    if (draft === '') {
      onChange(undefined);
      closeEditor(restoreFocus);
      return;
    }
    const value = Number(draft);
    if (!draft?.trim() || !Number.isFinite(value) || value < format(min) || value > format(max)) {
      setInvalid(true);
      return;
    }
    if (typed.current) onChange(Math.min(max, Math.max(min, Number((value * factor).toFixed(2)))));
    closeEditor(restoreFocus);
  }
  return (
    <div className="measure-slider">
      <label htmlFor={id}>{name}</label>
      {draft === undefined ? (
        <button
          ref={button}
          type="button"
          className="measure-number"
          aria-label={'Editar ' + name + ', ' + amount}
          onClick={() => setDraft(String(shown))}
        >
          {amount}
        </button>
      ) : (
        <input
          className="measure-number-input"
          type="number"
          inputMode="decimal"
          step="any"
          autoFocus
          aria-label={'Valor de ' + name + ' en ' + unit}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? id + '-error' : undefined}
          title="Deja vacío para volver al valor de la base."
          value={draft}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            typed.current = true;
            setDraft(event.currentTarget.value);
          }}
          onBlur={() => commit()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === 'Escape') event.preventDefault();
            if (event.key === 'Enter') commit(true);
            if (event.key === 'Escape') closeEditor(true);
          }}
        />
      )}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={0.1}
        value={Math.round(cm * 10) / 10}
        aria-valuetext={amount}
        onChange={(event) => {
          onChange(event.currentTarget.valueAsNumber);
          closeEditor();
        }}
      />
      {invalid && (
        <small id={id + '-error'} className="field-error">
          Usa entre {format(min)} y {format(max)} {unit}.
        </small>
      )}
    </div>
  );
}

export function MeasuresForm({
  body,
  onChange,
  compact = false,
  preview,
}: {
  body?: Body;
  onChange: (body: Body) => void;
  compact?: boolean;
  preview?: Record<Zone, number>;
}) {
  const [imperial, setImperial] = useState(false);
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<Zone, { text: string; cm?: number }>>>({});
  const { run, account } = useApp();
  const requireCustomer = useCustomerAction();
  function updateMeasure(zone: Zone, cm: number | undefined) {
    const measures: Measures = { ...body?.measures };
    if (cm === undefined) delete measures[zone];
    else measures[zone] = cm;
    onChange({ measures, preference: body?.preference ?? 'Regular', updated: body?.updated ?? '' });
  }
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
    const edit = draft[zone];
    if (preview)
      return (
        <MeasureSlider
          key={zone + (imperial ? '-in' : '-cm')}
          zone={zone}
          imperial={imperial}
          cm={Math.min(max, Math.max(min, value ?? preview[zone]))}
          onChange={(cm) => updateMeasure(zone, cm)}
        />
      );
    return (
      <label key={zone}>
        {zoneNames[zone]} <span className="muted">({imperial ? 'pulg.' : 'cm'})</span>
        <input
          type="number"
          step="any"
          inputMode="decimal"
          aria-invalid={invalid || undefined}
          value={
            edit && edit.cm === value
              ? edit.text
              : value === undefined
                ? ''
                : Number((value / factor).toFixed(1))
          }
          onChange={(event) => {
            const text = event.currentTarget.value;
            const cm = text ? Number((Number(text) * factor).toFixed(2)) : undefined;
            setDraft((curr) => ({ ...curr, [zone]: { text, cm } }));
            updateMeasure(zone, cm);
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
      {!preview && (
        <p className="muted small">
          {basicZones.filter((zone) => body?.measures[zone] !== undefined).length} de 5 medidas básicas.
          Usa una cinta flexible.
        </p>
      )}
      <div className={preview ? 'measure-slider-list' : 'form-grid'}>{basicZones.map(field)}</div>
      <details>
        <summary>{preview ? 'Medidas adicionales' : 'Medidas adicionales y guía'}</summary>
        {!preview && (
          <p>
            Mide largos y contornos con una postura relajada. Para la entrepierna, mide desde la unión
            del pantalón al borde inferior.
          </p>
        )}
        <div className={preview ? 'measure-slider-list' : 'form-grid'}>{extraZones.map(field)}</div>
      </details>
      <FitPreferenceField
        value={body?.preference ?? 'Regular'}
        onChange={(preference) =>
          onChange({
            measures: body?.measures ?? {},
            preference,
            updated: body?.updated ?? '',
          })
        }
      />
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

const photoZones = basicZones.filter((zone) => zone !== 'height');
export function PhotoMeasuresForm({
  estimates,
  initialPreference,
  confirmed,
  onReview,
}: {
  estimates: Measures;
  initialPreference: FitPreference;
  confirmed: boolean;
  onReview: (body: Body | undefined) => void;
}) {
  const prefix = useId();
  const [edits, setEdits] = useState<Partial<Record<Zone, string>>>({});
  const [preference, setPreference] = useState(initialPreference);
  const values = { ...estimates, ...edits };
  const measures: Measures = {};
  let invalid = false;
  for (const zone of ['height', ...photoZones, ...extraZones] as Zone[]) {
    const input = values[zone];
    if (input === undefined || input === '') continue;
    const value = Number(input);
    if (validMeasures({ [zone]: value })) measures[zone] = value;
    else invalid = true;
  }
  const anyFitMeasure = Object.keys(measures).some((zone) => zone !== 'height' && zone !== 'arm');
  function field(zone: Zone) {
    const value = values[zone] ?? '';
    const inRange = value === '' || validMeasures({ [zone]: Number(value) });
    const [min, max] = zoneLimits[zone];
    const id = prefix + zone;
    return (
      <div className="photo-measure" key={zone}>
        <label htmlFor={id}>{zoneNames[zone]} (cm)</label>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step="any"
          aria-describedby={id + '-help'}
          aria-invalid={!inRange || undefined}
          value={value}
          onChange={(event) => {
            const text = event.currentTarget.value;
            setEdits((previous) => ({ ...previous, [zone]: text }));
            onReview(undefined);
          }}
        />
        <small id={id + '-help'} className={inRange ? 'muted' : 'field-error'}>
          {!inRange
            ? 'Usa un valor entre ' + min + ' y ' + max + ' cm.'
            : value === ''
              ? 'Pendiente de confirmar'
              : edits[zone] === undefined
                ? 'Estimada · revisa con una cinta'
                : 'Ingresada por ti'}
        </small>
      </div>
    );
  }
  return (
    <form
      className="form-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (anyFitMeasure && !invalid) onReview({ measures, preference, updated: '' });
      }}
    >
      <h3>Revisa tus medidas</h3>
      <p className="muted small">
        Corrige las estimaciones y completa con una cinta las medidas que conozcas.
      </p>
      <div className="form-grid">{photoZones.map(field)}</div>
      <details>
        <summary>Medidas adicionales</summary>
        <div className="form-grid">{extraZones.map(field)}</div>
      </details>
      <FitPreferenceField
        value={preference}
        onChange={(value) => {
          setPreference(value);
          onReview(undefined);
        }}
      />
      <button className="button primary" type="submit" disabled={confirmed || invalid || !anyFitMeasure}>
        Confirmar medidas
      </button>
      <p className="muted small" role="status">
        {confirmed
          ? 'Medidas confirmadas para recomendar tallas.'
          : 'Confirma las medidas que usarás para calcular tu talla.'}
      </p>
    </form>
  );
}
