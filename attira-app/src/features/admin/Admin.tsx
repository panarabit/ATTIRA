import {
  Activity,
  CalendarDays,
  ClipboardList,
  LogOut,
  Package,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { Link, Navigate, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../../app/store';
import { Empty, PageHeading } from '../../components/ui';
import { customerDisplayName } from '../../data/demo';
import { dayLabel, money, shiftDay, today } from '../../domain/rules';
import { activeAppointment } from '../../domain/operations';
import { areas, canAccess } from './adminAccess';
import { Inventory, Products } from './Stock';
import { AlterationsAdmin, AppointmentsAdmin, CareAdmin, OrdersAdmin } from './Work';

export default function Admin() {
  const { account, signOut, notify } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const { tab } = useParams();
  const selected = tab ?? 'dashboard';
  if (account.role === 'visitor')
    return <Navigate to="/login" state={{ returnTo: location.pathname + location.search }} replace />;
  if (!canAccess(account.role, selected))
    return (
      <div className="container content-page" role="alert">
        <PageHeading
          eyebrow="PERMISO DENEGADO"
          title="Acceso restringido"
          summary={
            account.role === 'customer'
              ? 'Tu sesión actual corresponde a un perfil de cliente y no tiene acceso a las rutas administrativas de ATTIRA.'
              : 'Esta cuenta operativa no tiene permiso para abrir esta sección de ATTIRA Admin.'
          }
        />
        <div className="inline-actions">
          <Link className="button primary" to={account.role === 'customer' ? '/catalogo' : '/admin'}>
            {account.role === 'customer' ? 'Volver al catálogo' : 'Volver a mi panel'}
          </Link>
          <Link className="button outline" to="/login">
            Cambiar de perfil
          </Link>
        </div>
      </div>
    );
  return (
    <div className="container content-page admin-page">
      <PageHeading eyebrow="OPERACIONES · DEMOSTRACIÓN" title="ATTIRA Admin" summary={account.name} />
      <div className="admin-layout">
        <aside className="panel admin-sidebar">
          <nav aria-label="Áreas administrativas">
            {areas
              .filter((x) => canAccess(account.role, x.id))
              .map((x) => (
                <NavLink
                  end
                  to={'/admin/' + x.id}
                  key={x.id}
                  className={selected === x.id ? 'selected' : ''}
                >
                  {x.label}
                </NavLink>
              ))}
          </nav>
          <div className="admin-sidebar-actions">
            <Link to="/login" className="text-link">
              Cambiar de perfil
            </Link>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                signOut();
                notify('Sesión finalizada.');
                navigate('/login', { replace: true });
              }}
            >
              <LogOut size={15} aria-hidden="true" /> Cerrar sesión
            </button>
          </div>
        </aside>
        <section className="admin-content" key={selected}>
          {selected === 'dashboard' ? (
            <Dashboard />
          ) : selected === 'productos' ? (
            <Products />
          ) : selected === 'inventario' ? (
            <Inventory />
          ) : ['reservas', 'ventas', 'alquileres', 'logistica'].includes(selected) ? (
            <OrdersAdmin type={selected} />
          ) : selected === 'citas' ? (
            <AppointmentsAdmin />
          ) : selected === 'care' ? (
            <CareAdmin />
          ) : selected === 'ajustes' ? (
            <AlterationsAdmin />
          ) : selected === 'finanzas' ? (
            <Financial />
          ) : selected === 'analitica' ? (
            <Analytics />
          ) : selected === 'clientes' ? (
            <Clients />
          ) : (
            <Settings />
          )}
        </section>
      </div>
    </div>
  );
}
function Dashboard() {
  const { state, account } = useApp();
  const cards = [
    {
      icon: Package,
      label: 'Unidades disponibles',
      value: state.units.filter((x) => x.state === 'Disponible' && x.quality).length,
      tab: 'inventario',
    },
    {
      icon: ClipboardList,
      label: 'Unidades reservadas',
      value: state.units.filter((x) => x.state === 'Reservada' || x.state === 'En preparación').length,
      tab: 'reservas',
    },
    {
      icon: Truck,
      label: 'Unidades en alquiler',
      value: state.units.filter(
        (x) => x.state === 'En alquiler' || x.state === 'Pendiente de devolución',
      ).length,
      tab: 'alquileres',
    },
    {
      icon: ShieldCheck,
      label: 'Órdenes de cuidado activas',
      value: state.care.filter((x) => x.state !== 'Liberado').length,
      tab: 'care',
    },
    {
      icon: CalendarDays,
      label: 'Citas pendientes',
      value: state.appointments.filter(activeAppointment).length,
      tab: 'citas',
    },
    {
      icon: Activity,
      label: 'Devoluciones próximas',
      value: state.orders.filter(
        (x) =>
          x.lines.some((l) => l.mode === 'rent') &&
          ['Entregado', 'Pendiente de devolución'].includes(x.state) &&
          x.to >= today() &&
          x.to <= shiftDay(today(), 7),
      ).length,
      tab: 'logistica',
    },
  ];
  return (
    <>
      <h2>Resumen operativo</h2>
      <div className="admin-metrics">
        {cards.map(({ icon: Icon, label, value, tab }) => (
          <article key={label} className="panel">
            <Icon size={21} />
            <strong>{value}</strong>
            {canAccess(account.role, tab) ? (
              <Link to={'/admin/' + tab}>{label}</Link>
            ) : (
              <span>{label}</span>
            )}
          </article>
        ))}
      </div>
      <article className="panel admin-gap">
        <h3>Actividad reciente</h3>
        {state.logs.length ? (
          <ul className="simple-list">
            {state.logs.slice(0, 8).map((log, i) => (
              <li key={log.date + i}>
                {log.text}
                <small>{dayLabel(log.date.slice(0, 10))}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p>Los movimientos aparecerán al registrar operaciones de demostración.</p>
        )}
      </article>
    </>
  );
}
function Financial() {
  const { state } = useApp();
  const valid = state.orders.filter((x) => x.state !== 'Cancelado');
  const revenue = (mode: 'rent' | 'buy') =>
    valid
      .flatMap((x) => x.lines)
      .filter((x) => x.mode === mode)
      .reduce((total, line) => total + line.price, 0);
  return (
    <>
      <h2>Finanzas de demostración</h2>
      <div className="admin-metrics">
        {[
          ['Importes de compra', money(revenue('buy'))],
          ['Importes de alquiler', money(revenue('rent'))],
          ['Operaciones contabilizadas', valid.length],
          ['Costos registrados de limpieza', money(state.care.reduce((total, x) => total + x.cost, 0))],
          [
            'Costos registrados de ajustes',
            money(
              state.alterations
                .filter((x) => x.state !== 'Cancelado')
                .reduce((total, x) => total + x.cost, 0),
            ),
          ],
        ].map(([name, value]) => (
          <article key={name} className="panel">
            <strong>{value}</strong>
            <span>{name}</span>
          </article>
        ))}
      </div>
      <p className="muted">
        Importes derivados de operaciones simuladas. Los depósitos, descuentos y reembolsos comerciales
        dependen de políticas aprobadas.
      </p>
    </>
  );
}
function Analytics() {
  const { state } = useApp();
  const views = state.analytics.catalog ?? 0;
  const common = state.orders
    .filter((x) => x.state !== 'Cancelado')
    .flatMap((x) => x.lines)
    .reduce<Record<string, number>>(
      (counts, line) => ({ ...counts, [line.productId]: (counts[line.productId] ?? 0) + 1 }),
      {},
    );
  return (
    <>
      <h2>Analítica local</h2>
      <div className="admin-metrics">
        {[
          ['Visitas al catálogo', views],
          ['Visitas al probador', state.analytics.fitting ?? 0],
          ['Confirmaciones de esta demo', state.analytics.checkout ?? 0],
          ['Citas registradas', state.appointments.length],
          ['Cancelaciones', state.orders.filter((x) => x.state === 'Cancelado').length],
          [
            'Incidencias de cuidado con notas',
            state.care.filter((x) => x.notes && x.id !== 'CARE-DEMO').length,
          ],
        ].map(([name, value]) => (
          <article key={name} className="panel">
            <strong>{value}</strong>
            <span>{name}</span>
          </article>
        ))}
      </div>
      <article className="panel admin-gap">
        <h3>Prendas solicitadas</h3>
        <ul className="simple-list">
          {Object.entries(common)
            .sort((a, b) => b[1] - a[1])
            .map(([id, count]) => (
              <li key={id}>
                {state.products.find((x) => x.id === id)?.name ?? id}
                <strong>{count}</strong>
              </li>
            ))}
        </ul>
      </article>
    </>
  );
}
function Clients() {
  const { state } = useApp();
  return (
    <>
      <h2>Clientes de este navegador</h2>
      {Object.keys(state.customers).map((id) => (
        <article className="panel admin-gap" key={id}>
          <h3>{customerDisplayName(state, id)}</h3>
          <p>
            {state.orders.filter((order) => order.owner === id).length} pedidos ·{' '}
            {state.appointments.filter((appointment) => appointment.owner === id).length} citas
          </p>
        </article>
      ))}
    </>
  );
}
function Settings() {
  const { reset } = useApp();
  return (
    <Empty title="Configuración de la demostración">
      <p>
        Zona operativa America/Santo_Domingo · moneda DOP · dos citas por horario · margen de un día
        antes y después de cada alquiler.
      </p>
      <button
        type="button"
        className="button outline"
        onClick={() => {
          if (
            window.confirm(
              '¿Restablecer la demostración y eliminar las cuentas registradas en este navegador?',
            )
          )
            void reset();
        }}
      >
        Restablecer demostración
      </button>
    </Empty>
  );
}
