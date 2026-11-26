import type { Role } from '../../domain/types';

export const areas: { id: string; label: string; roles: Role[] }[] = [
  {
    id: 'dashboard',
    label: 'Resumen',
    roles: ['advisor', 'sales', 'tailor', 'inventory', 'logistics', 'quality', 'manager'],
  },
  { id: 'productos', label: 'Catálogo', roles: ['inventory'] },
  { id: 'inventario', label: 'Inventario', roles: ['inventory', 'quality'] },
  { id: 'reservas', label: 'Reservas', roles: ['sales', 'logistics'] },
  { id: 'ventas', label: 'Ventas', roles: ['sales', 'logistics'] },
  { id: 'alquileres', label: 'Alquileres', roles: ['sales', 'logistics'] },
  { id: 'citas', label: 'Citas', roles: ['advisor', 'sales'] },
  { id: 'clientes', label: 'Clientes', roles: ['advisor', 'sales'] },
  { id: 'ajustes', label: 'Ajustes', roles: ['tailor', 'sales'] },
  { id: 'care', label: 'ATTIRA Care', roles: ['quality', 'inventory'] },
  { id: 'logistica', label: 'Logística', roles: ['logistics', 'sales'] },
  { id: 'finanzas', label: 'Finanzas', roles: ['manager'] },
  { id: 'analitica', label: 'Analítica', roles: ['manager'] },
  { id: 'configuracion', label: 'Configuración', roles: [] },
];
export const canAccess = (role: Role, tab: string) =>
  areas.some((x) => x.id === tab && (role === 'admin' || x.roles.includes(role)));
