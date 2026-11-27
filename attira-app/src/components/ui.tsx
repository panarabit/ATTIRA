import type { ReactNode } from 'react';
import { Eye, Heart, ImageOff } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../app/store';
import { money, priceOf, modeLabel } from '../domain/rules';
import type { Mode, Product } from '../domain/types';
import { owns } from '../domain/operations';

export function Logo({ dark = false, lockup = false }: { dark?: boolean; lockup?: boolean }) {
  const tone = dark ? 'borgona' : 'marfil';
  return (
    <Link to="/" className={'brand' + (lockup ? ' brand-lockup' : '')} aria-label="ATTIRA, inicio">
      {lockup ? (
        <img src={'/brand/logo-' + tone + '.png'} width="54" height="76" alt="" />
      ) : (
        <>
          <img
            className="brand-arch"
            src={'/brand/arco-' + tone + '.png'}
            width="36"
            height="35"
            alt=""
          />
          <img
            className="brand-wordmark"
            src={'/brand/wordmark-' + tone + '.png'}
            width="104"
            height="19"
            alt=""
          />
        </>
      )}
    </Link>
  );
}
export function PageHeading({
  eyebrow,
  title,
  summary,
  children,
}: {
  eyebrow?: string;
  title: string;
  summary?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-heading">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {summary && <p>{summary}</p>}
      {children}
    </header>
  );
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
export function useCustomerAction() {
  const { account } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  return (callback: () => void) => {
    if (account.role === 'customer') callback();
    else navigate('/login', { state: { returnTo: location.pathname + location.search } });
  };
}
export function FavoriteButton({ product }: { product: Product }) {
  const { customer, run } = useApp();
  const check = useCustomerAction();
  const saved = customer.favorites.some((x) => x.productId === product.id);
  return (
    <button
      type="button"
      className="icon-button favorite"
      aria-pressed={saved}
      aria-label={(saved ? 'Quitar de favoritos: ' : 'Guardar en favoritos: ') + product.name}
      onClick={() =>
        check(() => {
          void run(
            (s, a) => {
              owns(a, a.id);
              const c = s.customers[a.id]!;
              const existing = c.favorites.some((x) => x.productId === product.id);
              c.favorites = existing
                ? c.favorites.filter((x) => x.productId !== product.id)
                : [...c.favorites, { productId: product.id, group: 'Mis favoritos' }];
            },
            saved ? 'Prenda retirada de favoritos.' : 'Prenda guardada.',
          );
        })
      }
    >
      <Heart size={18} fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
}
export function ProductImage({ product, eager = false }: { product: Product; eager?: boolean }) {
  return product.image ? (
    <img
      src={product.image}
      alt={product.name + ' · ' + product.color}
      className={product.image.startsWith('/images/catalog/') ? 'catalog-cutout' : undefined}
      loading={eager ? 'eager' : 'lazy'}
    />
  ) : (
    <span className="image-placeholder">
      <ImageOff size={26} /> Sin fotografía
    </span>
  );
}
export function ProductCard({ product, mode, date }: { product: Product; mode?: Mode; date?: string }) {
  const price = priceOf(product, mode);
  const query = new URLSearchParams();
  if (mode) query.set('mode', mode);
  if (date) query.set('date', date);
  const href = '/producto/' + product.id + (query.size ? '?' + query.toString() : '');
  return (
    <article className="product-card">
      <div className="product-picture">
        <Link to={href} tabIndex={-1} aria-hidden="true">
          <ProductImage product={product} />
        </Link>
        <span className="tier">{product.tier}</span>
        <FavoriteButton product={product} />
      </div>
      <div className="product-caption">
        <div>
          <p className="product-category">
            {product.subcategory} · {product.color}
          </p>
          <h3>
            <Link to={href}>{product.name}</Link>
          </h3>
          <p className="product-price">
            {price !== undefined ? money(price) : 'Sin precio'}
            {price !== undefined && (
              <small>
                {' '}
                / {modeLabel(mode ?? (product.prices.rent !== undefined ? 'rent' : 'buy')).toLowerCase()}
              </small>
            )}
          </p>
        </div>
        <Link to={href} className="product-open" aria-label={'Ver ' + product.name}>
          <Eye size={17} />
        </Link>
      </div>
    </article>
  );
}
