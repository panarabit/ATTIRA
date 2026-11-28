import type { Account, Category, Cut, Product, State, Tier, Unit, Variant } from '../domain/types';
import { occasions, shiftDay, today } from '../domain/rules';
import { cutLabels } from '../domain/garments';

type Model = [string, string, string, string, Cut, string, Tier, number];
const models: Model[] = [
  ['vestido-amatista', 'Vestido Amatista', 'Borgoña', '#742638', 'dress', 'Satén', 'Signature', 3200],
  [
    'vestido-esmeralda',
    'Vestido Esmeralda',
    'Verde esmeralda',
    '#15463b',
    'dress',
    'Satén',
    'Signature',
    3600,
  ],
  ['vestido-nocturno', 'Vestido Nocturno', 'Azul noche', '#283a66', 'dress', 'Tul', 'Premium', 4800],
  ['midi-perla', 'Midi Perla', 'Champán', '#d0b797', 'dress', 'Satén', 'Essential', 2500],
  ['midi-rosa', 'Midi Rosa', 'Rosa empolvado', '#a7706e', 'dress', 'Crepé', 'Essential', 2500],
  ['vestido-iris', 'Vestido Iris', 'Negro', '#24252a', 'dress', 'Crepé', 'Signature', 3500],
  ['sastre-marfil', 'Sastre Marfil', 'Marfil', '#e2d4be', 'suit', 'Gabardina', 'Signature', 3900],
  ['vestido-alba', 'Vestido Alba', 'Terracota', '#a74f32', 'dress', 'Crepé', 'Essential', 2400],
  ['midi-azul', 'Midi Azul', 'Azul cobalto', '#214398', 'dress', 'Crepé', 'Essential', 2600],
  ['vestido-ciruela', 'Vestido Ciruela', 'Ciruela', '#593148', 'dress', 'Satén', 'Premium', 4200],
  ['mono-cacao', 'Mono Cacao', 'Chocolate', '#553a30', 'jumpsuit', 'Crepé', 'Signature', 3000],
  ['vestido-olivo', 'Vestido Olivo', 'Oliva', '#57573a', 'dress', 'Crepé', 'Essential', 2400],
  [
    'esmoquin-medianoche',
    'Esmoquin Medianoche',
    'Negro',
    '#24252a',
    'suit',
    'Lana fría',
    'Premium',
    4500,
  ],
  ['traje-arena', 'Traje Arena', 'Arena', '#b1987b', 'suit', 'Lino', 'Signature', 3900],
  [
    'traje-atlantico',
    'Traje Atlántico',
    'Azul noche',
    '#283a66',
    'suit',
    'Lana fría',
    'Signature',
    3800,
  ],
  ['traje-grafito', 'Traje Grafito', 'Grafito', '#47474b', 'suit', 'Lana fría', 'Essential', 3300],
  ['blazer-borgona', 'Blazer Borgoña', 'Borgoña', '#742638', 'blazer', 'Gabardina', 'Signature', 2400],
  ['camisa-nacar', 'Camisa Nácar', 'Marfil', '#e2d4be', 'shirt', 'Algodón', 'Essential', 1100],
  [
    'pantalon-pizarra',
    'Pantalón Pizarra',
    'Grafito',
    '#47474b',
    'trousers',
    'Gabardina',
    'Essential',
    1300,
  ],
  ['traje-olivo', 'Traje Olivo', 'Oliva', '#57573a', 'suit', 'Gabardina', 'Signature', 3700],
  ['clutch-luz', 'Clutch Luz', 'Champán', '#d0b797', 'bag', 'Satén', 'Signature', 850],
  ['aretes-gota', 'Aretes Gota', 'Bronce', '#b48c69', 'jewelry', 'Metal', 'Essential', 550],
  ['pajarita-noche', 'Pajarita Noche', 'Negro', '#24252a', 'tie', 'Seda', 'Essential', 500],
  ['gemelos-plata', 'Gemelos Plata', 'Plata', '#a4a29f', 'cufflinks', 'Metal', 'Premium', 750],
];
const expansion: [Category, ...Model][] = [
  [
    'Mujer',
    'blusa-almendra',
    'Blusa Almendra',
    'Marfil',
    '#e6d8be',
    'shirt',
    'Satén',
    'Essential',
    1150,
  ],
  [
    'Hombre',
    'camisa-cielo',
    'Camisa Cielo',
    'Azul claro',
    '#a1bdd4',
    'shirt',
    'Algodón',
    'Essential',
    1150,
  ],
  ['Mujer', 'blusa-borgona', 'Blusa Borgoña', 'Borgoña', '#742638', 'shirt', 'Crepé', 'Signature', 1450],
  [
    'Mujer',
    'blazer-marfil',
    'Blazer Marfil',
    'Marfil',
    '#e2d4be',
    'blazer',
    'Gabardina',
    'Signature',
    2350,
  ],
  [
    'Mujer',
    'falda-terracota',
    'Falda Terracota',
    'Terracota',
    '#a74f32',
    'skirt',
    'Crepé',
    'Signature',
    1700,
  ],
  ['Mujer', 'falda-perla', 'Falda Perla', 'Champán', '#d0b797', 'skirt', 'Satén', 'Essential', 1500],
  [
    'Mujer',
    'pantalon-marfil',
    'Pantalón Marfil',
    'Marfil',
    '#e2d4be',
    'trousers',
    'Gabardina',
    'Signature',
    1550,
  ],
  [
    'Hombre',
    'pantalon-arena',
    'Pantalón Arena',
    'Arena',
    '#b1987b',
    'trousers',
    'Lino',
    'Essential',
    1400,
  ],
  [
    'Accesorios',
    'aretes-aro',
    'Aretes Aro Dorado',
    'Dorado',
    '#c8a350',
    'jewelry',
    'Metal',
    'Essential',
    650,
  ],
  [
    'Accesorios',
    'aretes-cristal',
    'Aretes Cristal',
    'Plata',
    '#b8bcc5',
    'jewelry',
    'Cristal',
    'Signature',
    850,
  ],
  [
    'Accesorios',
    'collar-perla',
    'Collar Perla',
    'Marfil',
    '#ede2cd',
    'necklace',
    'Perlas',
    'Signature',
    950,
  ],
  ['Accesorios', 'collar-luz', 'Collar Luz', 'Dorado', '#c7a156', 'necklace', 'Metal', 'Essential', 700],
  [
    'Accesorios',
    'pulsera-dorada',
    'Pulsera Dorada',
    'Dorado',
    '#c8a350',
    'bracelet',
    'Metal',
    'Essential',
    550,
  ],
  [
    'Accesorios',
    'bolso-olivo',
    'Bolso Olivo',
    'Verde oliva',
    '#5a6042',
    'bag',
    'Cuero',
    'Signature',
    900,
  ],
];
const productDescription: Record<Cut, string> = {
  dress:
    'Una silueta fluida con un acabado cuidado. Combínala con accesorios discretos para una ocasión especial.',
  suit: 'Dos piezas de líneas definidas. Añade una camisa formal y un accesorio para completar el conjunto.',
  blazer:
    'Una capa estructurada para elevar un conjunto formal. Llévalo con camisa y pantalón de vestir.',
  shirt: 'Camisa formal de tacto suave y cuello definido para llevar bajo un traje.',
  trousers: 'Pantalón de vestir con línea recta y acabado limpio.',
  skirt: 'Falda midi con caída suave y cintura definida.',
  jumpsuit: 'Conjunto de una pieza con cintura definida y pernera amplia.',
  bag: 'Cartera de mano compacta para llevar lo esencial durante el evento.',
  jewelry: 'Pendientes con un acabado cálido y una silueta alargada.',
  necklace: 'Collar con un acabado delicado para acompañar escotes y cuellos abiertos.',
  bracelet: 'Pulsera pulida para llevar con mangas cortas o puños abiertos.',
  tie: 'Pajarita de textura satinada para acompañar un conjunto formal.',
  cufflinks: 'Gemelos de líneas limpias para puños de camisa formal.',
};
function catalogProduct(
  [id, name, color, hex, cut, material, tier, price]: Model,
  category: Category,
  image: string,
  index: number,
): Product {
  const style =
    cut === 'dress' && index % 3 === 0 ? 'Editorial' : index % 3 === 1 ? 'Romántico' : 'Clásico';
  const variants: Variant[] =
    category === 'Accesorios'
      ? [{ id: id + '-u', size: 'Única', measures: {} }]
      : ['S', 'M', 'L', 'XL'].map((size, i) => {
          const masculine = category === 'Hombre';
          const measures = {
            chest: (masculine ? 99 : 88) + 6 * i,
            waist: (masculine ? 82 : 68) + 6 * i,
            hip: (masculine ? 99 : 95) + 6 * i,
            shoulder: (masculine ? 44 : 36) + 2 * i,
            sleeve: 59 + 2 * i,
            inseam: 76 + 2 * i,
            neck: 37 + 2 * i,
            thigh: 56 + 3 * i,
          };
          return { id: id + '-' + size.toLowerCase(), size, measures };
        });
  const productOccasions =
    category === 'Accesorios'
      ? occasions
      : [
          ...new Set([
            'Boda',
            index % 2 === 0 ? 'Gala' : 'Graduación',
            cut === 'dress' ? 'Celebración especial' : 'Evento corporativo',
            index % 3 === 0 ? 'Cena formal' : 'Cumpleaños',
          ]),
        ];
  return {
    id,
    name,
    category,
    subcategory: id === 'esmoquin-medianoche' ? 'Esmoquin' : cutLabels[cut],
    cut,
    color,
    hex,
    material,
    tier,
    style,
    occasions: productOccasions,
    prices: { rent: price * 100, buy: price * 290 },
    description: productDescription[cut],
    stretch: material === 'Crepé' ? 1 : 0,
    variants,
    image,
  };
}
const expandedProducts = expansion.map(([category, ...model], index) =>
  catalogProduct(model, category, '/images/catalog/' + model[0] + '.webp', models.length + index),
);
export const demoProducts: Product[] = [
  ...models.map((item, index) =>
    catalogProduct(
      item,
      index < 12 ? 'Mujer' : index < 20 ? 'Hombre' : 'Accesorios',
      '/images/model-' + String(index + 1).padStart(2, '0') + '.jpg',
      index,
    ),
  ),
  ...expandedProducts,
];
export const accounts: Account[] = [
  { id: 'demo-ada', name: 'Cliente Lucía', role: 'customer' },
  { id: 'demo-luis', name: 'Cliente Manuel', role: 'customer' },
  { id: 'staff-admin', name: 'Administración', role: 'admin' },
  { id: 'staff-advice', name: 'Asesoría', role: 'advisor' },
  { id: 'staff-sales', name: 'Ventas', role: 'sales' },
  { id: 'staff-tailor', name: 'Ajustes', role: 'tailor' },
  { id: 'staff-stock', name: 'Inventario', role: 'inventory' },
  { id: 'staff-log', name: 'Logística', role: 'logistics' },
  { id: 'staff-quality', name: 'Calidad', role: 'quality' },
  { id: 'staff-manager', name: 'Gerencia', role: 'manager' },
];
export const emptyCustomer = () => ({ cart: [], looks: [], favorites: [] });
export function customerDisplayName(state: State, id: string) {
  const customer = state.customers[id];
  if (!customer) return 'Perfil anonimizado';
  return customer.name || accounts.find((account) => account.id === id)?.name || 'Cliente registrado';
}
function initialUnits(products: Product[]): Unit[] {
  return products.flatMap((product) =>
    product.variants.flatMap((variant) =>
      (['rent', 'buy'] as const).map((mode) => ({
        id: variant.id + '-' + mode + '-01',
        productId: product.id,
        variantId: variant.id,
        mode,
        state: 'Disponible' as const,
        quality: true,
      })),
    ),
  );
}
const demoCatalogRevision = 2;

export function extendDemoInventory(state: State): State {
  if ((state.demoCatalogRevision ?? 1) >= demoCatalogRevision) return state;
  const known = new Set(state.products.map(({ id }) => id));
  const additions = structuredClone(expandedProducts.filter(({ id }) => !known.has(id)));
  const knownUnits = new Set(state.units.map(({ id }) => id));
  state.products.push(...additions);
  state.units.push(...initialUnits(additions).filter(({ id }) => !knownUnits.has(id)));
  state.demoCatalogRevision = demoCatalogRevision;
  return state;
}

export function seed(): State {
  const date = today();
  const products = structuredClone(demoProducts);
  const units = initialUnits(products);
  for (const unit of units) {
    if (unit.productId === 'vestido-olivo') {
      unit.state = 'Fuera de servicio';
      unit.quality = false;
    }
    if (unit.id === 'vestido-nocturno-xl-rent-01') {
      unit.state = 'En limpieza';
      unit.quality = false;
    }
    if (unit.id === 'vestido-iris-s-rent-01') {
      unit.state = 'Reservada';
    }
    if (unit.id === 'traje-grafito-l-rent-01') {
      unit.state = 'En alquiler';
    }
  }
  return {
    demoCatalogRevision,
    products,
    units,
    blocks: [],
    customers: Object.fromEntries(
      accounts.filter((x) => x.role === 'customer').map((x) => [x.id, emptyCustomer()]),
    ),
    appointments: [],
    alterations: [],
    logs: [],
    analytics: {},
    providers: ['Proveedor ilustrativo'],
    orders: [
      {
        id: 'AT-DEMO-RES',
        owner: 'demo-luis',
        from: shiftDay(date, 8),
        to: shiftDay(date, 10),
        eventDate: shiftDay(date, 9),
        created: date,
        total: 350000,
        delivery: 'Showroom',
        address: '',
        payment: 'Simulado',
        state: 'Confirmado',
        history: ['Reserva de demostración'],
        lines: [
          {
            productId: 'vestido-iris',
            variantId: 'vestido-iris-s',
            unitId: 'vestido-iris-s-rent-01',
            price: 350000,
            mode: 'rent',
          },
        ],
      },
      {
        id: 'AT-DEMO-ALQ',
        owner: 'demo-luis',
        from: shiftDay(date, -2),
        to: shiftDay(date, 2),
        eventDate: date,
        created: date,
        total: 330000,
        delivery: 'Showroom',
        address: '',
        payment: 'Simulado',
        state: 'Entregado',
        history: ['Alquiler de demostración'],
        lines: [
          {
            productId: 'traje-grafito',
            variantId: 'traje-grafito-l',
            unitId: 'traje-grafito-l-rent-01',
            price: 330000,
            mode: 'rent',
          },
        ],
      },
    ],
    care: [
      {
        id: 'CARE-DEMO',
        unitId: 'vestido-nocturno-xl-rent-01',
        state: 'En limpieza',
        provider: 'Proveedor ilustrativo',
        notes: 'Caso de demostración',
        date,
        assignee: 'Calidad',
        cost: 0,
        estimate: '',
        history: ['En limpieza'],
      },
    ],
  };
}
