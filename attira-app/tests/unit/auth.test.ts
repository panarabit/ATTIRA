import { describe, expect, it } from 'vitest';
import {
  authenticateDemo,
  canAccountAccessDestination,
  resolvePostLoginDestination,
} from '../../src/app/auth';
import { accounts } from '../../src/data/demo';

describe('autenticación demo y permisos de ruta', () => {
  const customer = accounts.find((a) => a.id === 'demo-ada')!;
  const admin = accounts.find((a) => a.id === 'staff-admin')!;
  const inventory = accounts.find((a) => a.id === 'staff-stock')!;
  const advisor = accounts.find((a) => a.id === 'staff-advice')!;

  it('valida credenciales ficticias separadas para Soy cliente y Administración', () => {
    expect(authenticateDemo('customer', 'lucia@demo.attira.do', 'attira-cliente')?.id).toBe('demo-ada');
    expect(authenticateDemo('customer', 'manuel@demo.attira.do', 'attira-cliente')?.id).toBe(
      'demo-luis',
    );
    expect(authenticateDemo('admin', 'admin@demo.attira.do', 'attira-admin')?.id).toBe('staff-admin');
    expect(authenticateDemo('admin', 'inventario@demo.attira.do', 'attira-admin')?.id).toBe(
      'staff-stock',
    );

    // No permite cruzar credenciales entre portales ni claves inválidas
    expect(authenticateDemo('customer', 'admin@demo.attira.do', 'attira-admin')).toBeUndefined();
    expect(authenticateDemo('admin', 'lucia@demo.attira.do', 'attira-cliente')).toBeUndefined();
    expect(authenticateDemo('customer', 'lucia@demo.attira.do', 'incorrecta')).toBeUndefined();
  });

  it('envía al cliente al catálogo y al administrador a su panel por defecto', () => {
    expect(resolvePostLoginDestination(customer)).toBe('/catalogo');
    expect(resolvePostLoginDestination(customer, '/')).toBe('/catalogo');
    expect(resolvePostLoginDestination(admin)).toBe('/admin');
    expect(resolvePostLoginDestination(inventory)).toBe('/admin');
  });

  it('admite el usuario admin de prueba y exige la contraseña correcta', () => {
    expect(authenticateDemo('admin', 'admin', '1234')).toBe(admin);
    expect(authenticateDemo('customer', ' ADMIN ', '1234')).toBe(admin);
    expect(authenticateDemo('admin', 'admin', '1235')).toBeUndefined();
  });

  it('recupera enlaces directos tras iniciar sesión solo cuando el rol tiene permiso', () => {
    expect(
      resolvePostLoginDestination(customer, '/probador-virtual?p=vestido-amatista&v=vestido-amatista-s'),
    ).toBe('/probador-virtual?p=vestido-amatista&v=vestido-amatista-s');
    expect(resolvePostLoginDestination(customer, '/mi-cuenta/looks')).toBe('/mi-cuenta/looks');
    expect(resolvePostLoginDestination(customer, '/admin/inventario')).toBe('/catalogo');

    expect(resolvePostLoginDestination(admin, '/admin/inventario')).toBe('/admin/inventario');
    expect(resolvePostLoginDestination(inventory, '/admin/productos')).toBe('/admin/productos');
    expect(resolvePostLoginDestination(advisor, '/admin/inventario')).toBe('/admin');
    expect(resolvePostLoginDestination(advisor, '/admin/citas')).toBe('/admin/citas');

    expect(canAccountAccessDestination(customer, '/admin')).toBe(false);
    expect(canAccountAccessDestination(customer, '/admin/productos')).toBe(false);
    expect(resolvePostLoginDestination(customer, '//sitio-externo.example')).toBe('/catalogo');
  });
});
