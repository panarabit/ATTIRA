import type {
  Account,
  Alteration,
  AlterationState,
  Appointment,
  AppointmentState,
  CareState,
  DeliveryState,
  Line,
  Order,
  OrderLine,
  Range,
  State,
} from './types';
import { availableUnits, overlaps, padded, today, validDate } from './rules';

export const uniqueId = (prefix: string) =>
  prefix + '-' + crypto.randomUUID().slice(0, 12).toUpperCase();
export const appointmentSlots = ['10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'];
export const careFlow: CareState[] = [
  'Inspección',
  'Enviado al proveedor',
  'En limpieza',
  'Recibido del proveedor',
  'Preparación',
  'Control de calidad',
  'Liberado',
];
export const alterationFlow: AlterationState[] = [
  'Solicitado',
  'Pendiente de evaluación',
  'Aprobado',
  'En proceso',
  'Completado',
  'Entregado',
];
export const activeAppointment = (appt: Appointment) => !['Atendida', 'Cancelada'].includes(appt.state);
export function audit(state: State, actor: Account, text: string) {
  state.logs.unshift({ actor: actor.id, date: new Date().toISOString(), text });
}
export function allow(account: Account, ...roles: Account['role'][]) {
  if (account.role !== 'admin' && !roles.includes(account.role))
    throw new Error('Esta cuenta no tiene permiso para realizar la operación.');
}
export function owns(account: Account, owner: string) {
  if (account.role !== 'customer' || account.id !== owner)
    throw new Error('Debes entrar con la cuenta de cliente correspondiente.');
}
export interface Checkout extends Range {
  id: string;
  eventDate: string;
  address: string;
  delivery: Order['delivery'];
  accepted: boolean;
  lines: Line[];
}
export function confirmOrder(state: State, account: Account, input: Checkout) {
  owns(account, account.id);
  const existing = state.orders.find((order) => order.id === input.id);
  if (existing) {
    owns(account, existing.owner);
    return existing;
  }
  if (!input.lines.length) throw new Error('Añade al menos una prenda al carrito.');
  if (!input.accepted) throw new Error('Acepta las condiciones de la demostración.');
  const isRental = input.lines.some((line) => line.mode === 'rent');
  let range: Range = { from: today(), to: today() };
  if (isRental) {
    range = { from: input.from, to: input.to };
    if (
      ![range.from, range.to, input.eventDate].every(validDate) ||
      range.from < today() ||
      range.from > input.eventDate ||
      input.eventDate > range.to
    )
      throw new Error('Elige un período válido que incluya la fecha del evento.');
  }
  if (input.delivery === 'Delivery' && !input.address.trim())
    throw new Error('Introduce una dirección de ejemplo para el delivery.');
  const chosen = new Set<string>();
  const lines: OrderLine[] = input.lines.map((line) => {
    const product = state.products.find((x) => x.id === line.productId);
    const price = product?.prices[line.mode];
    const unit = availableUnits(
      state,
      line,
      line.mode === 'buy' ? { from: today(), to: today() } : range,
    ).find((entry) => !chosen.has(entry.id));
    if (price === undefined || !unit)
      throw new Error(
        (product?.name ?? 'Una prenda') + ' ya no está disponible para la selección indicada.',
      );
    chosen.add(unit.id);
    return { ...line, unitId: unit.id, price };
  });
  for (const line of lines) {
    const unit = state.units.find((x) => x.id === line.unitId);
    if (unit)
      unit.state =
        line.mode === 'buy' ? 'Vendida' : unit.state === 'Disponible' ? 'Reservada' : unit.state;
  }
  const order: Order = {
    ...range,
    id: input.id,
    created: today(),
    owner: account.id,
    eventDate: isRental ? input.eventDate : '',
    delivery: input.delivery,
    address: input.delivery === 'Delivery' ? input.address.trim() : '',
    lines,
    payment: 'Simulado',
    state: 'Confirmado',
    total: lines.reduce((total, line) => total + line.price, 0),
    history: ['Confirmado · ' + today()],
  };
  state.orders.unshift(order);
  state.customers[account.id]!.cart = [];
  state.analytics.checkout = (state.analytics.checkout ?? 0) + 1;
  audit(state, account, 'Pedido registrado ' + order.id);
  return order;
}
export const nextDelivery = (order: Order): DeliveryState | undefined => {
  switch (order.state) {
    case 'Confirmado':
      return 'En preparación';
    case 'En preparación':
      return order.delivery === 'Delivery' ? 'En camino' : 'Listo para recoger';
    case 'En camino':
    case 'Listo para recoger':
      return 'Entregado';
    case 'Entregado':
      return order.lines.some((x) => x.mode === 'rent') ? 'Pendiente de devolución' : 'Completado';
    case 'Pendiente de devolución':
      return 'Devuelto';
    default:
      return undefined;
  }
};
export function setDelivery(
  state: State,
  account: Account,
  id: string,
  target: DeliveryState,
  notes = '',
) {
  allow(account, 'sales', 'logistics');
  const order = state.orders.find((x) => x.id === id);
  if (!order) throw new Error('Pedido inexistente.');
  const cancelable = ['Confirmado', 'En preparación', 'Listo para recoger'].includes(order.state);
  if (target !== nextDelivery(order) && !(target === 'Cancelado' && cancelable))
    throw new Error('Transición de pedido inválida.');
  if (
    ['En camino', 'Listo para recoger', 'Entregado'].includes(target) &&
    order.lines.some(
      (line) =>
        line.mode === 'rent' &&
        !state.units.some(
          (x) =>
            x.id === line.unitId &&
            x.quality &&
            ['Disponible', 'Reservada', 'En preparación', 'En alquiler'].includes(x.state),
        ),
    )
  )
    throw new Error('La unidad requiere control de calidad antes de la entrega.');
  if (
    target === 'Entregado' &&
    order.lines.some(
      (line) =>
        line.mode === 'rent' &&
        state.orders.some(
          (other) =>
            other.id !== id &&
            ['Entregado', 'Pendiente de devolución'].includes(other.state) &&
            other.lines.some((item) => item.unitId === line.unitId),
        ),
    )
  )
    throw new Error('Hay otra entrega activa para esta unidad.');
  order.state = target;
  order.history.push(target + ' · ' + today());
  if (notes.trim()) order.notes = notes.trim();
  for (const line of order.lines) {
    const unit = state.units.find((x) => x.id === line.unitId);
    if (!unit) continue;
    if (
      target === 'Cancelado' &&
      (unit.state === 'Reservada' || unit.state === 'Vendida' || unit.state === 'En preparación')
    ) {
      unit.state = state.orders.some(
        (other) =>
          other.id !== id &&
          !['Cancelado', 'Devuelto', 'Completado'].includes(other.state) &&
          other.lines.some((x) => x.unitId === unit.id),
      )
        ? 'Reservada'
        : 'Disponible';
    }
    if (line.mode === 'buy') continue;
    if (target === 'En preparación' && unit.state === 'Reservada') unit.state = 'En preparación';
    if (target === 'Entregado') unit.state = 'En alquiler';
    if (target === 'Pendiente de devolución') unit.state = target;
    if (target === 'Devuelto') {
      unit.state = 'En inspección';
      unit.quality = false;
      state.care.unshift({
        id: uniqueId('CARE'),
        unitId: unit.id,
        orderId: id,
        state: 'Inspección',
        provider: '',
        assignee: '',
        notes: '',
        estimate: '',
        cost: 0,
        date: today(),
        history: ['Inspección · ' + today()],
      });
    }
  }
  audit(state, account, 'Pedido ' + id + ' · ' + target);
}
export function extendOrder(state: State, account: Account, id: string, to: string) {
  allow(account, 'sales', 'logistics');
  const order = state.orders.find((x) => x.id === id);
  if (
    !order ||
    ![
      'Confirmado',
      'En preparación',
      'Listo para recoger',
      'En camino',
      'Entregado',
      'Pendiente de devolución',
    ].includes(order.state) ||
    !validDate(to) ||
    to <= order.to
  )
    throw new Error('Indica una fecha posterior para un alquiler vigente.');
  const rentals = order.lines.filter((line) => line.mode === 'rent');
  if (!rentals.length) throw new Error('Este pedido no tiene alquileres.');
  const extension = padded({ from: order.from, to });
  const hasConflict = rentals.some(
    (line) =>
      state.blocks.some((block) => block.unitId === line.unitId && overlaps(block, extension)) ||
      state.orders.some(
        (other) =>
          other.id !== id &&
          !['Cancelado', 'Devuelto', 'Completado'].includes(other.state) &&
          other.lines.some((item) => item.unitId === line.unitId) &&
          overlaps(padded(other), extension),
      ),
  );
  if (hasConflict) throw new Error('La extensión coincide con otra reserva o un bloqueo.');
  order.to = to;
  order.history.push('Extensión hasta ' + to);
  audit(state, account, 'Extensión de ' + id);
}
export function advanceCare(
  state: State,
  account: Account,
  id: string,
  fields: {
    provider: string;
    notes: string;
    cost: number;
    estimate: string;
    assignee: string;
    passed: boolean;
  },
) {
  allow(account, 'quality', 'inventory');
  const care = state.care.find((x) => x.id === id);
  if (!care) throw new Error('Orden de cuidado inexistente.');
  const unit = state.units.find((x) => x.id === care.unitId);
  const next = careFlow[careFlow.indexOf(care.state) + 1];
  if (!unit || !next) throw new Error('Esta orden ya está cerrada.');
  if (!fields.provider.trim()) throw new Error('Indica el proveedor externo de limpieza.');
  if (
    !Number.isSafeInteger(fields.cost) ||
    fields.cost < 0 ||
    (fields.estimate && !validDate(fields.estimate))
  )
    throw new Error('Revisa el costo y la fecha estimada.');
  if (next === 'Liberado' && !fields.passed)
    throw new Error('Registra la aprobación de calidad antes de liberar esta unidad.');
  const { provider, notes, cost, estimate, assignee } = fields;
  Object.assign(care, { state: next, provider, notes, cost, estimate, assignee });
  care.history.push(next + ' · ' + today());
  unit.quality = next === 'Liberado';
  unit.state =
    next === 'Liberado' ? 'Disponible' : next === 'Control de calidad' ? 'En inspección' : 'En limpieza';
  if (
    next === 'Liberado' &&
    care.orderId &&
    state.care.filter((x) => x.orderId === care.orderId).every((x) => x.state === 'Liberado')
  ) {
    const order = state.orders.find((x) => x.id === care.orderId);
    if (order?.state === 'Devuelto') {
      order.state = 'Completado';
      order.history.push('Completado · ' + today());
    }
  }
  audit(state, account, 'Control ' + unit.id + ' · ' + next);
}
type AppointmentInput = Pick<Appointment, 'date' | 'time' | 'occasion' | 'reason' | 'lines'> & {
  share: boolean;
  id?: string;
};
export function saveAppointment(state: State, account: Account, input: AppointmentInput) {
  owns(account, account.id);
  if (!validDate(input.date) || input.date < today() || !appointmentSlots.includes(input.time))
    throw new Error('Elige una fecha y un horario vigentes.');
  if (!input.reason.trim()) throw new Error('Indica el motivo de tu visita.');
  const existing = state.appointments.find((x) => x.id === input.id);
  if (input.id && !existing) throw new Error('Cita inexistente.');
  if (existing) {
    owns(account, existing.owner);
    if (!activeAppointment(existing)) throw new Error('La cita ya está cerrada.');
  }
  if (
    state.appointments.filter(
      (x) => x.id !== input.id && x.date === input.date && x.time === input.time && activeAppointment(x),
    ).length >= 2
  )
    throw new Error('Ese horario ya alcanzó su capacidad.');
  const { date, time, occasion, reason, lines } = input;
  const appt: Appointment = {
    id: existing?.id ?? uniqueId('CITA'),
    owner: account.id,
    date,
    time,
    occasion,
    reason,
    lines,
    state: 'Confirmada',
    assignee: existing?.assignee ?? '',
    sharedMeasures: input.share ? state.customers[account.id]?.body?.measures : undefined,
  };
  state.appointments = state.appointments.filter((x) => x.id !== appt.id);
  state.appointments.unshift(appt);
  audit(state, account, 'Cita ' + appt.id);
  return appt;
}
export function updateAppointment(
  state: State,
  account: Account,
  id: string,
  target: AppointmentState,
  assignee = '',
) {
  const appt = state.appointments.find((x) => x.id === id);
  if (!appt || !activeAppointment(appt)) throw new Error('La cita ya está cerrada.');
  if (account.role === 'customer') {
    owns(account, appt.owner);
    if (target !== 'Cancelada') throw new Error('Transición no permitida.');
  } else allow(account, 'advisor', 'sales');
  if (
    target !== 'Cancelada' &&
    target !== appt.state &&
    !(
      (appt.state === 'Confirmada' && target === 'En preparación') ||
      (appt.state === 'En preparación' && target === 'Preparada') ||
      (appt.state === 'Preparada' && target === 'Atendida')
    )
  )
    throw new Error('Sigue la secuencia de preparación de la cita.');
  appt.state = target;
  if (assignee) appt.assignee = assignee;
  audit(state, account, 'Cita ' + id + ' · ' + target);
}
export function requestAlteration(
  state: State,
  account: Account,
  input: Pick<Alteration, 'productId' | 'type' | 'date' | 'notes' | 'permanent' | 'mode'> & {
    share: boolean;
  },
) {
  owns(account, account.id);
  if (
    !validDate(input.date) ||
    input.date < today() ||
    !input.type.trim() ||
    !state.products.some((x) => x.id === input.productId && !x.archived)
  )
    throw new Error('Selecciona una prenda, un tipo de ajuste y una fecha válida.');
  if (input.permanent && input.mode === 'rent')
    throw new Error('El alquiler admite ajustes reversibles en esta demostración.');
  const { share, ...details } = input;
  const request: Alteration = {
    ...details,
    id: uniqueId('AJ'),
    owner: account.id,
    state: 'Solicitado',
    assignee: '',
    cost: 0,
    measures: share ? state.customers[account.id]?.body?.measures : undefined,
  };
  state.alterations.unshift(request);
  audit(state, account, 'Ajuste solicitado ' + request.id);
}
export function updateAlteration(
  state: State,
  account: Account,
  id: string,
  target: AlterationState,
  assignee: string,
  cost: number,
) {
  allow(account, 'tailor', 'sales');
  const request = state.alterations.find((x) => x.id === id);
  if (
    !request ||
    ['Cancelado', 'Entregado'].includes(request.state) ||
    !Number.isSafeInteger(cost) ||
    cost < 0
  )
    throw new Error('Solicitud o costo inválidos.');
  const next = alterationFlow[alterationFlow.indexOf(request.state) + 1];
  if (target !== next && target !== 'Cancelado') throw new Error('Transición de ajuste inválida.');
  Object.assign(request, { state: target, assignee, cost });
  audit(state, account, 'Ajuste ' + id + ' · ' + target);
}
