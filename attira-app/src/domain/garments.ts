import type { Cut, Line, Product } from './types';

export const cutLabels: Record<Cut, string> = {
  dress: 'Vestidos',
  suit: 'Trajes completos',
  blazer: 'Blazers',
  shirt: 'Camisas y blusas',
  trousers: 'Pantalones',
  skirt: 'Faldas',
  jumpsuit: 'Monos',
  bag: 'Carteras',
  jewelry: 'Aretes',
  necklace: 'Collares',
  bracelet: 'Pulseras',
  tie: 'Pajaritas',
  cufflinks: 'Gemelos',
};

export type AccessoryCut = 'bag' | 'jewelry' | 'necklace' | 'bracelet' | 'tie' | 'cufflinks';
const accessories: ReadonlySet<Cut> = new Set<AccessoryCut>([
  'bag',
  'jewelry',
  'necklace',
  'bracelet',
  'tie',
  'cufflinks',
]);
export const isAccessory = (cut: Cut): cut is AccessoryCut => accessories.has(cut);

const slots: Record<Exclude<Cut, AccessoryCut>, readonly string[]> = {
  dress: ['upper', 'lower', 'outer'],
  jumpsuit: ['upper', 'lower', 'outer'],
  suit: ['lower', 'outer'],
  blazer: ['outer'],
  shirt: ['upper'],
  trousers: ['lower'],
  skirt: ['lower'],
};
const occupies = (cut: Cut) => (isAccessory(cut) ? [cut] : slots[cut]);

export function addToLook(products: readonly Product[], lines: readonly Line[], next: Line): Line[] {
  const product = products.find((item) => item.id === next.productId && !item.archived);
  if (!product) return [...lines];
  const incoming = occupies(product.cut);
  return [
    ...lines.filter((line) => {
      const previous = products.find((item) => item.id === line.productId && !item.archived);
      return previous && !occupies(previous.cut).some((slot) => incoming.includes(slot));
    }),
    next,
  ];
}

export type PhotoLayer = { product: Product; area: 'lower' | 'upper' | 'outer' | 'full' | 'accessory' };
const layerOrder: Record<PhotoLayer['area'], number> = {
  lower: 0,
  upper: 1,
  full: 2,
  outer: 3,
  accessory: 4,
};

export function photoLayers(products: readonly Product[]): PhotoLayer[] {
  return products
    .flatMap<PhotoLayer>((product) => {
      if (isAccessory(product.cut)) return [{ product, area: 'accessory' }];
      switch (product.cut) {
        case 'suit':
          return [
            { product, area: 'lower' },
            { product, area: 'outer' },
          ];
        case 'blazer':
          return [{ product, area: 'outer' }];
        case 'shirt':
          return [{ product, area: 'upper' }];
        case 'trousers':
        case 'skirt':
          return [{ product, area: 'lower' }];
        default:
          return [{ product, area: 'full' }];
      }
    })
    .sort((a, b) => layerOrder[a.area] - layerOrder[b.area]);
}
