export type Mode = 'rent' | 'buy';
export type Category = 'Mujer' | 'Hombre' | 'Accesorios';
export type Cut =
  | 'dress'
  | 'suit'
  | 'blazer'
  | 'shirt'
  | 'trousers'
  | 'skirt'
  | 'jumpsuit'
  | 'bag'
  | 'jewelry'
  | 'necklace'
  | 'bracelet'
  | 'tie'
  | 'cufflinks';
export type Tier = 'Essential' | 'Signature' | 'Premium';
export type Zone =
  | 'height'
  | 'chest'
  | 'waist'
  | 'hip'
  | 'shoulder'
  | 'torso'
  | 'arm'
  | 'sleeve'
  | 'neck'
  | 'inseam'
  | 'leg'
  | 'thigh'
  | 'bicep';
export type Measures = Partial<Record<Zone, number>>;
export type FitPreference = 'Regular' | 'Entallado' | 'Holgado';
export interface Body {
  measures: Measures;
  preference: FitPreference;
  updated: string;
}
export interface Variant {
  id: string;
  size: string;
  measures: Measures;
}
export interface Product {
  id: string;
  name: string;
  category: Category;
  subcategory: string;
  cut: Cut;
  tier: Tier;
  color: string;
  hex: string;
  material: string;
  style: string;
  occasions: string[];
  description: string;
  prices: Partial<Record<Mode, number>>;
  stretch: number;
  variants: Variant[];
  image?: string;
  archived?: boolean;
}
export type UnitState =
  | 'Disponible'
  | 'Reservada'
  | 'En preparación'
  | 'En ajuste'
  | 'En alquiler'
  | 'Pendiente de devolución'
  | 'En inspección'
  | 'En limpieza'
  | 'En reparación'
  | 'Fuera de servicio'
  | 'Retirada'
  | 'Vendida';
export interface Unit {
  id: string;
  productId: string;
  variantId: string;
  mode: Mode;
  state: UnitState;
  quality: boolean;
}
export interface Range {
  from: string;
  to: string;
}
export interface Block extends Range {
  id: string;
  unitId: string;
  reason: string;
}
export interface Line {
  productId: string;
  variantId: string;
  mode: Mode;
}
export interface Look {
  id: string;
  name: string;
  lines: Line[];
  date?: string;
}
export interface Favorite {
  productId: string;
  group: string;
}
export type DeliveryState =
  | 'Confirmado'
  | 'En preparación'
  | 'Listo para recoger'
  | 'En camino'
  | 'Entregado'
  | 'Pendiente de devolución'
  | 'Devuelto'
  | 'Completado'
  | 'Cancelado';
export interface OrderLine extends Line {
  unitId: string;
  price: number;
}
export interface Order extends Range {
  id: string;
  owner: string;
  lines: OrderLine[];
  created: string;
  eventDate: string;
  delivery: 'Showroom' | 'Delivery';
  address: string;
  state: DeliveryState;
  payment: 'Simulado';
  total: number;
  history: string[];
  changeRequested?: boolean;
  notes?: string;
}
export type AppointmentState = 'Confirmada' | 'En preparación' | 'Preparada' | 'Atendida' | 'Cancelada';
export interface Appointment {
  id: string;
  owner: string;
  date: string;
  time: string;
  occasion: string;
  reason: string;
  lines: Line[];
  sharedMeasures?: Measures;
  state: AppointmentState;
  assignee: string;
}
export type CareState =
  | 'Inspección'
  | 'Enviado al proveedor'
  | 'En limpieza'
  | 'Recibido del proveedor'
  | 'Preparación'
  | 'Control de calidad'
  | 'Liberado';
export interface Care {
  id: string;
  unitId: string;
  orderId?: string;
  state: CareState;
  provider: string;
  notes: string;
  assignee: string;
  estimate: string;
  cost: number;
  date: string;
  history: string[];
}
export type AlterationState =
  | 'Solicitado'
  | 'Pendiente de evaluación'
  | 'Aprobado'
  | 'En proceso'
  | 'Completado'
  | 'Entregado'
  | 'Cancelado';
export interface Alteration {
  id: string;
  owner: string;
  productId: string;
  type: string;
  date: string;
  notes: string;
  permanent: boolean;
  mode: Mode;
  state: AlterationState;
  assignee: string;
  cost: number;
  measures?: Measures;
}
export interface Customer {
  body?: Body;
  cart: Line[];
  looks: Look[];
  favorites: Favorite[];
  name?: string;
  address?: string;
}
export type Role =
  | 'visitor'
  | 'customer'
  | 'advisor'
  | 'sales'
  | 'tailor'
  | 'inventory'
  | 'logistics'
  | 'quality'
  | 'admin'
  | 'manager';
export interface Account {
  id: string;
  name: string;
  role: Role;
  email?: string;
}
export interface Log {
  date: string;
  text: string;
  actor: string;
}
export interface State {
  demoCatalogRevision?: number;
  products: Product[];
  units: Unit[];
  blocks: Block[];
  orders: Order[];
  appointments: Appointment[];
  care: Care[];
  alterations: Alteration[];
  customers: Record<string, Customer>;
  logs: Log[];
  analytics: Record<string, number>;
  providers: string[];
}
