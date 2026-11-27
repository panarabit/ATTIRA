import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, Camera, RotateCcw, Ruler, Save, ShoppingBag, X } from 'lucide-react';
import { useApp, addLines } from '../../app/store';
import { PageHeading, ProductImage, useCustomerAction } from '../../components/ui';
import {
  categories,
  dayLabel,
  modeLabel,
  money,
  recommend,
  today,
  totalFor,
  validDate,
} from '../../domain/rules';
import { owns, uniqueId } from '../../domain/operations';
import type { Body, Cut, Line, Mode, Product } from '../../domain/types';
import { MannequinPreview } from './MannequinPreview';
import { mannequinDefaults } from './mannequinMeasurements';
import { MeasuresForm } from './Measures';
import { PhotoFitting } from './PhotoFitting';
import { PhotographicPreview } from './PhotographicPreview';
import { FittingReport } from './FittingReport';
import { fittingCatalog, fittingStock, fittingVariant } from './fittingInventory';
import type { FrontPhoto } from './photoAnalysis';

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
function addToLook(products: Product[], items: Line[], next: Line) {
  const cut = products.find((product) => product.id === next.productId)?.cut;
  if (!cut) return items;
  const replace = incompatible[cut] ?? [cut];
  return [
    ...items.filter((item) => {
      const previous = products.find((product) => product.id === item.productId)?.cut;
      return previous && !replace.includes(previous) && item.productId !== next.productId;
    }),
    next,
  ];
}

export default function Fitting() {
  const { account } = useApp();
  return <FittingSession key={account.id} />;
}
function FittingSession() {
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
  const [manualBody, setManualBody] = useState<Body | undefined>(customer.body);
  const [withPhoto, setWithPhoto] = useState(false);
  const [front, setFront] = useState<FrontPhoto>();
  const [photoBody, setPhotoBody] = useState<Body>();
  const [selected, setSelected] = useState(lines[0]?.productId ?? first?.id ?? '');
  const [chosen, setChosen] = useState<{ productId: string; variantId: string }>();
  const [category, setCategory] = useState('');
  const [size, setSize] = useState('');
  const [mode, setMode] = useState<Mode>(lines[0]?.mode ?? initMode);
  const [date, setDate] = useState(() => {
    const fromLink = params.get('date') ?? '';
    return validDate(fromLink) ? fromLink : today();
  });
  const [shape, setShape] = useState<'soft' | 'straight'>(
    (first ?? products.find((product) => product.id === lines[0]?.productId))?.category === 'Hombre'
      ? 'straight'
      : 'soft',
  );
  const [sampleSkirt, setSampleSkirt] = useState(false);
  const [skin, setSkin] = useState('#a46c4f');
  const [tint, setTint] = useState('');
  const [name, setName] = useState('Mi look');
  const [compare, setCompare] = useState('');
  const body = withPhoto ? photoBody : manualBody;
  const catalog = fittingCatalog(state, { category, size, mode, date });
  const entry = catalog.find(({ product }) => product.id === selected);
  const current = entry?.product;
  const selectedLine = lines.find((x) => x.productId === current?.id);
  const rec = current ? recommend(current, body) : undefined;
  const variants = entry?.variants ?? [];
  const preferred = chosen?.productId === current?.id ? chosen?.variantId : selectedLine?.variantId;
  const option = fittingVariant(variants, preferred, rec?.variant.id);
  const variant = option?.variant;
  const units = option?.units ?? 0;
  const activeLine: Line | undefined =
    current && variant ? { productId: current.id, variantId: variant.id, mode } : undefined;
  const previewProductId = chosen?.productId === current?.id ? current?.id : undefined;
  const previewVariantId = previewProductId ? variant?.id : undefined;
  const garments = useMemo(() => {
    const visible =
      previewProductId && previewVariantId
        ? addToLook(state.products, lines, {
            productId: previewProductId,
            variantId: previewVariantId,
            mode,
          })
        : lines;
    return visible.flatMap((line) => {
      const product = state.products.find((item) => item.id === line.productId && !item.archived);
      const variant = product?.variants.find((item) => item.id === line.variantId);
      return product && variant ? [{ product, variant }] : [];
    });
  }, [lines, state.products, previewProductId, previewVariantId, mode]);
  const mannequin = useMemo(
    () => ({
      body: manualBody,
      garments,
      shape,
      skin,
      tint,
      sampleSkirt,
    }),
    [manualBody, garments, shape, skin, tint, sampleSkirt],
  );
  const compareLook = customer.looks.find((x) => x.id === compare);
  const change = (next: Line) => {
    setSampleSkirt(false);
    setLines((items) => addToLook(products, items, next));
  };
  function selectProduct(id: string) {
    setSelected(id);
    setSampleSkirt(false);
    const next = catalog.find(({ product }) => product.id === id);
    const previous = lines.find((line) => line.productId === id);
    const option =
      next &&
      fittingVariant(next.variants, previous?.variantId, recommend(next.product, body)?.variant.id);
    setChosen(option ? { productId: id, variantId: option.variant.id } : undefined);
  }
  function switchToManual() {
    setWithPhoto(false);
    setFront(undefined);
    setPhotoBody(undefined);
  }
  const locationParams = new URLSearchParams({ look: encodeLines(lines), date });
  const stock = fittingStock(state, date);
  const allAvailable = lines.every((line) => stock(line) > 0);
  const options = withPhoto
    ? catalog
    : catalog.filter(({ product, available }) => available || product.id === current?.id);
  const sizes = [
    ...new Set(
      products.flatMap((product) =>
        !category || product.category === category ? product.variants.map((item) => item.size) : [],
      ),
    ),
  ];
  const availability = units
    ? units + (units === 1 ? ' unidad disponible' : ' unidades disponibles')
    : 'Sin disponibilidad';
  return (
    <div className="container content-page fitting-page">
      <PageHeading
        eyebrow="ATTIRA VIRTUAL FITTING"
        title="Probador virtual"
        summary="Ajusta tus medidas y prueba prendas."
      />
      <div className="fitting-method" role="group" aria-label="Método del probador">
        <button
          type="button"
          className="button outline"
          aria-pressed={!withPhoto}
          onClick={switchToManual}
        >
          <Ruler size={17} aria-hidden="true" /> Medidas manuales
        </button>
        <button
          type="button"
          className="button outline"
          aria-pressed={withPhoto}
          onClick={() => setWithPhoto(true)}
        >
          <Camera size={17} aria-hidden="true" /> Probar con mi foto
        </button>
      </div>
      <div className={'fitting-grid' + (withPhoto ? ' fitting-grid-photo' : '')}>
        <section className="panel fitting-controls">
          {withPhoto ? (
            <PhotoFitting
              front={front}
              onFront={setFront}
              confirmed={photoBody !== undefined}
              onReview={setPhotoBody}
              initialPreference={manualBody?.preference ?? 'Regular'}
              onManual={switchToManual}
            />
          ) : (
            <>
              <div className="mannequin-bases" role="group" aria-label="Base del maniquí">
                <button type="button" aria-pressed={shape === 'soft'} onClick={() => setShape('soft')}>
                  Femenina
                </button>
                <button
                  type="button"
                  aria-pressed={shape === 'straight'}
                  onClick={() => setShape('straight')}
                >
                  Masculina
                </button>
              </div>
              <MeasuresForm
                body={manualBody}
                onChange={setManualBody}
                compact
                preview={mannequinDefaults(manualBody?.measures, shape)}
              />
              <div className="divider" />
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
            </>
          )}
        </section>
        <section
          className={'avatar-panel' + (withPhoto ? '' : ' mannequin-panel')}
          id="vista-probador"
          tabIndex={-1}
          aria-label="Vista del avatar"
        >
          {withPhoto ? (
            <>
              <p className="eyebrow">PROBADOR FOTOGRÁFICO</p>
              {front?.portrait ? (
                <>
                  <PhotographicPreview portrait={front.portrait} product={current} />
                  {current && variant && (
                    <div className="fitting-preview-product">
                      {current.image && <ProductImage product={current} />}
                      <div>
                        <strong>
                          {current.name} · {variant.size}
                        </strong>
                        <small>
                          {modeLabel(mode)} · {availability}
                        </small>
                        {rec && <small>Talla recomendada {rec.variant.size}</small>}
                      </div>
                    </div>
                  )}
                  <p>Comprueba el ajuste y la caída de la prenda en el showroom.</p>
                </>
              ) : (
                <p>Adjunta una foto frontal para probar las prendas del catálogo.</p>
              )}
            </>
          ) : (
            <MannequinPreview
              options={mannequin}
              onSampleSkirt={() => setSampleSkirt((visible) => !visible)}
            />
          )}
        </section>
        <section className="panel fitting-controls">
          <h2>Arma tu look</h2>
          <div className="form-grid">
            <label>
              Categoría
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.currentTarget.value);
                  setSize('');
                }}
              >
                <option value="">Todas</option>
                {categories.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Filtrar por talla
              <select value={size} onChange={(event) => setSize(event.currentTarget.value)}>
                <option value="">Todas</option>
                {sizes.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>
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
                aria-invalid={date < today() || undefined}
                onChange={(e) => setDate(e.currentTarget.value || today())}
              />
            </label>
          </div>
          {date < today() && (
            <p role="alert" className="field-error small">
              Elige la fecha de hoy o una fecha futura.
            </p>
          )}
          <label>
            Prenda o accesorio
            <select
              value={current?.id ?? ''}
              disabled={!options.length}
              onChange={(event) => selectProduct(event.currentTarget.value)}
            >
              <option value="" disabled>
                Elige una prenda
              </option>
              {options.map(({ product, available }) => (
                <option value={product.id} key={product.id}>
                  {product.name}
                  {available ? '' : ' · Sin disponibilidad'}
                </option>
              ))}
            </select>
          </label>
          {!options.some(({ available }) => available) && (
            <p className="muted small" role="status">
              No hay prendas disponibles con estos filtros.
            </p>
          )}
          {current && variant && activeLine && (
            <>
              <label>
                Talla
                <select
                  value={variant.id}
                  onChange={(event) => {
                    const variantId = event.currentTarget.value;
                    setChosen({ productId: current.id, variantId });
                    setSampleSkirt(false);
                  }}
                >
                  {variants.map(({ variant, units }) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.size}
                      {units ? '' : ' · Sin disponibilidad'}
                    </option>
                  ))}
                </select>
              </label>
              <p className={'availability' + (units ? ' positive' : '')} role="status">
                <span /> {availability} · {modeLabel(mode)} · {dayLabel(date)}
              </p>
              <div className="inline-actions">
                <button
                  className="button primary"
                  type="button"
                  onClick={() => {
                    change(activeLine);
                    setChosen(undefined);
                  }}
                  disabled={!units}
                >
                  Añadir al look
                </button>
                {front && (
                  <a className="text-link fitting-preview-link" href="#vista-probador">
                    Ver la prenda en mi figura
                  </a>
                )}
              </div>
              <FittingReport
                product={current}
                variant={variant}
                body={body}
                recommendation={rec}
                withPhoto={withPhoto}
              />
            </>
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
                  setSelected('');
                  setChosen(undefined);
                  setSampleSkirt(false);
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
                        · {stock(line) ? 'Disponible' : 'Sin disponibilidad'}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={'Quitar ' + p?.name}
                      onClick={() => {
                        setLines((x) => x.filter((y) => y.productId !== line.productId));
                        if (selected === line.productId) {
                          setSelected('');
                          setChosen(undefined);
                        }
                      }}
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
                    setSelected(compareLook.lines[0]?.productId ?? '');
                    setChosen(undefined);
                    setSampleSkirt(false);
                    if (compareLook.lines[0]) setMode(compareLook.lines[0].mode);
                    setCategory('');
                    setSize('');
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
