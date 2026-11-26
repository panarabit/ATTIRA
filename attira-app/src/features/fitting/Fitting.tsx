import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, Check, RotateCcw, Save, ShoppingBag, X } from 'lucide-react';
import { useApp, addLines } from '../../app/store';
import { PageHeading, useCustomerAction } from '../../components/ui';
import {
  availableUnits,
  fit,
  modeLabel,
  money,
  rangeFor,
  recommend,
  today,
  totalFor,
  zoneNames,
} from '../../domain/rules';
import { owns, uniqueId } from '../../domain/operations';
import type { Body, Cut, Line, Mode } from '../../domain/types';
import { Avatar } from './Avatar';
import { MeasuresForm } from './Measures';

export const encodeLines = (lines: Line[]) =>
  lines.map((x) => [x.productId, x.variantId, x.mode].join('~')).join(',');
export function decodeLines(
  value: string,
  products: ReturnType<typeof useApp>['state']['products'],
): Line[] {
  return value
    .split(',')
    .slice(0, 12)
    .flatMap((part) => {
      const [productId, variantId, mode] = part.split('~');
      return productId &&
        variantId &&
        (mode === 'rent' || mode === 'buy') &&
        products.some(
          (p) => p.id === productId && !p.archived && p.variants.some((v) => v.id === variantId),
        )
        ? [{ productId, variantId, mode }]
        : [];
    });
}
const incompatible: Partial<Record<Cut, Cut[]>> = {
  dress: ['dress', 'suit', 'jumpsuit', 'blazer', 'shirt', 'trousers'],
  jumpsuit: ['dress', 'suit', 'jumpsuit', 'blazer', 'shirt', 'trousers'],
  suit: ['dress', 'suit', 'jumpsuit', 'blazer', 'trousers'],
  blazer: ['dress', 'suit', 'jumpsuit', 'blazer'],
  shirt: ['dress', 'jumpsuit', 'shirt'],
  trousers: ['dress', 'suit', 'jumpsuit', 'trousers'],
};
export default function Fitting() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state, customer, run } = useApp();
  const check = useCustomerAction();
  const products = state.products.filter((x) => !x.archived);
  const first = products.find((x) => x.id === params.get('p'));
  const initMode: Mode = params.get('mode') === 'buy' ? 'buy' : 'rent';
  const [lines, setLines] = useState<Line[]>(() => {
    const shared = decodeLines(params.get('look') ?? '', products);
    if (shared.length) return shared;
    const variant = first?.variants.find((v) => v.id === params.get('v')) ?? first?.variants[0];
    return first && variant ? [{ productId: first.id, variantId: variant.id, mode: initMode }] : [];
  });
  const [body, setBody] = useState<Body | undefined>(customer.body);
  const [selected, setSelected] = useState(first?.id ?? products[0]?.id ?? '');
  const [mode, setMode] = useState<Mode>(initMode);
  const [date, setDate] = useState(params.get('date') ?? today());
  const [shape, setShape] = useState<'soft' | 'straight'>(
    first?.category === 'Hombre' ? 'straight' : 'soft',
  );
  const [skin, setSkin] = useState('#a46c4f');
  const [tint, setTint] = useState('');
  const [name, setName] = useState('Mi look');
  const [compare, setCompare] = useState('');
  const current = products.find((x) => x.id === selected);
  const selectedLine = lines.find((x) => x.productId === selected);
  const rec = current ? recommend(current, body) : undefined;
  const variant =
    current?.variants.find((x) => x.id === selectedLine?.variantId) ??
    rec?.variant ??
    current?.variants[0];
  const result = current && variant ? fit(current, variant, body) : undefined;
  const lookProducts = lines.flatMap((line) => products.filter((p) => p.id === line.productId));
  const compareLook = customer.looks.find((x) => x.id === compare);
  const change = (next: Line) => {
    const cut = products.find((p) => p.id === next.productId)?.cut;
    if (!cut) return;
    const replace = incompatible[cut] ?? [cut];
    setLines((items) => [
      ...items.filter((item) => {
        const previous = products.find((p) => p.id === item.productId)?.cut;
        return previous && !replace.includes(previous) && item.productId !== next.productId;
      }),
      next,
    ]);
  };
  const add = (id: string) => {
    const p = products.find((x) => x.id === id);
    const v = p ? (recommend(p, body)?.variant ?? p.variants[0]) : undefined;
    if (p && v)
      change({
        productId: id,
        variantId: v.id,
        mode: p.prices[mode] !== undefined ? mode : mode === 'rent' ? 'buy' : 'rent',
      });
  };
  const locationParams = new URLSearchParams({ look: encodeLines(lines), date });
  const allAvailable = lines.every((line) => availableUnits(state, line, rangeFor(date)).length > 0);
  return (
    <div className="container content-page">
      <PageHeading
        eyebrow="ATTIRA VIRTUAL FITTING"
        title="Probador virtual"
        summary="Combina prendas sobre un avatar que responde a tus medidas."
      />
      <div className="fitting-grid">
        <section className="panel fitting-controls">
          <MeasuresForm body={body} onChange={setBody} compact />
          <div className="divider" />
          <label>
            Estructura del avatar
            <select value={shape} onChange={(e) => setShape(e.currentTarget.value as typeof shape)}>
              <option value="soft">Curvas suaves</option>
              <option value="straight">Líneas rectas</option>
            </select>
          </label>
          <div className="form-grid">
            <label>
              Tono de piel
              <select value={skin} onChange={(e) => setSkin(e.currentTarget.value)}>
                <option value="#e0ac87">Claro</option>
                <option value="#bd835b">Cálido</option>
                <option value="#a46c4f">Medio</option>
                <option value="#744931">Profundo</option>
                <option value="#513122">Oscuro</option>
              </select>
            </label>
            <label>
              Color de vista
              <select value={tint} onChange={(e) => setTint(e.currentTarget.value)}>
                <option value="">Original</option>
                <option value="#542735">Borgoña</option>
                <option value="#16453c">Verde</option>
                <option value="#24252a">Grafito</option>
                <option value="#c3a57f">Arena</option>
              </select>
            </label>
          </div>
        </section>
        <section className="avatar-panel" aria-label="Vista del avatar">
          <p className="eyebrow">VISTA ILUSTRATIVA</p>
          <Avatar body={body} products={lookProducts} shape={shape} tint={tint} skin={skin} />
          <p>Guía visual estilizada. Verifica el ajuste y la caída de la prenda en el showroom.</p>
        </section>
        <section className="panel fitting-controls">
          <h2>Arma tu look</h2>
          <label>
            Prenda o accesorio
            <select value={selected} onChange={(e) => setSelected(e.currentTarget.value)}>
              {products.map((x) => (
                <option value={x.id} key={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <div className="form-grid">
            <label>
              Modalidad
              <select
                value={mode}
                onChange={(e) => {
                  const m = e.currentTarget.value as Mode;
                  setMode(m);
                  if (selectedLine && current?.prices[m] !== undefined)
                    change({ ...selectedLine, mode: m });
                }}
              >
                <option value="rent">Alquiler</option>
                <option value="buy">Compra</option>
              </select>
            </label>
            <label>
              Fecha
              <input
                type="date"
                min={today()}
                value={date}
                onChange={(e) => setDate(e.currentTarget.value || today())}
              />
            </label>
          </div>
          <button
            type="button"
            className="button primary"
            onClick={() => add(selected)}
            disabled={!current}
          >
            Añadir al avatar
          </button>
          {current && variant && (
            <div className="fit-report">
              <h3>Compatibilidad · {current.name}</h3>
              <label>
                Talla
                <select
                  value={variant.id}
                  onChange={(e) =>
                    change({
                      productId: current.id,
                      variantId: e.currentTarget.value,
                      mode: selectedLine?.mode ?? mode,
                    })
                  }
                >
                  {current.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.size}
                    </option>
                  ))}
                </select>
              </label>
              {rec && (
                <p>
                  <Check size={15} /> Talla orientativa <strong>{rec.variant.size}</strong>
                </p>
              )}
              {result?.count ? (
                <ul>
                  {result.rows.map((row) => (
                    <li key={row.zone}>
                      {zoneNames[row.zone]}{' '}
                      <strong>
                        {row.gap !== undefined
                          ? (`${row.gap > 0 ? '+' : ''}${row.gap} cm · ` as string)
                          : ''}
                        {row.status}
                      </strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  {result?.rows.length
                    ? 'Completa las medidas para comparar holguras.'
                    : 'Accesorio de talla única.'}
                </p>
              )}
            </div>
          )}
          <div className="fit-report">
            <div className="subheading">
              <h3>Tu selección</h3>
              <button
                type="button"
                className="icon-button"
                aria-label="Empezar de nuevo"
                onClick={() => {
                  setLines([]);
                  setTint('');
                }}
              >
                <RotateCcw size={16} />
              </button>
            </div>
            {!lines.length && <p className="muted">Añade prendas para empezar.</p>}
            <ul>
              {lines.map((line) => {
                const p = products.find((x) => x.id === line.productId);
                return (
                  <li key={line.productId}>
                    <div>
                      {p?.name}{' '}
                      <small>
                        {p?.variants.find((x) => x.id === line.variantId)?.size} · {modeLabel(line.mode)}{' '}
                        ·{' '}
                        {availableUnits(state, line, rangeFor(date)).length
                          ? 'Disponible'
                          : 'Sin disponibilidad'}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={'Quitar ' + p?.name}
                      onClick={() => setLines((x) => x.filter((y) => y.productId !== line.productId))}
                    >
                      <X size={15} />
                    </button>
                  </li>
                );
              })}
            </ul>
            {!!lines.length && (
              <>
                <p className="total-line">
                  Total ilustrativo <strong>{money(totalFor(state, lines))}</strong>
                </p>
                <label>
                  Nombre del look
                  <input value={name} onChange={(e) => setName(e.currentTarget.value)} maxLength={70} />
                </label>
                <div className="inline-actions">
                  <button
                    type="button"
                    className="button outline"
                    onClick={() =>
                      check(() => {
                        void run((s, a) => {
                          owns(a, a.id);
                          if (!name.trim()) throw new Error('Escribe un nombre para el look.');
                          s.customers[a.id]!.looks.unshift({
                            id: uniqueId('LOOK'),
                            name: name.trim(),
                            lines,
                            date,
                          });
                        }, 'Look guardado en tu armario.');
                      })
                    }
                  >
                    <Save size={15} /> Guardar look
                  </button>
                  <button
                    type="button"
                    className="button primary"
                    disabled={!allAvailable}
                    onClick={() =>
                      check(() => {
                        void run((s, a) => addLines(s, a, lines), 'Look añadido al carrito.').then(
                          (ok) => {
                            if (ok) navigate('/carrito?date=' + date);
                          },
                        );
                      })
                    }
                  >
                    <ShoppingBag size={15} /> Añadir al carrito
                  </button>
                  <Link className="text-link" to={'/citas?' + locationParams.toString()}>
                    <CalendarDays size={17} /> Agendar prueba
                  </Link>
                </div>
              </>
            )}
          </div>
          {!!customer.looks.length && (
            <label>
              Comparar con un look guardado
              <select value={compare} onChange={(e) => setCompare(e.currentTarget.value)}>
                <option value="">Elegir look</option>
                {customer.looks.map((x) => (
                  <option value={x.id} key={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {compareLook && (
            <div>
              <p>
                {compareLook.lines
                  .map((l) => products.find((p) => p.id === l.productId)?.name)
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <strong>{money(totalFor(state, compareLook.lines))}</strong>
              <p>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setLines(compareLook.lines);
                    if (compareLook.date) setDate(compareLook.date);
                  }}
                >
                  Cargar esta alternativa
                </button>
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
