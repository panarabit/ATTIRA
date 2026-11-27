import type {
  Body,
  Category,
  Cut,
  Line,
  Measures,
  Mode,
  Product,
  Range,
  State,
  Variant,
  Zone,
} from './types';

export const occasions = [
  'Boda',
  'Graduación',
  'Gala',
  'Cena formal',
  'Evento corporativo',
  'Cumpleaños',
  'Celebración especial',
];
export const categories: Category[] = ['Mujer', 'Hombre', 'Accesorios'];
export const tiers = ['Essential', 'Signature', 'Premium'] as const;
export const zoneNames: Record<Zone, string> = {
  height: 'Estatura',
  chest: 'Pecho o busto',
  waist: 'Cintura',
  hip: 'Cadera',
  shoulder: 'Hombros',
  torso: 'Largo de torso',
  arm: 'Largo de brazo',
  sleeve: 'Largo de manga',
  neck: 'Cuello',
  inseam: 'Entrepierna',
  leg: 'Largo exterior de pierna',
  thigh: 'Muslo',
  bicep: 'Contorno de brazo',
};
export const zoneLimits: Record<Zone, [number, number]> = {
  height: [100, 240],
  chest: [40, 220],
  waist: [35, 220],
  hip: [40, 240],
  shoulder: [22, 85],
  torso: [25, 100],
  arm: [25, 100],
  sleeve: [25, 100],
  neck: [22, 80],
  inseam: [35, 140],
  leg: [40, 170],
  thigh: [20, 120],
  bicep: [15, 90],
};
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
export function shiftDay(date: string, days: number) {
  if (!validDate(date)) throw new Error('Elige una fecha válida.');
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
export const dayLabel = (date: string) =>
  validDate(date)
    ? new Intl.DateTimeFormat('es-DO', { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(date + 'T00:00:00Z'),
      )
    : '—';
export const money = (cents: number) =>
  new Intl.NumberFormat('es-DO', {
    style: 'currency',
    currency: 'DOP',
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
export const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
export const modeLabel = (mode: Mode) => (mode === 'rent' ? 'Alquiler' : 'Compra');
export const sameLine = (a: Line, b: Line) =>
  a.productId === b.productId && a.variantId === b.variantId && a.mode === b.mode;
export const priceOf = (product: Product, mode?: Mode) =>
  mode ? product.prices[mode] : (product.prices.rent ?? product.prices.buy);
export const overlaps = (a: Range, b: Range) => a.from <= b.to && b.from <= a.to;
export const padded = (range: Range): Range => ({
  from: shiftDay(range.from, -1),
  to: shiftDay(range.to, 1),
});
export const rangeFor = (date: string) => ({ from: date || today(), to: date || today() });
export const rentalActive = (state: string) => !['Cancelado', 'Devuelto', 'Completado'].includes(state);
export function availableUnits(state: State, line: Line, range: Range, ignoreOrder?: string) {
  const product = state.products.find((x) => x.id === line.productId);
  if (
    !product ||
    product.archived ||
    product.prices[line.mode] === undefined ||
    !product.variants.some((x) => x.id === line.variantId)
  )
    return [];
  if (!validDate(range.from) || !validDate(range.to) || range.from > range.to) return [];
  const requested = line.mode === 'rent' ? padded(range) : range;
  return state.units.filter((unit) => {
    if (
      unit.productId !== line.productId ||
      unit.variantId !== line.variantId ||
      unit.mode !== line.mode ||
      !unit.quality
    )
      return false;
    if (state.blocks.some((block) => block.unitId === unit.id && overlaps(block, requested)))
      return false;
    if (line.mode === 'buy') return unit.state === 'Disponible';
    const bookings = state.orders.filter(
      (order) =>
        rentalActive(order.state) &&
        order.lines.some((item) => item.mode === 'rent' && item.unitId === unit.id),
    );
    const schedulable =
      unit.state === 'Disponible' ||
      (['Reservada', 'En preparación', 'En alquiler'].includes(unit.state) && bookings.length > 0);
    if (!schedulable) return false;
    if (
      unit.state === 'En alquiler' &&
      bookings.some((order) => order.to < today() && order.state === 'Entregado')
    )
      return false;
    return !bookings.some((order) => order.id !== ignoreOrder && overlaps(padded(order), requested));
  });
}
const bands: Partial<Record<Cut, Partial<Record<Zone, [number, number]>>>> = {
  dress: { chest: [2, 9], waist: [2, 8], hip: [3, 10], shoulder: [0, 4] },
  suit: {
    chest: [7, 15],
    waist: [3, 10],
    hip: [4, 12],
    shoulder: [1, 4],
    sleeve: [-2, 2],
    inseam: [-2, 3],
  },
  blazer: { chest: [8, 17], waist: [5, 13], shoulder: [1, 4], sleeve: [-2, 2] },
  shirt: { chest: [6, 16], waist: [5, 15], shoulder: [0, 5], neck: [1, 3], sleeve: [-2, 3] },
  trousers: { waist: [2, 7], hip: [3, 10], thigh: [4, 12], inseam: [-2, 3] },
  skirt: { waist: [2, 7], hip: [3, 10] },
  jumpsuit: { chest: [3, 10], waist: [2, 9], hip: [4, 12], inseam: [-2, 3] },
};
export function fit(product: Product, variant: Variant, body?: Body) {
  const shift = body?.preference === 'Holgado' ? 2 : body?.preference === 'Entallado' ? -1 : 0;
  const rows = (Object.entries(bands[product.cut] ?? {}) as [Zone, [number, number]][]).map(
    ([zone, [min, max]]) => {
      const measurement = body?.measures[zone];
      const garment = variant.measures[zone];
      const longitudinal = zone === 'sleeve' || zone === 'inseam' || zone === 'shoulder';
      const lower = min + (longitudinal ? 0 : shift - product.stretch);
      const upper = max + (longitudinal ? 0 : shift);
      const gap =
        measurement !== undefined && garment !== undefined
          ? Number((garment - measurement).toFixed(1))
          : undefined;
      const penalty =
        gap === undefined ? 0 : gap < lower ? (lower - gap) * 1.6 : Math.max(0, gap - upper);
      const status =
        gap === undefined
          ? 'Medida pendiente'
          : penalty === 0
            ? 'Holgura adecuada'
            : longitudinal
              ? 'Comprobar largo o ajuste'
              : gap < lower
                ? 'Posiblemente ajustado'
                : 'Posiblemente holgado';
      return { zone, gap, penalty, status, lower, upper };
    },
  );
  return {
    rows,
    count: rows.filter((row) => row.gap !== undefined).length,
    penalty: rows.reduce((sum, row) => sum + row.penalty, 0),
  };
}
export function recommend(product: Product, body?: Body) {
  const results = product.variants
    .map((variant) => ({ variant, ...fit(product, variant, body) }))
    .filter((x) => x.count > 0);
  return results.sort((a, b) => b.count - a.count || a.penalty - b.penalty)[0];
}
export function validMeasures(measures: Measures) {
  const entries = Object.entries(measures);
  return (
    entries.length > 0 &&
    entries.every(([key, value]) => {
      const range = zoneLimits[key as Zone];
      return (
        !!range &&
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= range[0] &&
        value <= range[1]
      );
    })
  );
}
export function totalFor(state: State, lines: Line[]) {
  return lines.reduce(
    (total, line) =>
      total + (state.products.find((product) => product.id === line.productId)?.prices[line.mode] ?? 0),
    0,
  );
}
export function suggest(
  state: State,
  filters: {
    occasion: string;
    date: string;
    mode: Mode;
    max: number;
    category?: string;
    style?: string;
    color?: string;
    body?: Body;
  },
) {
  const select = (product: Product) => {
    const best = recommend(product, filters.body);
    const sorted = best
      ? [best.variant, ...product.variants.filter((x) => x.id !== best.variant.id)]
      : product.variants;
    return sorted
      .map((variant) => ({ productId: product.id, variantId: variant.id, mode: filters.mode }))
      .find((line) => availableUnits(state, line, rangeFor(filters.date)).length > 0);
  };
  const choices = state.products
    .filter(
      (product) =>
        !product.archived &&
        (!filters.occasion || product.occasions.includes(filters.occasion)) &&
        (product.prices[filters.mode] ?? Infinity) <= filters.max,
    )
    .map((product) => ({
      product,
      line: select(product),
      score:
        Number(Boolean(filters.color && product.color === filters.color)) * 3 +
        Number(Boolean(filters.style && product.style === filters.style)) * 2 -
        (recommend(product, filters.body)?.penalty ?? 0) / 10,
    }))
    .filter((choice): choice is typeof choice & { line: Line } => !!choice.line)
    .sort((a, b) => b.score - a.score);
  const components = choices.filter(
    (x) => x.product.category === 'Accesorios' || ['shirt', 'trousers'].includes(x.product.cut),
  );
  return choices
    .filter(
      (x) =>
        x.product.category !== 'Accesorios' &&
        (!filters.category || x.product.category === filters.category) &&
        !['shirt', 'trousers'].includes(x.product.cut),
    )
    .slice(0, 6)
    .map(({ product, line }) => {
      const lines = [line];
      const slots: Cut[] =
        product.category === 'Mujer'
          ? ['bag', 'jewelry']
          : product.cut === 'blazer'
            ? ['shirt', 'trousers', 'tie']
            : ['shirt', 'tie', 'cufflinks'];
      for (const slot of slots) {
        const choice = components.find(
          (x) => x.product.cut === slot && totalFor(state, [...lines, x.line]) <= filters.max,
        );
        if (choice) lines.push(choice.line);
      }
      return lines;
    });
}
