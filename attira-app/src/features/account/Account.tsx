import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, Heart, LogOut, ScanLine } from 'lucide-react';
import { Link, Navigate, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { demoAdminLogin, resolvePostLoginDestination, sanitizeReturnTo } from '../../app/auth';
import { returnToKey, useApp } from '../../app/store';
import { Empty, Logo, PageHeading, ProductCard } from '../../components/ui';
import { accounts } from '../../data/demo';
import { customerPasswordMaximum, customerPasswordMinimum } from '../../data/repository';
import { dayLabel, money, today, totalFor } from '../../domain/rules';
import { owns, requestAlteration } from '../../domain/operations';
import type { Account, Body, Mode } from '../../domain/types';
import { MeasuresForm } from '../fitting/Measures';
import { encodeLines } from '../fitting/Fitting';

export function Login() {
  const { state } = useLocation();
  const nav = useNavigate();
  const { signIn, signInWithCredentials, registerCustomer, signOut, account, reset, notify } = useApp();
  const stateReturnTo = sanitizeReturnTo((state as { returnTo?: unknown } | null)?.returnTo);
  const [registering, setRegistering] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (stateReturnTo) sessionStorage.setItem(returnToKey, stateReturnTo);
  }, [stateReturnTo]);

  const pendingDestination = stateReturnTo ?? sanitizeReturnTo(sessionStorage.getItem(returnToKey));

  function openAccount(target: Account) {
    sessionStorage.removeItem(returnToKey);
    nav(resolvePostLoginDestination(target, pendingDestination), { replace: true });
  }

  async function submitAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') ?? '');
    setPending(true);
    setError('');
    try {
      const target = registering
        ? await registerCustomer({
            name: String(data.get('name') ?? ''),
            email: String(data.get('email') ?? ''),
            password,
          })
        : await signInWithCredentials(String(data.get('identifier') ?? ''), password);
      openAccount(target);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo abrir la sesión.');
    } finally {
      setPending(false);
    }
  }

  const quickAccounts = accounts.filter((item) =>
    ['demo-ada', 'demo-luis', 'staff-admin', 'staff-stock'].includes(item.id),
  );
  const otherAccounts = accounts.filter(
    (item) => !quickAccounts.includes(item) && item.role !== 'visitor',
  );

  return (
    <div className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <header className="login-card-header">
          <Logo dark />
          <h1 id="login-title">{registering ? 'Crea tu cuenta' : 'Inicia sesión'}</h1>
        </header>

        {account.role !== 'visitor' && (
          <div className="login-active-session">
            <p>
              Sesión activa como <strong>{account.name}</strong>.
            </p>
            <div className="inline-actions">
              <Link className="text-link" to={account.role === 'customer' ? '/catalogo' : '/admin'}>
                {account.role === 'customer' ? 'Ir al catálogo' : 'Ir al panel'}
              </Link>
              <button
                className="link-button"
                type="button"
                onClick={() => {
                  signOut();
                  notify('Sesión finalizada.');
                  nav('/login', { replace: true });
                }}
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        )}

        <form
          key={registering ? 'register' : 'sign-in'}
          className="form-stack login-form"
          onSubmit={(event) => void submitAccess(event)}
        >
          {registering ? (
            <>
              <label>
                Nombre
                <input name="name" autoComplete="name" maxLength={100} required />
              </label>
              <label>
                Correo electrónico
                <input name="email" type="email" autoComplete="email" maxLength={254} required />
              </label>
            </>
          ) : (
            <label>
              Correo o usuario
              <input
                name="identifier"
                autoComplete="username"
                autoCapitalize="none"
                maxLength={254}
                required
              />
            </label>
          )}
          <label>
            {registering ? 'Elige una contraseña' : 'Contraseña'}
            <input
              name="password"
              type="password"
              autoComplete={registering ? 'new-password' : 'current-password'}
              minLength={registering ? customerPasswordMinimum : undefined}
              maxLength={customerPasswordMaximum}
              aria-describedby={registering ? 'registration-password-hint' : undefined}
              required
            />
          </label>
          {registering && (
            <p className="small muted login-password-hint" id="registration-password-hint">
              Al menos {customerPasswordMinimum} caracteres.
            </p>
          )}
          {error && (
            <p role="alert" className="field-error small">
              {error}
            </p>
          )}
          <button type="submit" className="button primary" disabled={pending}>
            {registering
              ? pending
                ? 'Creando cuenta…'
                : 'Registrarme'
              : pending
                ? 'Iniciando sesión…'
                : 'Entrar'}
          </button>
        </form>

        <p className="login-switch small">
          {registering ? '¿Ya tienes una cuenta?' : '¿Primera vez en ATTIRA?'}{' '}
          <button
            className="link-button"
            type="button"
            disabled={pending}
            onClick={() => {
              setError('');
              setRegistering(!registering);
            }}
          >
            {registering ? 'Iniciar sesión' : 'Crear cuenta'}
          </button>
        </p>

        <details className="login-demo small">
          <summary>Modo demostración</summary>
          <div className="login-demo-content">
            <p>
              La cuenta se guarda en este navegador. Para probar la administración, usa{' '}
              <strong>{demoAdminLogin.username}</strong> y <strong>{demoAdminLogin.password}</strong>.
            </p>
            <div className="login-demo-accounts">
              {quickAccounts.map((item) => (
                <button
                  type="button"
                  className="button outline"
                  key={item.id}
                  disabled={pending}
                  onClick={() => openAccount(signIn(item.id))}
                >
                  Entrar como {item.name}
                </button>
              ))}
            </div>
            <details>
              <summary>Otros roles operativos de prueba</summary>
              <div className="inline-actions">
                {otherAccounts.map((item) => (
                  <button
                    type="button"
                    className="button outline"
                    key={item.id}
                    disabled={pending}
                    onClick={() => openAccount(signIn(item.id))}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </details>
            <button
              className="link-button"
              type="button"
              disabled={pending}
              onClick={() => {
                if (
                  window.confirm(
                    '¿Restablecer la demostración y eliminar las cuentas registradas en este navegador?',
                  )
                )
                  void reset();
              }}
            >
              Restablecer datos demo
            </button>
          </div>
        </details>
      </section>
    </div>
  );
}
const accountLinks = [
  ['', 'Resumen'],
  ['medidas', 'Medidas'],
  ['preferencias', 'Preferencias'],
  ['looks', 'Looks'],
  ['pedidos', 'Pedidos'],
  ['alquileres', 'Alquileres'],
  ['reservas', 'Reservas'],
  ['citas', 'Citas'],
  ['ajustes', 'Ajustes'],
  ['configuracion', 'Privacidad'],
];
export default function AccountPage() {
  const { tab } = useParams();
  const location = useLocation();
  const { account } = useApp();
  if (account.role === 'visitor')
    return <Navigate to="/login" state={{ returnTo: location.pathname + location.search }} replace />;
  if (account.role !== 'customer') return <Navigate to="/admin" replace />;
  if (tab === 'citas') return <Navigate to="/citas" replace />;
  return (
    <div className="container content-page">
      <PageHeading
        eyebrow="MI ATTIRA"
        title={account.name}
        summary="Gestiona tus prendas guardadas, medidas, citas y operaciones de demostración."
      />
      <nav className="chips account-nav" aria-label="Mi cuenta">
        {accountLinks.map(([path, label]) => (
          <NavLink key={path} end to={'/mi-cuenta' + (path ? '/' + path : '')}>
            {label}
          </NavLink>
        ))}
      </nav>
      <AccountTab key={account.id + (tab ?? '')} tab={tab ?? ''} />
    </div>
  );
}
function AccountTab({ tab }: { tab: string }) {
  const { state, account, customer, signOut, run, notify } = useApp();
  const nav = useNavigate();
  const [body, setBody] = useState<Body | undefined>(customer.body);
  const [name, setName] = useState(customer.name ?? '');
  const [address, setAddress] = useState(customer.address ?? '');
  const orders = state.orders.filter((x) => x.owner === account.id);
  if (tab === 'medidas')
    return (
      <section className="panel slim">
        <MeasuresForm body={body} onChange={setBody} />
        {customer.body && (
          <button
            type="button"
            className="link-button"
            onClick={() => {
              if (window.confirm('¿Eliminar tus medidas y las copias compartidas en la demostración?'))
                void run((s, a) => {
                  owns(a, a.id);
                  delete s.customers[a.id]!.body;
                  for (const x of s.appointments) if (x.owner === a.id) delete x.sharedMeasures;
                  for (const x of s.alterations) if (x.owner === a.id) delete x.measures;
                  return true;
                }, 'Medidas eliminadas.').then((ok) => {
                  if (ok) {
                    setBody(undefined);
                    nav('/mi-cuenta/configuracion');
                  }
                });
            }}
          >
            Eliminar mis medidas
          </button>
        )}
      </section>
    );
  if (tab === 'looks') return <Looks />;
  if (tab === 'preferencias')
    return (
      <form
        className="panel form-stack slim"
        onSubmit={(e) => {
          e.preventDefault();
          void run((s, a) => {
            owns(a, a.id);
            Object.assign(s.customers[a.id]!, { name: name.trim(), address: address.trim() });
          }, 'Preferencias guardadas.');
        }}
      >
        <h2>Datos de ejemplo</h2>
        <label>
          Nombre visible
          <input value={name} maxLength={70} onChange={(e) => setName(e.currentTarget.value)} />
        </label>
        <label>
          Dirección de ejemplo
          <input value={address} maxLength={160} onChange={(e) => setAddress(e.currentTarget.value)} />
        </label>
        <button type="submit" className="button primary">
          Guardar preferencias
        </button>
      </form>
    );
  if (tab === 'ajustes') return <Alterations />;
  if (['pedidos', 'alquileres', 'reservas'].includes(tab)) {
    const result = orders.filter(
      (x) =>
        tab === 'pedidos' ||
        (x.lines.some((l) => l.mode === 'rent') &&
          (tab === 'alquileres'
            ? ['Entregado', 'Pendiente de devolución', 'Devuelto', 'Completado'].includes(x.state)
            : ['Confirmado', 'En preparación', 'Listo para recoger', 'En camino'].includes(x.state))),
    );
    return !result.length ? (
      <Empty title="Todavía no hay operaciones aquí">
        <Link to="/catalogo" className="button outline">
          Explorar colección
        </Link>
      </Empty>
    ) : (
      <div className="stack">
        {result.map((order) => (
          <article className="panel" key={order.id}>
            <div className="subheading">
              <h2>{order.id}</h2>
              <span className="status-label">{order.state}</span>
            </div>
            <p>
              {order.lines
                .map(
                  (line) => state.products.find((x) => x.id === line.productId)?.name ?? line.productId,
                )
                .join(' · ')}
            </p>
            <p>
              {order.eventDate
                ? 'Evento ' + dayLabel(order.eventDate) + ' · devolución ' + dayLabel(order.to) + ' · '
                : ''}
              {order.delivery} · {money(order.total)}
            </p>
            <p className="muted small">Pago simulado. {order.notes}</p>
            <details>
              <summary>Seguimiento</summary>
              <ul>
                {order.history.map((entry, i) => (
                  <li key={entry + i}>{entry}</li>
                ))}
              </ul>
            </details>
            {!order.changeRequested && !['Cancelado', 'Devuelto'].includes(order.state) && (
              <button
                className="link-button"
                type="button"
                onClick={() => {
                  void run((s, a) => {
                    const target = s.orders.find((x) => x.id === order.id);
                    if (!target) throw Error('Pedido inexistente.');
                    owns(a, target.owner);
                    target.changeRequested = true;
                    target.history.push('Solicitud de cambio o devolución · ' + today());
                  }, 'Solicitud de revisión registrada.');
                }}
              >
                Solicitar cambio o devolución
              </button>
            )}
            {order.changeRequested && <span className="status-label">Solicitud en revisión</span>}
          </article>
        ))}
      </div>
    );
  }
  if (tab === 'configuracion')
    return (
      <section className="panel form-stack slim">
        <h2>Privacidad y sesión</h2>
        <p>
          Las medidas se guardan con tu consentimiento. Puedes descargar tu información o borrar el
          perfil de este navegador.
        </p>
        <Link to="/privacidad">Consultar privacidad</Link>
        <div className="inline-actions">
          <button
            type="button"
            className="button outline"
            onClick={() => {
              const blob = new Blob(
                [
                  JSON.stringify(
                    {
                      profile: { ...customer, email: account.email },
                      orders,
                      appointments: state.appointments.filter((x) => x.owner === account.id),
                      alterations: state.alterations.filter((x) => x.owner === account.id),
                    },
                    null,
                    2,
                  ),
                ],
                { type: 'application/json' },
              );
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = 'attira-datos-demo.json';
              link.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 500);
            }}
          >
            Exportar mis datos
          </button>
          <button
            type="button"
            className="button outline"
            onClick={() => {
              if (
                window.confirm(
                  account.email
                    ? '¿Eliminar tu cuenta y sus datos de este navegador? Los movimientos se conservan de forma anónima.'
                    : '¿Borrar el perfil y las medidas de esta cuenta demo? Se conservan los movimientos operativos anonimizados.',
                )
              )
                void run((s, a) => {
                  owns(a, a.id);
                  if (a.email) delete s.customers[a.id];
                  else s.customers[a.id] = { cart: [], favorites: [], looks: [] };
                  for (const x of s.orders)
                    if (x.owner === a.id) {
                      x.owner = 'anon-' + x.id;
                      x.address = '';
                    }
                  for (const x of s.appointments)
                    if (x.owner === a.id) {
                      x.owner = 'anon-' + x.id;
                      delete x.sharedMeasures;
                    }
                  for (const x of s.alterations)
                    if (x.owner === a.id) {
                      x.owner = 'anon-' + x.id;
                      x.notes = '';
                      delete x.measures;
                    }
                  return true;
                }).then((ok) => {
                  if (ok) {
                    signOut();
                    notify('Datos del perfil eliminados.');
                    nav('/login', { replace: true });
                  }
                });
            }}
          >
            {account.email ? 'Borrar mi cuenta demo' : 'Borrar mi perfil demo'}
          </button>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              signOut();
              notify('Sesión finalizada.');
              nav('/login', { replace: true });
            }}
          >
            Cerrar sesión
          </button>
        </div>
      </section>
    );
  if (tab)
    return (
      <Empty title="Sección no encontrada">
        <Link to="/mi-cuenta">Volver a mi cuenta</Link>
      </Empty>
    );
  return (
    <div className="editorial-panels">
      <article>
        <ScanLine />
        <h2>Tu perfil de medidas</h2>
        <p>
          {customer.body
            ? 'Tienes medidas guardadas.'
            : 'Personaliza el avatar y consulta tallas orientativas.'}
        </p>
        <Link to="/mi-cuenta/medidas" className="text-link">
          Editar medidas
        </Link>
      </article>
      <article>
        <Heart />
        <h2>Tu armario digital</h2>
        <p>
          {customer.favorites.length} favoritos · {customer.looks.length} looks
        </p>
        <Link to="/favoritos" className="text-link">
          Ver mi armario
        </Link>
      </article>
      <article>
        <CalendarDays />
        <h2>Actividad</h2>
        <p>
          {orders.length} pedidos · {state.appointments.filter((x) => x.owner === account.id).length}{' '}
          citas
        </p>
        <Link to="/mi-cuenta/pedidos" className="text-link">
          Ver pedidos
        </Link>
      </article>
      <article>
        <LogOut />
        <h2>Sesión de demostración</h2>
        <p>Gestiona tu perfil y los datos guardados en este navegador.</p>
        <Link to="/mi-cuenta/configuracion" className="text-link">
          Privacidad y sesión
        </Link>
      </article>
    </div>
  );
}
function Looks() {
  const { state, customer, run, notify } = useApp();
  return !customer.looks.length ? (
    <Empty title="Tu armario aún no tiene looks">
      <Link to="/probador-virtual" className="button primary">
        Crear un look
      </Link>
    </Empty>
  ) : (
    <div className="stack">
      {customer.looks.map((look) => {
        const href =
          '/probador-virtual?' + new URLSearchParams({ look: encodeLines(look.lines) }).toString();
        return (
          <article key={look.id} className="panel">
            <h2>{look.name}</h2>
            <p>
              {look.lines.map((l) => state.products.find((x) => x.id === l.productId)?.name).join(' · ')}{' '}
              · {money(totalFor(state, look.lines))}
            </p>
            <div className="inline-actions">
              <Link
                className="button outline"
                to={href + (look.date ? '&date=' + encodeURIComponent(look.date) : '')}
              >
                Abrir en probador
              </Link>
              <button
                type="button"
                className="button outline"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(new URL(href, window.location.origin).href)
                    .then(() => notify('Enlace copiado. Incluye únicamente referencias a prendas.'))
                    .catch(() =>
                      notify('Permite el acceso al portapapeles o copia el enlace del probador.'),
                    );
                }}
              >
                Compartir look
              </button>
              <button
                className="link-button"
                type="button"
                onClick={() => {
                  void run((s, a) => {
                    owns(a, a.id);
                    s.customers[a.id]!.looks = s.customers[a.id]!.looks.filter((x) => x.id !== look.id);
                  }, 'Look retirado.');
                }}
              >
                Quitar look
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
export function Favorites() {
  const { account, state, customer, run } = useApp();
  if (account.role === 'visitor')
    return <Navigate to="/login" state={{ returnTo: '/favoritos' }} replace />;
  if (account.role !== 'customer') return <Navigate to="/admin" replace />;
  return (
    <div className="container content-page">
      <PageHeading
        eyebrow="ARMARIO DIGITAL"
        title="Tus favoritos"
        summary="Organiza prendas y accesorios para tus próximos eventos."
      />
      {customer.favorites.length ? (
        [...new Set(customer.favorites.map((x) => x.group))].map((group) => (
          <section key={group} className="related">
            <h2>{group}</h2>
            <div className="product-grid">
              {customer.favorites
                .filter((x) => x.group === group)
                .map((fav) => {
                  const p = state.products.find((x) => x.id === fav.productId);
                  return (
                    <div key={fav.productId}>
                      {p && !p.archived ? (
                        <ProductCard product={p} />
                      ) : (
                        <p>
                          Esta prenda ya no está en el catálogo.{' '}
                          <Link to="/catalogo">Ver alternativas</Link>
                        </p>
                      )}
                      <form
                        className="inline-actions favorite-group"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const group = String(new FormData(e.currentTarget).get('group')).trim();
                          if (group)
                            void run((s, a) => {
                              owns(a, a.id);
                              const target = s.customers[a.id]!.favorites.find(
                                (x) => x.productId === fav.productId,
                              );
                              if (target) target.group = group;
                            }, 'Grupo actualizado.');
                        }}
                      >
                        <label>
                          Organizar en
                          <input name="group" required maxLength={60} defaultValue={group} />
                        </label>
                        <button type="submit" className="button outline">
                          Guardar grupo
                        </button>
                      </form>
                    </div>
                  );
                })}
            </div>
          </section>
        ))
      ) : (
        <Empty title="Aún no tienes prendas favoritas">
          <p>Usa el corazón en el catálogo para guardar prendas.</p>
          <Link to="/catalogo" className="button primary">
            Explorar colección
          </Link>
        </Empty>
      )}
      <section className="related">
        <h2>Looks guardados</h2>
        <Looks />
      </section>
    </div>
  );
}
function Alterations() {
  const { state, account, customer, run } = useApp();
  const [mode, setMode] = useState<Mode>('rent');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(
      (s, a) =>
        requestAlteration(s, a, {
          productId: String(data.get('product')),
          date: String(data.get('date')),
          type: String(data.get('type')),
          mode,
          notes: String(data.get('notes')),
          permanent: data.has('permanent'),
          share: data.has('share'),
        }),
      'Solicitud de ajuste guardada.',
    );
  }
  return (
    <div className="split-layout reverse">
      <form className="panel form-stack" onSubmit={submit}>
        <h2>Solicitar un ajuste</h2>
        <label>
          Prenda
          <select name="product">
            {state.products
              .filter((x) => !x.archived && x.category !== 'Accesorios')
              .map((x) => (
                <option value={x.id} key={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
        <div className="form-grid">
          <label>
            Tipo
            <select name="type">
              <option>Ruedo</option>
              <option>Cintura</option>
              <option>Mangas</option>
              <option>Largo</option>
              <option>Entalle</option>
            </select>
          </label>
          <label>
            Fecha requerida
            <input type="date" name="date" min={today()} defaultValue={today()} required />
          </label>
        </div>
        <label>
          Modalidad
          <select value={mode} onChange={(e) => setMode(e.currentTarget.value as Mode)}>
            <option value="rent">Alquiler</option>
            <option value="buy">Compra</option>
          </select>
        </label>
        <label className="checkbox">
          <input type="checkbox" name="permanent" disabled={mode === 'rent'} /> Ajuste permanente
        </label>
        <label className="checkbox">
          <input type="checkbox" name="share" disabled={!customer.body} /> Compartir medidas con el
          equipo de ajustes.
        </label>
        <label>
          Observaciones de ejemplo
          <textarea name="notes" maxLength={200} />
        </label>
        <button className="button primary" type="submit">
          Solicitar evaluación
        </button>
      </form>
      <section className="stack">
        {state.alterations
          .filter((x) => x.owner === account.id)
          .map((x) => (
            <article key={x.id} className="panel">
              <div className="subheading">
                <h2>{x.type}</h2>
                <span className="status-label">{x.state}</span>
              </div>
              <p>
                {state.products.find((p) => p.id === x.productId)?.name} · {dayLabel(x.date)}
              </p>
              <p>{x.cost ? 'Costo ilustrativo ' + money(x.cost) : 'Costo sujeto a evaluación'}</p>
            </article>
          ))}
      </section>
    </div>
  );
}
