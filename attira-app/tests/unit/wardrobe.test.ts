import { expect, it } from 'vitest';
import { demoProducts, extendDemoInventory, seed } from '../../src/data/demo';
import { addToLook, photoLayers } from '../../src/domain/garments';
import type { Line } from '../../src/domain/types';

it('combina la camisa con las dos piezas del traje y conserva los accesorios por tipo', () => {
  const look = ['camisa-cielo', 'traje-arena', 'collar-luz', 'aretes-cristal'].reduce<Line[]>(
    (lines, productId) => {
      const product = demoProducts.find(({ id }) => id === productId)!;
      return addToLook(demoProducts, lines, {
        productId,
        variantId: product.variants[0]!.id,
        mode: 'rent',
      });
    },
    [],
  );
  expect(look.map(({ productId }) => productId)).toEqual([
    'camisa-cielo',
    'traje-arena',
    'collar-luz',
    'aretes-cristal',
  ]);
  expect(
    photoLayers(look.map(({ productId }) => demoProducts.find(({ id }) => id === productId)!)).map(
      ({ area }) => area,
    ),
  ).toEqual(['lower', 'upper', 'outer', 'accessory', 'accessory']);
  expect(
    addToLook(demoProducts, look, {
      productId: 'vestido-amatista',
      variantId: 'vestido-amatista-s',
      mode: 'rent',
    }).map(({ productId }) => productId),
  ).toEqual(['collar-luz', 'aretes-cristal', 'vestido-amatista']);
});

it('añade el catálogo nuevo a perfiles existentes sin duplicar unidades ni perder movimientos', () => {
  const state = seed();
  state.demoCatalogRevision = undefined;
  const original = new Set(state.products.slice(0, 24).map(({ id }) => id));
  state.products = state.products.filter(({ id }) => original.has(id));
  state.units = state.units.filter(({ productId }) => original.has(productId));
  state.products[0]!.archived = true;
  const orders = structuredClone(state.orders);
  extendDemoInventory(extendDemoInventory(state));
  expect(state.products).toHaveLength(38);
  expect(state.units).toHaveLength(244);
  expect(state.products[0]!.archived).toBe(true);
  expect(state.orders).toEqual(orders);
});
