import { expect, it } from 'vitest';
import { seed } from '../../src/data/demo';
import {
  availableUnits,
  money,
  normalize,
  padded,
  recommend,
  shiftDay,
  suggest,
  today,
  totalFor,
  validDate,
  validMeasures,
} from '../../src/domain/rules';
import type { Body } from '../../src/domain/types';
it('formatea DOP y normaliza acentos', () => {
  expect(normalize(' Traje AtlÁntico ')).toBe('traje atlantico');
  expect(money(320000)).toMatch(/3[,\.]200/);
});
it('valida fechas y aplica margen incluso al cambiar de mes', () => {
  expect(validDate('2026-02-29')).toBe(false);
  expect(padded({ from: '2028-02-29', to: '2028-03-31' })).toEqual({
    from: '2028-02-28',
    to: '2028-04-01',
  });
});
it('distingue el estado actual de la disponibilidad futura', () => {
  const state = seed(),
    line = { productId: 'traje-grafito', variantId: 'traje-grafito-l', mode: 'rent' } as const;
  const future = shiftDay(today(), 18);
  expect(availableUnits(state, line, { from: today(), to: today() })).toHaveLength(0);
  expect(availableUnits(state, line, { from: future, to: future })).toHaveLength(1);
  state.blocks.push({
    id: 'test',
    unitId: 'traje-grafito-l-rent-01',
    reason: 'Control',
    from: future,
    to: future,
  });
  expect(availableUnits(state, line, { from: future, to: future })).toHaveLength(0);
});
it('cambia la recomendación según las medidas y rechaza valores inválidos', () => {
  const product = seed().products[0]!;
  const body: Body = { preference: 'Regular', measures: { chest: 82, waist: 63, hip: 90 }, updated: '' };
  expect(recommend(product, body)?.variant.size).toBe('S');
  expect(
    recommend(product, { ...body, measures: { chest: 100, waist: 81, hip: 108 } })?.variant.size,
  ).toBe('XL');
  expect(recommend(product)).toBeUndefined();
  expect(validMeasures({ height: 10 })).toBe(false);
  expect(validMeasures({ height: 172, chest: 90 })).toBe(true);
});
it('sugiere looks disponibles dentro del presupuesto', () => {
  const state = seed(),
    date = shiftDay(today(), 4);
  const looks = suggest(state, { occasion: 'Boda', mode: 'rent', category: 'Mujer', date, max: 520000 });
  expect(looks[0]!.length).toBeGreaterThan(1);
  for (const look of looks) {
    expect(totalFor(state, look)).toBeLessThanOrEqual(520000);
    for (const line of look)
      expect(availableUnits(state, line, { from: date, to: date }).length).toBeGreaterThan(0);
  }
});
