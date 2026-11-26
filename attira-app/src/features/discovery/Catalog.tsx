import { useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ProductCard, PageHeading, Empty } from '../../components/ui';
import { useApp } from '../../app/store';
import {
  availableUnits,
  categories,
  normalize,
  occasions,
  priceOf,
  rangeFor,
  recommend,
  tiers,
  today,
} from '../../domain/rules';
import type { Mode } from '../../domain/types';

export default function Catalog() {
  const { state, customer } = useApp();
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(12);
  const fixedCategory: Record<string, string> = {
    '/mujer': 'Mujer',
    '/hombre': 'Hombre',
    '/accesorios': 'Accesorios',
  };
  const read = (key: string) => params.get(key) ?? '';
  const modeValue = params.has('mode')
    ? read('mode')
    : pathname === '/alquiler'
      ? 'rent'
      : pathname === '/compra'
        ? 'buy'
        : '';
  const mode = modeValue === 'rent' || modeValue === 'buy' ? modeValue : undefined;
  const category = read('category') || fixedCategory[pathname] || '';
  const date = read('date');
  const products = state.products.filter((x) => !x.archived);
  const update = (key: string, value: string) => {
    setLimit(12);
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const options = (key: 'color' | 'material' | 'style' | 'subcategory') =>
    [...new Set(products.map((p) => p[key]))].sort();
  const filterKeys = ['subcategory', 'color', 'material', 'style', 'tier'] as const;
  const result = products.filter((product) => {
    const unitPrice = priceOf(product, mode);
    const allowedModes: Mode[] = mode ? [mode] : ['rent', 'buy'];
    const fitting = read('fit') ? recommend(product, customer.body) : undefined;
    return (
      (!category || category === product.category) &&
      (!read('q') ||
        normalize(
          [product.name, product.description, product.color, product.subcategory].join(' '),
        ).includes(normalize(read('q')))) &&
      (!read('occasion') || product.occasions.includes(read('occasion'))) &&
      filterKeys.every((key) => !read(key) || read(key) === product[key]) &&
      (!mode || product.prices[mode] !== undefined) &&
      (!read('min') || (unitPrice ?? -1) >= Number(read('min')) * 100) &&
      (!read('max') || (unitPrice ?? Infinity) <= Number(read('max')) * 100) &&
      (!read('fit') ||
        (!!fitting &&
          fitting.penalty === 0 &&
          (!read('size') || fitting.variant.size === read('size')))) &&
      product.variants.some(
        (variant) =>
          (!read('size') || variant.size === read('size')) &&
          (!date ||
            allowedModes.some(
              (m) =>
                availableUnits(
                  state,
                  { productId: product.id, variantId: variant.id, mode: m },
                  rangeFor(date),
                ).length > 0,
            )),
      )
    );
  });
  if (read('sort') === 'asc' || read('sort') === 'desc')
    result.sort(
      (a, b) => ((priceOf(a, mode) ?? 0) - (priceOf(b, mode) ?? 0)) * (read('sort') === 'asc' ? 1 : -1),
    );
  const select = (name: string, label: string, values: string[]) => (
    <label key={name}>
      {label}
      <select value={read(name)} onChange={(e) => update(name, e.currentTarget.value)}>
        <option value="">Todas</option>
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
  const title =
    category ||
    (pathname === '/alquiler'
      ? 'Alquiler de vestimenta'
      : pathname === '/compra'
        ? 'Compra de vestimenta'
        : pathname === '/colecciones'
          ? 'Niveles de colección'
          : pathname === '/eventos'
            ? 'Vestimenta por ocasión'
            : 'Explora la colección');
  return (
    <div className="container content-page">
      <PageHeading
        eyebrow="COLECCIÓN ATTIRA"
        title={title}
        summary="Encuentra vestimenta formal, semiformal y accesorios para tu evento."
      />
      <div className="chips catalog-tabs">
        {[
          ['/catalogo', 'Todas'],
          ['/mujer', 'Mujer'],
          ['/hombre', 'Hombre'],
          ['/accesorios', 'Accesorios'],
        ].map(([href, label]) => (
          <Link
            key={label}
            to={href!}
            className={category === label || (!category && label === 'Todas') ? 'selected' : ''}
          >
            {label}
          </Link>
        ))}
      </div>
      {pathname === '/colecciones' && (
        <div className="chips" aria-label="Niveles de colección">
          {tiers.map((tier) => (
            <button
              key={tier}
              type="button"
              aria-pressed={read('tier') === tier}
              onClick={() => update('tier', read('tier') === tier ? '' : tier)}
            >
              {tier}
            </button>
          ))}
        </div>
      )}
      <div className="filter-bar">
        <label className="search-field">
          <Search size={18} />
          <input
            aria-label="Buscar en el catálogo"
            placeholder="Buscar una prenda, color o material"
            value={read('q')}
            onChange={(e) => update('q', e.currentTarget.value)}
          />
        </label>
        {select('occasion', 'Ocasión', occasions)}
        <label>
          Fecha
          <input
            type="date"
            min={today()}
            value={date}
            onChange={(e) => update('date', e.currentTarget.value)}
          />
        </label>
        <label>
          Modalidad
          <select
            value={mode ?? ''}
            onChange={(e) => {
              const value = e.currentTarget.value;
              const next = new URLSearchParams(params);
              next.set('mode', value);
              setLimit(12);
              setParams(next, { replace: true });
            }}
          >
            <option value="">Ambas</option>
            <option value="rent">Alquiler</option>
            <option value="buy">Compra</option>
          </select>
        </label>
        <button
          className="button outline"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((x) => !x)}
        >
          <SlidersHorizontal size={16} /> Filtros
        </button>
      </div>
      {expanded && (
        <div className="filter-bar extra-filters">
          {!fixedCategory[pathname] && select('category', 'Categoría', categories)}
          {select('subcategory', 'Tipo de prenda', options('subcategory'))}
          {select('color', 'Color', options('color'))}
          {select('style', 'Estilo', options('style'))}
          {select('material', 'Material', options('material'))}
          {select('size', 'Talla', ['S', 'M', 'L', 'XL', 'Única'])}
          {select('tier', 'Colección', [...tiers])}
          <label>
            Precio mín. RD$
            <input
              type="number"
              min="0"
              value={read('min')}
              onChange={(e) => update('min', e.currentTarget.value)}
            />
          </label>
          <label>
            Precio máx. RD$
            <input
              type="number"
              min="0"
              value={read('max')}
              onChange={(e) => update('max', e.currentTarget.value)}
            />
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={!!read('fit')}
              disabled={!customer.body}
              onChange={(e) => update('fit', e.currentTarget.checked ? '1' : '')}
            />{' '}
            Compatibles con mis medidas
          </label>
          {!customer.body && <Link to="/mi-cuenta/medidas">Guardar mis medidas</Link>}
        </div>
      )}
      <div className="results-bar">
        <p aria-live="polite">
          {result.length} {result.length === 1 ? 'modelo' : 'modelos'}{' '}
          {date ? '· disponibilidad para la fecha seleccionada' : ''}
        </p>
        <label>
          Ordenar
          <select value={read('sort')} onChange={(e) => update('sort', e.currentTarget.value)}>
            <option value="">Destacados</option>
            <option value="asc">Menor precio</option>
            <option value="desc">Mayor precio</option>
          </select>
        </label>
        {params.size > 0 && (
          <button className="link-button" type="button" onClick={() => setParams({})}>
            Limpiar filtros
          </button>
        )}
      </div>
      {result.length ? (
        <div className="product-grid">
          {result.slice(0, limit).map((product) => (
            <ProductCard key={product.id} product={product} mode={mode} date={date} />
          ))}
        </div>
      ) : (
        <Empty title="No encontramos prendas para esta selección">
          <p>Ajusta los filtros para descubrir más opciones.</p>
          <button className="button outline" type="button" onClick={() => setParams({})}>
            Limpiar filtros
          </button>
        </Empty>
      )}
      {result.length > limit && (
        <div className="center-actions">
          <button className="button outline" type="button" onClick={() => setLimit((x) => x + 12)}>
            Mostrar más prendas
          </button>
        </div>
      )}
    </div>
  );
}
