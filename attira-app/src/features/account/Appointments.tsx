import { useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, MapPin } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../app/store';
import { Empty, PageHeading, useCustomerAction } from '../../components/ui';
import {
  activeAppointment,
  appointmentSlots,
  saveAppointment,
  updateAppointment,
} from '../../domain/operations';
import { dayLabel, occasions, today, validDate } from '../../domain/rules';
import { decodeLines } from '../fitting/Fitting';

export default function Appointments() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const check = useCustomerAction();
  const { account, state, customer, run } = useApp();
  const appointments =
    account.role === 'customer' ? state.appointments.filter((x) => x.owner === account.id) : [];
  const edit = appointments.find((x) => x.id === params.get('edit') && activeAppointment(x));
  const date = params.get('date') ?? '';
  const lines = edit?.lines ?? decodeLines(params.get('look') ?? '', state.products);
  const [created, setCreated] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    check(() => {
      void run(
        (s, a) =>
          saveAppointment(s, a, {
            id: edit?.id,
            date: String(fields.get('date')),
            time: String(fields.get('time')),
            occasion: String(fields.get('occasion')),
            reason: String(fields.get('reason')),
            lines,
            share: fields.has('share'),
          }),
        'Cita de demostración guardada.',
      ).then((x) => {
        if (x) {
          setCreated(x.id);
          nav('/citas', { replace: true });
        }
      });
    });
  }
  return (
    <div className="container content-page">
      <PageHeading
        eyebrow="ATTIRA SHOWROOM"
        title="Agenda tu prueba presencial"
        summary="Reserva tiempo para probar prendas, recibir asesoría o solicitar un ajuste."
      />
      <div className="split-layout reverse">
        <form className="panel form-stack" key={edit?.id ?? params.toString()} onSubmit={submit}>
          <div className="subheading">
            <CalendarDays size={21} />
            <h2>{edit ? 'Reprograma tu cita' : 'Elige tu horario'}</h2>
          </div>
          <div className="form-grid">
            <label>
              Fecha de la cita
              <input
                name="date"
                type="date"
                required
                defaultValue={edit?.date ?? (validDate(date) && date >= today() ? date : today())}
                min={today()}
              />
            </label>
            <label>
              Horario
              <select name="time" defaultValue={edit?.time ?? '11:00'}>
                {appointmentSlots.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Ocasión
              <select name="occasion" defaultValue={edit?.occasion}>
                {occasions.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Motivo
              <select name="reason" defaultValue={edit?.reason}>
                <option>Prueba de prendas</option>
                <option>Asesoría de imagen</option>
                <option>Evaluación de ajuste</option>
                <option>Coordinación de un grupo</option>
              </select>
            </label>
          </div>
          {lines.length > 0 && (
            <div>
              <h3>Prendas preseleccionadas</h3>
              <ul>
                {lines.map((line) => {
                  const p = state.products.find((x) => x.id === line.productId);
                  return (
                    <li key={line.variantId + line.mode}>
                      {p?.name} · {p?.variants.find((x) => x.id === line.variantId)?.size}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <label className="checkbox">
            <input
              type="checkbox"
              name="share"
              defaultChecked={!!edit?.sharedMeasures}
              disabled={!customer.body}
            />{' '}
            Compartir mis medidas guardadas con el personal de la cita.
          </label>
          <p className="muted small">
            Hora local de Santo Domingo. Una preselección acompaña la cita y mantiene el inventario
            disponible para reservas.
          </p>
          <button type="submit" className="button primary">
            {account.role === 'customer'
              ? edit
                ? 'Guardar nuevo horario'
                : 'Confirmar cita demo'
              : 'Entrar para agendar'}
          </button>
          {edit && <Link to="/citas">Cancelar edición</Link>}
        </form>
        <section className="stack">
          <article className="panel">
            <MapPin size={23} />
            <h2>Showroom ATTIRA</h2>
            <p>Gran Santo Domingo · demo del proceso de atención presencial.</p>
            {created && <p className="status-label">Cita guardada · {created}</p>}
          </article>
          {appointments.length ? (
            appointments.map((appt) => (
              <article className="panel" key={appt.id}>
                <div className="subheading">
                  <h3>{appt.reason}</h3>
                  <span className="status-label">{appt.state}</span>
                </div>
                <p>
                  {dayLabel(appt.date)} · {appt.time}
                </p>
                <p className="small muted">{appt.id}</p>
                {activeAppointment(appt) && (
                  <div className="inline-actions">
                    <Link to={'/citas?edit=' + appt.id} className="button outline">
                      Reprogramar
                    </Link>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        if (window.confirm('¿Cancelar esta cita de demostración?'))
                          void run(
                            (s, a) => updateAppointment(s, a, appt.id, 'Cancelada'),
                            'Cita cancelada.',
                          );
                      }}
                    >
                      Cancelar cita
                    </button>
                  </div>
                )}
              </article>
            ))
          ) : (
            <Empty title="Tus citas aparecerán aquí">
              <p>Consulta el estado de preparación y cambia tu horario cuando esté vigente.</p>
            </Empty>
          )}
        </section>
      </div>
    </div>
  );
}
