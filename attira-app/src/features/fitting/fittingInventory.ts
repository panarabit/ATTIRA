import { availableUnits, rangeFor, today, validDate } from '../../domain/rules';
import type { Line, Mode, State, Variant } from '../../domain/types';

type StockedVariant = { variant: Variant; units: number };

export function fittingStock(state: State, date: string) {
  const eligible = validDate(date) && date >= today();
  const range = rangeFor(date);
  return (line: Line) => (eligible ? availableUnits(state, line, range).length : 0);
}

export function fittingCatalog(
  state: State,
  { category, size, mode, date }: { category: string; size: string; mode: Mode; date: string },
) {
  const stock = fittingStock(state, date);
  return state.products.flatMap((product) => {
    if (product.archived || (category && product.category !== category)) return [];
    const variants = product.variants
      .filter((variant) => !size || variant.size === size)
      .map((variant) => ({
        variant,
        units: stock({ productId: product.id, variantId: variant.id, mode }),
      }));
    return variants.length
      ? [{ product, variants, available: variants.some(({ units }) => units > 0) }]
      : [];
  });
}

export function fittingVariant(variants: StockedVariant[], selected?: string, recommended?: string) {
  return (
    variants.find(({ variant }) => variant.id === selected) ??
    variants.find(({ variant, units }) => variant.id === recommended && units > 0) ??
    variants.find(({ units }) => units > 0) ??
    variants[0]
  );
}
