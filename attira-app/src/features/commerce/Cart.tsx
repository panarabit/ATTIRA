import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, ShoppingBag, Trash2 } from 'lucide-react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../app/store';
import { Empty, Logo, PageHeading, ProductImage } from '../../components/ui';
import {
  availableUnits,
  dayLabel,
  modeLabel,
  money,
  sameLine,
  shiftDay,
  today,
  totalFor,
  validDate,
} from '../../domain/rules';
import { confirmOrder, owns, uniqueId } from '../../domain/operations';
import type { Order } from '../../domain/types';

export default function Cart({ checkout = false }: { checkout?: boolean }) {
  const { customer, state, account, run } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qDate = params.get('date') ?? '';
  const initialDate = validDate(qDate) && qDate >= today() ? qDate : shiftDay(today(), 3);
  const [eventDate, setEventDate] = useState(initialDate);
  const [from, setFrom] = useState(initialDate);
  const [to, setTo] = useState(shiftDay(initialDate, 1));
  const [delivery, setDelivery] = useState<Order['delivery']>('Showroom');
  const [address, setAddress] = useState(customer.address ?? '');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const paying = useRef(false);
  const id = useRef<string>(uniqueId('AT'));
  const rentals = customer.cart.some((x) => x.mode === 'rent');
  const total = totalFor(state, customer.cart);
  const out = customer.cart.some(
    (line) =>
      !availableUnits(state, line, line.mode === 'rent' ? { from, to } : { from: today(), to: today() })
        .length,
  );
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (paying.current) return;
    paying.current = true;
    setBusy(true);
    void run(
      (model, actor) =>
        confirmOrder(model, actor, {
          id: id.current,
          lines: customer.cart,
          from,
          to,
          eventDate,
          address,
          delivery,
          accepted,
        }),
      'Operación de demostración confirmada.',
    ).then((order) => {
      if (order) navigate('/confirmacion?id=' + order.id, { replace: true });
      else {
        paying.current = false;
        setBusy(false);
      }
    });
  }
  if (account.role !== 'customer' && checkout)
    return (
      <Navigate
        to="/login"
        state={{ returnTo: '/checkout' + (params.size ? '?' + params.toString() : '') }}
        replace
      />
    );
  return (
    <div className="container content-page">
      <PageHeading
        eyebrow="TU SELECCIÓN"
        title={checkout ? 'Confirmar selección' : 'Tu carrito'}
        summary={
          checkout
            ? 'Revisa las fechas, la talla y la modalidad antes de confirmar.'
            : 'Revisa las prendas que quieres alquilar o comprar.'
        }
      />
      {!customer.cart.length ? (
        <Empty title="Tu carrito está vacío">
          <p>Empieza por la colección o arma un conjunto en el probador.</p>
          <Link className="button primary" to="/catalogo">
            Explorar colección
          </Link>
        </Empty>
      ) : (
        <div className="split-layout">
          <section className="stack">
            {customer.cart.map((line) => {
              const p = state.products.find((x) => x.id === line.productId);
              const v = p?.variants.find((x) => x.id === line.variantId);
              return (
                <article className="cart-row panel" key={line.productId + line.variantId + line.mode}>
                  <Link className="small-product" to={'/producto/' + line.productId}>
                    {p && <ProductImage product={p} />}
                  </Link>
                  <div>
                    <h2>{p?.name ?? 'Prenda retirada'}</h2>
                    <p>
                      {v?.size ?? '—'} · {modeLabel(line.mode)}
                    </p>
                    <p className="muted small">
                      {availableUnits(
                        state,
                        line,
                        line.mode === 'rent' ? { from, to } : { from: today(), to: today() },
                      ).length
                        ? 'Disponible'
                        : 'Sin disponibilidad para esta selección'}
                    </p>
                  </div>
                  <strong>{money(p?.prices[line.mode] ?? 0)}</strong>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={'Quitar ' + (p?.name ?? 'prenda')}
                    onClick={() => {
                      void run((s, a) => {
                        owns(a, a.id);
                        s.customers[a.id]!.cart = s.customers[a.id]!.cart.filter(
                          (x) => !sameLine(x, line),
                        );
                      });
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </article>
              );
            })}
            <Link className="text-link" to="/catalogo">
              Seguir explorando
            </Link>
          </section>
          <form
            className="panel form-stack"
            onSubmit={
              checkout
                ? submit
                : (event) => {
                    event.preventDefault();
                    navigate('/checkout?' + new URLSearchParams({ date: eventDate }));
                  }
            }
          >
            <h2>{checkout ? 'Datos de la operación' : 'Resumen'}</h2>
            {checkout && rentals && (
              <>
                <div className="subheading">
                  <CalendarDays size={18} />
                  <h3>Período de alquiler</h3>
                </div>
                <label>
                  Fecha del evento
                  <input
                    required
                    type="date"
                    min={today()}
                    value={eventDate}
                    onChange={(e) => setEventDate(e.currentTarget.value)}
                  />
                </label>
                <div className="form-grid">
                  <label>
                    Desde
                    <input
                      required
                      type="date"
                      min={today()}
                      max={eventDate || undefined}
                      value={from}
                      onChange={(e) => setFrom(e.currentTarget.value)}
                    />
                  </label>
                  <label>
                    Hasta
                    <input
                      required
                      type="date"
                      min={eventDate || today()}
                      value={to}
                      onChange={(e) => setTo(e.currentTarget.value)}
                    />
                  </label>
                </div>
                <p className="muted small">
                  El período incluye el día del evento. El sistema reserva margen operativo antes y
                  después.
                </p>
              </>
            )}
            {!checkout && rentals && (
              <label>
                Fecha del evento
                <input
                  type="date"
                  required
                  min={today()}
                  value={eventDate}
                  onChange={(e) => {
                    const date = e.currentTarget.value;
                    setEventDate(date);
                    if (validDate(date)) {
                      setFrom(date);
                      setTo(shiftDay(date, 1));
                    }
                  }}
                />
              </label>
            )}
            {checkout && (
              <>
                <label>
                  Entrega
                  <select
                    value={delivery}
                    onChange={(e) => setDelivery(e.currentTarget.value as Order['delivery'])}
                  >
                    <option>Showroom</option>
                    <option>Delivery</option>
                  </select>
                </label>
                {delivery === 'Delivery' && (
                  <label>
                    Dirección de ejemplo
                    <input
                      required
                      maxLength={160}
                      value={address}
                      onChange={(e) => setAddress(e.currentTarget.value)}
                      placeholder="Calle de ejemplo, Gran Santo Domingo"
                    />
                  </label>
                )}
                <label>
                  Método de pago
                  <input readOnly value="Pago simulado · sin cargos" />
                </label>
              </>
            )}
            <dl className="totals">
              {(['rent', 'buy'] as const).map(
                (m) =>
                  customer.cart.some((l) => l.mode === m) && (
                    <div key={m}>
                      <dt>{modeLabel(m)}</dt>
                      <dd>
                        {money(
                          totalFor(
                            state,
                            customer.cart.filter((l) => l.mode === m),
                          ),
                        )}
                      </dd>
                    </div>
                  ),
              )}
              <div>
                <dt>Total ilustrativo</dt>
                <dd>{money(total)}</dd>
              </div>
            </dl>
            {out && (
              <p className="field-error" role="status">
                Revisa la disponibilidad de las prendas.
              </p>
            )}
            {checkout && (
              <div>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.currentTarget.checked)}
                    required
                  />{' '}
                  Acepto las condiciones de demostración.
                </label>
                <Link to="/terminos" target="_blank" rel="noopener">
                  Leer condiciones
                </Link>
              </div>
            )}
            <button type="submit" className="button primary" disabled={busy || (checkout && out)}>
              <ShoppingBag size={17} />
              {busy
                ? 'Confirmando…'
                : checkout
                  ? 'Confirmar con pago simulado'
                  : 'Continuar a confirmar'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
export function Confirmation() {
  const [params] = useSearchParams();
  const { state, account } = useApp();
  const order =
    account.role === 'customer'
      ? state.orders.find((x) => x.id === params.get('id') && x.owner === account.id)
      : undefined;
  return (
    <div className="container content-page slim">
      <Logo lockup />
      <PageHeading
        eyebrow="OPERACIÓN DE DEMOSTRACIÓN"
        title={order ? 'Selección confirmada' : 'Consulta tu operación'}
      />
      {order ? (
        <section className="panel form-stack">
          <h2>{order.id}</h2>
          <p>
            {order.lines.length} prendas · {order.delivery} · {money(order.total)}
          </p>
          <p>
            {order.eventDate ? 'Evento del ' + dayLabel(order.eventDate) + ' · ' : ''}
            {order.state}
          </p>
          <p>El pago fue simulado y tu selección está registrada en este navegador.</p>
          <Link to="/mi-cuenta/pedidos" className="button primary">
            Ver mis pedidos
          </Link>
        </section>
      ) : (
        <Empty title="No hay una confirmación disponible">
          <Link to="/mi-cuenta/pedidos" className="button outline">
            Consultar mis pedidos
          </Link>
        </Empty>
      )}
    </div>
  );
}
