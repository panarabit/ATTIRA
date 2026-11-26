import { expect, it } from 'vitest';
import { accounts, seed } from '../../src/data/demo';
import {
  advanceCare,
  confirmOrder,
  extendOrder,
  requestAlteration,
  saveAppointment,
  setDelivery,
  updateAlteration,
} from '../../src/domain/operations';
import { availableUnits, shiftDay, today } from '../../src/domain/rules';
import type { Line } from '../../src/domain/types';
import { LocalRepository } from '../../src/data/repository';
const customer = accounts[0]!,
  other = accounts[1]!,
  admin = accounts[2]!;
const date = shiftDay(today(), 6);
const dress: Line = { productId: 'vestido-amatista', variantId: 'vestido-amatista-s', mode: 'rent' };
const bag: Line = { productId: 'clutch-luz', variantId: 'clutch-luz-u', mode: 'buy' };
const order = (id: string, lines: Line[] = [dress], day = date) => ({
  id,
  eventDate: day,
  from: day,
  to: day,
  delivery: 'Showroom' as const,
  address: '',
  accepted: true,
  lines,
});
it('rechaza dobles reservas y extensiones que invaden el margen operativo', () => {
  const state = seed();
  confirmOrder(state, customer, order('first'));
  expect(() => confirmOrder(state, other, order('double'))).toThrow(/disponible/);
  expect(() => confirmOrder(state, other, order('margin', [dress], shiftDay(date, 1)))).toThrow(
    /disponible/,
  );
  confirmOrder(state, other, order('later', [dress], shiftDay(date, 4)));
  expect(() => extendOrder(state, admin, 'first', shiftDay(date, 3))).toThrow(/coincide/);
});
it('confirma un carrito mixto una vez y bloquea una selección agotada sin efectos parciales', () => {
  const state = seed();
  const input = order('mixed', [dress, bag]);
  const result = confirmOrder(state, customer, input);
  expect(confirmOrder(state, customer, input)).toEqual(result);
  expect(result.payment).toBe('Simulado');
  expect(result.total).toBe(566500);
  expect(state.units.filter((x) => x.state === 'Vendida')).toHaveLength(1);
  expect(() => confirmOrder(state, other, input)).toThrow(/cuenta/);
  expect(() => confirmOrder(state, other, order('failed', [dress, bag], shiftDay(date, 7)))).toThrow(
    /disponible/,
  );
  expect(state.orders.some((x) => x.id === 'failed')).toBe(false);
});
it('solo libera una devolución después de aprobar ATTIRA Care', () => {
  const state = seed();
  confirmOrder(state, customer, order('care'));
  for (const status of [
    'En preparación',
    'Listo para recoger',
    'Entregado',
    'Pendiente de devolución',
    'Devuelto',
  ] as const)
    setDelivery(state, admin, 'care', status);
  const care = state.care.find((x) => x.orderId === 'care')!;
  const fields = {
    provider: 'Proveedor ilustrativo',
    notes: '',
    cost: 0,
    assignee: 'Calidad',
    estimate: '',
    passed: false,
  };
  for (let i = 0; i < 5; i++) advanceCare(state, admin, care.id, fields);
  expect(care.state).toBe('Control de calidad');
  expect(availableUnits(state, dress, { from: date, to: date })).toHaveLength(0);
  expect(() => advanceCare(state, admin, care.id, fields)).toThrow(/aprobación/);
  advanceCare(state, admin, care.id, { ...fields, passed: true });
  expect(availableUnits(state, dress, { from: date, to: date })).toHaveLength(1);
  expect(state.orders.find((x) => x.id === 'care')?.state).toBe('Completado');
});
it('separa la cita del inventario y valida cupo y propiedad', () => {
  const state = seed();
  const input = {
    date,
    time: '11:00',
    occasion: 'Boda',
    reason: 'Prueba',
    lines: [dress],
    share: false,
  };
  const appt = saveAppointment(state, customer, input);
  expect(availableUnits(state, dress, { from: date, to: date })).toHaveLength(1);
  saveAppointment(state, other, input);
  expect(() => saveAppointment(state, customer, input)).toThrow(/capacidad/);
  expect(() => saveAppointment(state, other, { ...input, id: appt.id })).toThrow(/cuenta/);
  expect(() => setDelivery(state, customer, 'AT-DEMO-RES', 'En preparación')).toThrow(/permiso/);
});
it('registra ajustes reversibles y aplica su transición administrativa', () => {
  const state = seed();
  const input = {
    productId: dress.productId,
    type: 'Ruedo',
    date,
    notes: '',
    permanent: true,
    mode: 'rent' as const,
    share: false,
  };
  expect(() => requestAlteration(state, customer, input)).toThrow(/reversibles/);
  requestAlteration(state, customer, { ...input, permanent: false });
  const adjustment = state.alterations[0]!;
  updateAlteration(state, admin, adjustment.id, 'Pendiente de evaluación', 'Sastrería', 0);
  expect(adjustment.state).toBe('Pendiente de evaluación');
});
it('persiste el carrito y descarta una transacción fallida', async () => {
  const data = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
  const repository = new LocalRepository(storage);
  await repository.transact((state) => {
    state.customers[customer.id]!.cart = [dress];
  });
  await expect(
    repository.transact((state) => {
      state.customers[customer.id]!.cart = [];
      throw Error('Error de prueba');
    }),
  ).rejects.toThrow();
  expect(new LocalRepository(storage).read().customers[customer.id]?.cart).toEqual([dress]);
  await repository.reset();
  expect(repository.read().customers[customer.id]?.cart).toEqual([]);
});
