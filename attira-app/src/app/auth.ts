import { accounts } from '../data/demo';
import type { Account } from '../domain/types';
import { canAccess } from '../features/admin/adminAccess';

export type AccessEntry = 'customer' | 'admin';
export const demoAdminLogin = { username: 'admin', password: '1234' } as const;

export interface DemoCredential {
  accountId: string;
  entry: AccessEntry;
  email: string;
  code: string;
  summary: string;
}

export const demoCredentials: readonly DemoCredential[] = [
  {
    accountId: 'demo-ada',
    entry: 'customer',
    email: 'lucia@demo.attira.do',
    code: 'attira-cliente',
    summary: 'Colección, probador 3D, favoritos y looks guardados',
  },
  {
    accountId: 'demo-luis',
    entry: 'customer',
    email: 'manuel@demo.attira.do',
    code: 'attira-cliente',
    summary: 'Sastrería formal, reservas y seguimiento de pedidos',
  },
  {
    accountId: 'staff-admin',
    entry: 'admin',
    email: 'admin@demo.attira.do',
    code: 'attira-admin',
    summary: 'Dirección general · catálogo, inventario y todas las áreas',
  },
  {
    accountId: 'staff-stock',
    entry: 'admin',
    email: 'inventario@demo.attira.do',
    code: 'attira-admin',
    summary: 'Gestión de catálogo, variantes y unidades físicas',
  },
  {
    accountId: 'staff-advice',
    entry: 'admin',
    email: 'asesoria@demo.attira.do',
    code: 'attira-admin',
    summary: 'Agenda de showroom y perfiles de clientes',
  },
  {
    accountId: 'staff-sales',
    entry: 'admin',
    email: 'ventas@demo.attira.do',
    code: 'attira-admin',
    summary: 'Reservas, ventas, alquileres y atención comercial',
  },
  {
    accountId: 'staff-tailor',
    entry: 'admin',
    email: 'ajustes@demo.attira.do',
    code: 'attira-admin',
    summary: 'Evaluación y seguimiento de ajustes de sastrería',
  },
  {
    accountId: 'staff-log',
    entry: 'admin',
    email: 'logistica@demo.attira.do',
    code: 'attira-admin',
    summary: 'Preparación, entregas y recepción de devoluciones',
  },
  {
    accountId: 'staff-quality',
    entry: 'admin',
    email: 'calidad@demo.attira.do',
    code: 'attira-admin',
    summary: 'ATTIRA Care, inspección y liberación de unidades',
  },
  {
    accountId: 'staff-manager',
    entry: 'admin',
    email: 'gerencia@demo.attira.do',
    code: 'attira-admin',
    summary: 'Indicadores financieros y analítica operativa',
  },
];

export function authenticateDemo(
  entry: AccessEntry,
  identifier: string,
  code: string,
): Account | undefined {
  const normalizedEmail = identifier.trim().toLowerCase();
  const normalizedCode = code.trim();
  if (normalizedEmail === demoAdminLogin.username && normalizedCode === demoAdminLogin.password)
    return accounts.find((account) => account.id === 'staff-admin');
  const match = demoCredentials.find(
    (item) =>
      item.entry === entry &&
      item.email.toLowerCase() === normalizedEmail &&
      item.code === normalizedCode,
  );
  return match ? accounts.find((account) => account.id === match.accountId) : undefined;
}

export function sanitizeReturnTo(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed === '/' ||
    trimmed === '/login' ||
    trimmed.startsWith('/login?')
  ) {
    return undefined;
  }
  return trimmed;
}

export function canAccountAccessDestination(account: Account, destination: string): boolean {
  if (account.role === 'visitor') return false;
  const pathname = destination.split(/[?#]/, 1)[0] ?? '/';
  const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');
  if (isAdminPath) {
    const tab = pathname.split('/')[2] || 'dashboard';
    return canAccess(account.role, tab);
  }
  return account.role === 'customer';
}

export function resolvePostLoginDestination(account: Account, rawReturnTo?: unknown): string {
  const candidate = sanitizeReturnTo(rawReturnTo);
  if (candidate && canAccountAccessDestination(account, candidate)) {
    return candidate;
  }
  return account.role === 'customer' ? '/catalogo' : '/admin';
}
