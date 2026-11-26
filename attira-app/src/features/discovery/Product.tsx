import { useRef, useState } from 'react';
import { CalendarDays, ScanLine, ShieldCheck, ShoppingBag } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { addLines, useApp } from '../../app/store';
import {
  Empty,
  FavoriteButton,
  ProductCard,
  ProductImage,
  useCustomerAction,
} from '../../components/ui';
import {
  availableUnits,
  dayLabel,
  modeLabel,
  money,
  rangeFor,
  recommend,
  today,
  zoneNames,
} from '../../domain/rules';
import type { Mode, Product as Model, Zone } from '../../domain/types';
import { encodeLines } from '../fitting/Fitting';

export default function Product() {
  const { slug } = useParams();
  const { state } = useApp();
  const product = state.products.find((x) => x.id === slug && !x.archived);
  return product ? (
    <ProductDetail key={product.id} product={product} />
  ) : (
    <div className="container content-page">
      <Empty title="Esta prenda ya no está en el catálogo">
        <Link to="/catalogo" className="button primary">
          Ver colección
        </Link>
      </Empty>
    </div>
  );
}
function ProductDetail({ product }: { product: Model }) {
  const { state, customer, run } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const check = useCustomerAction();
  const rec = recommend(product, customer.body);
  const photo = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState(rec?.variant.id ?? product.variants[0]?.id ?? '');
  const [mode, setMode] = useState<Mode>(
    (params.get('mode') === 'buy' && product.prices.buy !== undefined) ||
      product.prices.rent === undefined
      ? 'buy'
      : 'rent',
  );
  const [date, setDate] = useState(params.get('date') ?? today());
  const variant = product.variants.find((x) => x.id === size);
  const line = { productId: product.id, variantId: size, mode };
  const units = availableUnits(state, line, rangeFor(date));
  const price = product.prices[mode];
  const unitStates = [
    ...new Set(
      state.units
        .filter((x) => x.productId === product.id && x.variantId === size && x.mode === mode)
        .map((x) => x.state),
    ),
  ];
  const query = new URLSearchParams({ p: product.id, v: size, mode, date });
  return (
    <div className="container content-page">
      <nav className="breadcrumb" aria-label="Ruta actual">
        <Link to="/">Inicio</Link> / <Link to="/catalogo">Colección</Link> / <span>{product.name}</span>
      </nav>
      <div className="product-detail">
        <div>
          <div className="detail-image">
            <ProductImage product={product} eager />
            <FavoriteButton product={product} />
          </div>
          {product.image && (
            <button type="button" className="link-button" onClick={() => photo.current?.showModal()}>
              Ver fotografía completa
            </button>
          )}
          <dialog className="photo-dialog" aria-label={'Fotografía de ' + product.name} ref={photo}>
            <ProductImage product={product} />
            <form method="dialog">
              <button className="button outline">Cerrar fotografía</button>
            </form>
          </dialog>
        </div>
        <section className="detail-info">
          <p className="eyebrow">
            {product.tier.toUpperCase()} · {product.category.toUpperCase()}
          </p>
          <h1>{product.name}</h1>
          <p className="detail-description">{product.description}</p>
          <dl className="specs">
            <div>
              <dt>Color</dt>
              <dd>
                <span className="swatch" style={{ backgroundColor: product.hex }} />
                {product.color}
              </dd>
            </div>
            <div>
              <dt>Material</dt>
              <dd>{product.material}</dd>
            </div>
            <div>
              <dt>Estilo</dt>
              <dd>{product.style}</dd>
            </div>
            <div>
              <dt>Código</dt>
              <dd>{size.toUpperCase()}</dd>
            </div>
          </dl>
          <div className="choice-row">
            {(['rent', 'buy'] as const)
              .filter((m) => product.prices[m] !== undefined)
              .map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                  <span>{modeLabel(m)}</span>
                  <strong>{money(product.prices[m]!)}</strong>
                </button>
              ))}
          </div>
          <div className="form-grid">
            <label>
              Talla
              <select value={size} onChange={(e) => setSize(e.currentTarget.value)}>
                {product.variants.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.size}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fecha del evento
              <input
                type="date"
                min={today()}
                value={date}
                onChange={(e) => setDate(e.currentTarget.value || today())}
              />
            </label>
          </div>
          {rec && (
            <p className="small">
              Talla orientativa <strong>{rec.variant.size}</strong> · ajusta según tu preferencia en el
              probador.
            </p>
          )}
          <p className={'availability ' + (units.length ? 'positive' : '')} aria-live="polite">
            <span />
            {units.length
              ? units.length + ' ' + (units.length === 1 ? 'unidad disponible' : 'unidades disponibles')
              : 'Sin unidades para esta selección'}
            {mode === 'rent' ? ' · ' + dayLabel(date) : ''}
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="button primary"
              disabled={!units.length || price === undefined}
              onClick={() =>
                check(() => {
                  void run((s, a) => addLines(s, a, [line]), 'Prenda añadida.').then((ok) => {
                    if (ok) navigate('/carrito?date=' + date);
                  });
                })
              }
            >
              <ShoppingBag size={17} />
              {mode === 'rent' ? 'Añadir para reservar' : 'Añadir para comprar'}
            </button>
            <Link to={'/probador-virtual?' + query.toString()} className="button outline">
              <ScanLine size={17} /> Ver en el probador
            </Link>
          </div>
          <Link
            to={'/citas?' + new URLSearchParams({ look: encodeLines([line]), date }).toString()}
            className="text-link"
          >
            <CalendarDays size={17} /> Agendar prueba presencial
          </Link>
          <details>
            <summary>Medidas de prenda y ocasiones</summary>
            <p>{product.occasions.join(' · ')}</p>
            <ul className="simple-list">
              {Object.entries(variant?.measures ?? {}).map(([key, n]) => (
                <li key={key}>
                  {zoneNames[key as Zone]} <strong>{n} cm</strong>
                </li>
              ))}
            </ul>
          </details>
          <details>
            <summary>
              <ShieldCheck size={17} /> Calidad y condiciones
            </summary>
            <p>
              Estado operativo de esta talla: {unitStates.join(', ') || 'sin unidades'}. Las unidades de
              alquiler requieren aprobación de ATTIRA Care.
            </p>
            <Link to="/attira-care">Conoce el proceso</Link> ·{' '}
            <Link to="/terminos">Condiciones demo</Link>
          </details>
        </section>
      </div>
      <section className="related">
        <h2>Completa el look</h2>
        <div className="product-grid">
          {state.products
            .filter(
              (x) =>
                x.id !== product.id &&
                !x.archived &&
                (x.category === 'Accesorios' || product.category === 'Accesorios'),
            )
            .slice(0, 4)
            .map((x) => (
              <ProductCard key={x.id} product={x} mode={mode} date={date} />
            ))}
        </div>
      </section>
    </div>
  );
}
