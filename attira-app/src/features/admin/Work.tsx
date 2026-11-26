import { useState } from 'react';
import { useApp } from '../../app/store';
import { Empty } from '../../components/ui';
import { accounts } from '../../data/demo';
import {
  activeAppointment,
  advanceCare,
  allow,
  alterationFlow,
  audit,
  careFlow,
  extendOrder,
  nextDelivery,
  setDelivery,
  updateAlteration,
  updateAppointment,
} from '../../domain/operations';
import { dayLabel, modeLabel, money, today, zoneNames } from '../../domain/rules';
import type { AppointmentState, Order, Zone } from '../../domain/types';

const ownerName = (id: string) => accounts.find((x) => x.id === id)?.name ?? 'Perfil anonimizado';
export function OrdersAdmin({ type }: { type: string }) {
  const { state } = useApp();
  const [date, setDate] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const result = state.orders.filter(
    (x) =>
      (type === 'ventas'
        ? x.lines.some((l) => l.mode === 'buy')
        : type === 'reservas' || type === 'alquileres'
          ? x.lines.some((l) => l.mode === 'rent')
          : true) &&
      (!date || x.eventDate === date || x.created === date) &&
      (!status || x.state === status) &&
      (!search || x.id.toLowerCase().includes(search.toLowerCase())),
  );
  const heading =
    type === 'ventas'
      ? 'Ventas'
      : type === 'logistica'
        ? 'Logística y devoluciones'
        : type === 'alquileres'
          ? 'Alquileres'
          : 'Reservas';
  return (
    <>
      <h2>{heading}</h2>
      <div className="form-grid admin-gap">
        <label>
          Buscar por código
          <input value={search} onChange={(e) => setSearch(e.currentTarget.value)} />
        </label>
        <label>
          Filtrar fecha
          <input type="date" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
        </label>
        <label>
          Estado
          <select value={status} onChange={(e) => setStatus(e.currentTarget.value)}>
            <option value="">Todos</option>
            {[...new Set(state.orders.map((x) => x.state))].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
      </div>
      {!result.length ? (
        <Empty title="No hay operaciones para estos filtros" />
      ) : (
        <div className="stack admin-gap">
          {result.map((x) => (
            <OrderCard order={x} key={x.id} />
          ))}
        </div>
      )}
    </>
  );
}
function OrderCard({ order }: { order: Order }) {
  const { state, run } = useApp();
  const [notes, setNotes] = useState(order.notes ?? '');
  const next = nextDelivery(order);
  return (
    <article className="panel form-stack">
      <div className="subheading">
        <h3>{order.id}</h3>
        <span className="status-label">{order.state}</span>
      </div>
      <p>
        {ownerName(order.owner)} · {order.delivery} · {money(order.total)} · pago simulado
      </p>
      {order.address && <p>Dirección de ejemplo · {order.address}</p>}
      {order.eventDate && (
        <p>
          Evento {dayLabel(order.eventDate)} · {dayLabel(order.from)} a {dayLabel(order.to)}
        </p>
      )}
      <ul className="simple-list">
        {order.lines.map((x) => (
          <li key={x.unitId}>
            {state.products.find((p) => p.id === x.productId)?.name} · {modeLabel(x.mode)}
            <small>{x.unitId}</small>
          </li>
        ))}
      </ul>
      {order.changeRequested && (
        <div className="inline-actions">
          <span className="status-label">Solicitud de revisión</span>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              void run((s, a) => {
                allow(a, 'sales', 'logistics');
                const x = s.orders.find((x) => x.id === order.id);
                if (!x) throw Error('Pedido inexistente.');
                x.changeRequested = false;
                x.history.push('Revisión atendida · ' + today());
                audit(s, a, 'Revisión de ' + x.id);
              }, 'Solicitud atendida.');
            }}
          >
            Marcar revisión atendida
          </button>
        </div>
      )}
      {next && (
        <label>
          Nota logística o comprobante de ejemplo
          <input value={notes} onChange={(e) => setNotes(e.currentTarget.value)} maxLength={180} />
        </label>
      )}
      <div className="inline-actions">
        {next && (
          <button
            type="button"
            className="button primary"
            onClick={() => {
              void run((s, a) => setDelivery(s, a, order.id, next, notes), 'Seguimiento actualizado.');
            }}
          >
            {next === 'Devuelto' ? 'Registrar devolución' : 'Marcar ' + next.toLowerCase()}
          </button>
        )}
        {['Confirmado', 'En preparación', 'Listo para recoger'].includes(order.state) && (
          <button
            type="button"
            className="button outline"
            onClick={() => {
              if (window.confirm('¿Cancelar esta operación de demostración?'))
                void run(
                  (s, a) => setDelivery(s, a, order.id, 'Cancelado', notes),
                  'Operación cancelada.',
                );
            }}
          >
            Cancelar operación
          </button>
        )}
      </div>
      {next && order.lines.some((l) => l.mode === 'rent') && (
        <form
          className="inline-actions"
          onSubmit={(e) => {
            e.preventDefault();
            const date = String(new FormData(e.currentTarget).get('until'));
            void run((s, a) => extendOrder(s, a, order.id, date), 'Período extendido.');
          }}
        >
          <label>
            Extender hasta
            <input type="date" name="until" required min={order.to} />
          </label>
          <button className="button outline" type="submit">
            Extender alquiler
          </button>
        </form>
      )}
      <details>
        <summary>Seguimiento</summary>
        <ol>
          {order.history.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ol>
      </details>
    </article>
  );
}
export function AppointmentsAdmin() {
  const { state, account, run } = useApp();
  const [date, setDate] = useState('');
  const filtered = state.appointments
    .filter((x) => !date || x.date === date)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const steps: AppointmentState[] = ['Confirmada', 'En preparación', 'Preparada', 'Atendida'];
  const canSee = account.role === 'admin' || account.role === 'advisor';
  return (
    <>
      <h2>Calendario del showroom</h2>
      <label>
        Fecha de cita
        <input type="date" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
      </label>
      <p className="small muted">Capacidad de demostración · dos citas por horario.</p>
      {!filtered.length ? (
        <Empty title="No hay citas en esta vista" />
      ) : (
        <div className="stack">
          {filtered.map((x) => {
            const next = steps[steps.indexOf(x.state) + 1];
            return (
              <article key={x.id} className="panel form-stack">
                <div className="subheading">
                  <h3>
                    {dayLabel(x.date)} · {x.time}
                  </h3>
                  <span className="status-label">{x.state}</span>
                </div>
                <p>
                  {ownerName(x.owner)} · {x.reason} · {x.occasion}
                </p>
                <p className="small muted">
                  {x.id} {x.assignee ? '· ' + x.assignee : ''}
                </p>
                {x.lines.length > 0 && (
                  <ul className="simple-list">
                    {x.lines.map((l) => {
                      const p = state.products.find((p) => p.id === l.productId);
                      return (
                        <li key={l.variantId + l.mode}>
                          {p?.name}
                          <strong>{p?.variants.find((v) => v.id === l.variantId)?.size}</strong>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {canSee && x.sharedMeasures && (
                  <details>
                    <summary>Medidas compartidas para esta cita</summary>
                    <ul>
                      {Object.entries(x.sharedMeasures).map(([key, n]) => (
                        <li key={key}>
                          {zoneNames[key as Zone]} · {n} cm
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {activeAppointment(x) && next && (
                  <form
                    className="inline-actions"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const person = String(new FormData(e.currentTarget).get('assignee')).trim();
                      void run(
                        (s, a) => updateAppointment(s, a, x.id, next, person),
                        'Cita actualizada.',
                      );
                    }}
                  >
                    <label>
                      Responsable
                      <input name="assignee" defaultValue={x.assignee} maxLength={60} />
                    </label>
                    <button className="button primary" type="submit">
                      Marcar {next.toLowerCase()}
                    </button>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        if (window.confirm('¿Cancelar esta cita?'))
                          void run(
                            (s, a) => updateAppointment(s, a, x.id, 'Cancelada'),
                            'Cita cancelada.',
                          );
                      }}
                    >
                      Cancelar cita
                    </button>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
export function CareAdmin() {
  const { state, run } = useApp();
  return (
    <>
      <h2>Órdenes ATTIRA Care</h2>
      <p>Inspección, limpieza profesional externa, recepción y calidad.</p>
      <form
        className="panel inline-actions admin-gap"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const name = String(new FormData(form).get('provider')).trim();
          void run((s, a) => {
            allow(a, 'quality', 'inventory');
            if (!name || s.providers.includes(name)) throw Error('Indica un proveedor distinto.');
            s.providers.push(name);
            audit(s, a, 'Proveedor de cuidado registrado');
            return true;
          }, 'Proveedor registrado.').then((ok) => {
            if (ok) form.reset();
          });
        }}
      >
        <label>
          Proveedor de ejemplo
          <input name="provider" maxLength={80} required />
        </label>
        <button type="submit" className="button outline">
          Registrar proveedor
        </button>
      </form>
      <div className="stack admin-gap">
        {state.care.map((x) => {
          const next = careFlow[careFlow.indexOf(x.state) + 1];
          return (
            <article className="panel form-stack" key={x.id}>
              <div className="subheading">
                <h3>{x.id}</h3>
                <span className="status-label">{x.state}</span>
              </div>
              <p>
                {x.unitId} · {dayLabel(x.date)} {x.orderId ? '· ' + x.orderId : ''}
              </p>
              {next ? (
                <form
                  className="form-stack"
                  key={x.state}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    void run(
                      (s, a) =>
                        advanceCare(s, a, x.id, {
                          provider: String(data.get('provider')),
                          assignee: String(data.get('assignee')),
                          notes: String(data.get('notes')),
                          estimate: String(data.get('estimate')),
                          cost: Math.round(Number(data.get('cost')) * 100),
                          passed: data.has('passed'),
                        }),
                      'Control de cuidado actualizado.',
                    );
                  }}
                >
                  <div className="form-grid">
                    <label>
                      Proveedor externo
                      <select name="provider" defaultValue={x.provider || state.providers[0]} required>
                        {state.providers.map((p) => (
                          <option key={p}>{p}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Responsable
                      <input name="assignee" defaultValue={x.assignee} maxLength={75} />
                    </label>
                    <label>
                      Costo ilustrativo (RD$)
                      <input defaultValue={x.cost / 100} type="number" name="cost" min="0" step=".01" />
                    </label>
                    <label>
                      Disponibilidad estimada
                      <input type="date" defaultValue={x.estimate} name="estimate" />
                    </label>
                  </div>
                  <label>
                    Observaciones e incidencias
                    <textarea name="notes" defaultValue={x.notes} maxLength={250} />
                  </label>
                  {next === 'Liberado' && (
                    <label className="checkbox">
                      <input type="checkbox" name="passed" required /> La unidad superó el control de
                      calidad.
                    </label>
                  )}
                  <button type="submit" className="button primary">
                    {next === 'Liberado' ? 'Liberar inventario' : 'Avanzar a ' + next.toLowerCase()}
                  </button>
                </form>
              ) : (
                <p>
                  {x.provider} · {money(x.cost)} · {x.notes}
                </p>
              )}
              <details>
                <summary>Historial de cuidado</summary>
                <ol>
                  {x.history.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ol>
              </details>
            </article>
          );
        })}
      </div>
    </>
  );
}
export function AlterationsAdmin() {
  const { state, run, account } = useApp();
  const canSee = account.role === 'admin' || account.role === 'tailor';
  return (
    <>
      <h2>Solicitudes de ajuste</h2>
      {!state.alterations.length ? (
        <Empty title="Aún no hay solicitudes" />
      ) : (
        <div className="stack">
          {state.alterations.map((x) => {
            const next =
              x.state === 'Cancelado' ? undefined : alterationFlow[alterationFlow.indexOf(x.state) + 1];
            return (
              <article className="panel form-stack" key={x.id}>
                <div className="subheading">
                  <h3>
                    {x.type} · {state.products.find((p) => p.id === x.productId)?.name}
                  </h3>
                  <span className="status-label">{x.state}</span>
                </div>
                <p>
                  {ownerName(x.owner)} · {dayLabel(x.date)} · {modeLabel(x.mode)} ·{' '}
                  {x.permanent ? 'Permanente' : 'Reversible'}
                </p>
                <p>{x.notes}</p>
                {canSee && x.measures && (
                  <details>
                    <summary>Medidas autorizadas para el ajuste</summary>
                    <ul>
                      {Object.entries(x.measures).map(([key, n]) => (
                        <li key={key}>
                          {zoneNames[key as Zone]} · {n} cm
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {next && (
                  <form
                    className="form-stack"
                    key={x.state}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      void run(
                        (s, a) =>
                          updateAlteration(
                            s,
                            a,
                            x.id,
                            next,
                            String(data.get('assignee')),
                            Math.round(Number(data.get('cost')) * 100),
                          ),
                        'Ajuste actualizado.',
                      );
                    }}
                  >
                    <div className="form-grid">
                      <label>
                        Responsable
                        <input name="assignee" defaultValue={x.assignee} maxLength={60} />
                      </label>
                      <label>
                        Costo ilustrativo (RD$)
                        <input
                          type="number"
                          min="0"
                          step=".01"
                          name="cost"
                          defaultValue={x.cost / 100}
                        />
                      </label>
                    </div>
                    <div className="inline-actions">
                      <button type="submit" className="button primary">
                        Marcar {next.toLowerCase()}
                      </button>
                      <button
                        className="link-button"
                        type="button"
                        onClick={() => {
                          if (window.confirm('¿Cancelar este ajuste?'))
                            void run(
                              (s, a) => updateAlteration(s, a, x.id, 'Cancelado', x.assignee, x.cost),
                              'Ajuste cancelado.',
                            );
                        }}
                      >
                        Cancelar ajuste
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
