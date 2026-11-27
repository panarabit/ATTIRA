import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function login(page: Page, label: string) {
  await page.goto('/login');
  await page.getByRole('button', { name: label, exact: true }).click();
}
test('boda, medidas, look, cita, reserva, devolución y calidad', async ({ page }) => {
  await login(page, 'Entrar como Cliente Lucía');
  await page.goto('/');
  await page.getByLabel('Ocasión').selectOption('Boda');
  const date = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Fecha del evento').fill(date);
  await page.getByLabel('Presupuesto').fill('5200');
  await page.getByRole('button', { name: 'Buscar prendas' }).click();
  await expect(page).toHaveURL(/occasion=Boda/);
  await expect(page).toHaveURL(new RegExp('date=' + date));
  await page.getByRole('link', { name: 'Vestido Amatista', exact: true }).click();
  await page.getByRole('link', { name: 'Ver en el probador' }).click();
  await page.getByRole('slider', { name: 'Estatura' }).fill('183');
  await page.getByRole('slider', { name: 'Pecho o busto' }).fill('83');
  await page.getByRole('slider', { name: 'Cintura' }).fill('63');
  await page.getByRole('slider', { name: 'Cadera' }).fill('90');
  await expect(page.getByText('Talla orientativa')).toBeVisible();
  await page.getByRole('checkbox', { name: /Acepto guardar estas medidas/ }).check();
  await page.getByRole('button', { name: 'Guardar mis medidas' }).click();
  await expect(page.getByText('Perfil de medidas guardado.')).toBeVisible();
  await page.getByLabel('Carteras y bolsos').selectOption('clutch-luz');
  await expect(page.getByText(/4,050/)).toBeVisible();
  await page.getByRole('button', { name: 'Guardar look' }).click();
  await expect(page.getByText('Look guardado en tu armario.')).toBeVisible();
  await page.getByRole('link', { name: 'Agendar prueba', exact: true }).click();
  await page.getByRole('checkbox', { name: /Compartir mis medidas/ }).check();
  await page.getByRole('button', { name: 'Confirmar cita demo' }).click();
  await expect(page.getByText(/Cita guardada · CITA/)).toBeVisible();
  await page.goto('/mi-cuenta/looks');
  await page.getByRole('link', { name: 'Abrir en probador' }).click();
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(date);
  await page.getByRole('button', { name: 'Añadir al carrito' }).click();
  await expect(page).toHaveURL(/carrito/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Clutch Luz' })).toBeVisible();
  await page.getByRole('button', { name: 'Continuar a confirmar' }).click();
  await page.getByRole('checkbox', { name: /Acepto las condiciones/ }).check();
  await page.getByRole('button', { name: 'Confirmar con pago simulado' }).click();
  await expect(page.getByRole('heading', { name: 'Selección confirmada' })).toBeVisible();
  const id = new URL(page.url()).searchParams.get('id')!;
  await login(page, 'Entrar como Cliente Manuel');
  await page.goto('/confirmacion?id=' + id);
  await expect(page.getByRole('heading', { name: 'No hay una confirmación disponible' })).toBeVisible();
  await page.goto('/admin/care');
  await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible();
  await login(page, 'Entrar como Administración');
  await page.goto('/admin/citas');
  await expect(page.getByText('Cliente Lucía · Prueba de prendas · Boda')).toBeVisible();
  await page.getByRole('button', { name: 'Marcar en preparación' }).click();
  await page.getByRole('button', { name: 'Marcar preparada' }).click();
  await page.goto('/admin/logistica');
  const order = page
    .locator('article')
    .filter({ has: page.getByRole('heading', { name: id, exact: true }) });
  for (const name of [
    'Marcar en preparación',
    'Marcar listo para recoger',
    'Marcar entregado',
    'Marcar pendiente de devolución',
    'Registrar devolución',
  ])
    await order.getByRole('button', { name, exact: true }).click();
  await expect(order.getByText('Devuelto', { exact: true })).toBeVisible();
  await page.goto('/admin/care');
  const cards = page.locator('article').filter({ hasText: id });
  await expect(cards).toHaveCount(2);
  const care = cards.filter({ hasText: 'vestido-amatista' });
  for (const task of [
    'enviado al proveedor',
    'en limpieza',
    'recibido del proveedor',
    'preparación',
    'control de calidad',
  ])
    await care.getByRole('button', { name: 'Avanzar a ' + task, exact: true }).click();
  await care.getByRole('checkbox', { name: /superó el control/ }).check();
  await care.getByRole('button', { name: 'Liberar inventario' }).click();
  await expect(care.getByText('Liberado', { exact: true })).toBeVisible();
});
test('compra masculina directa, ajuste e inventario', async ({ page }) => {
  await login(page, 'Entrar como Cliente Manuel');
  await page.goto('/compra');
  await page.getByRole('textbox', { name: 'Buscar en el catálogo' }).fill('Esmoquin');
  await page.getByRole('link', { name: 'Esmoquin Medianoche', exact: true }).click();
  await page.getByRole('button', { name: 'Añadir para comprar' }).click();
  await page.getByRole('button', { name: 'Continuar a confirmar' }).click();
  await expect(page.getByLabel('Método de pago')).toHaveValue(/sin cargos/);
  await page.getByRole('checkbox', { name: /Acepto las condiciones/ }).check();
  await page.getByRole('button', { name: 'Confirmar con pago simulado' }).click();
  await expect(page.getByRole('heading', { name: 'Selección confirmada' })).toBeVisible();
  await page.goto('/mi-cuenta/ajustes');
  await page.getByRole('combobox', { name: 'Prenda', exact: true }).selectOption('esmoquin-medianoche');
  await page.getByLabel('Modalidad').selectOption('buy');
  await page.getByRole('button', { name: 'Solicitar evaluación' }).click();
  await expect(page.getByText('Solicitado', { exact: true })).toBeVisible();
  await login(page, 'Entrar como Administración');
  await page.goto('/admin/ajustes');
  await page.getByRole('button', { name: 'Marcar pendiente de evaluación' }).click();
  await expect(page.getByText('Pendiente de evaluación', { exact: true })).toBeVisible();
  await page.goto('/admin/inventario');
  await page.getByLabel('Filtrar por nombre, código o estado').fill('esmoquin-medianoche-s');
  await expect(page.getByRole('cell', { name: 'Vendida', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'esmoquin-medianoche-s-rent-01' }).click();
  await page.getByLabel('Estado manual').selectOption('En reparación');
  await page.getByRole('button', { name: 'Actualizar estado' }).click();
  await expect(page.getByRole('cell', { name: 'En reparación', exact: true })).toBeVisible();
});
test('navegación móvil, filtros vacíos, recarga y accesibilidad de acceso y portada', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tu entrada a ATTIRA' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Soy cliente' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Administración' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const loginA11y = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(loginA11y.violations.map((x) => ({ id: x.id, targets: x.nodes.map((n) => n.target) }))).toEqual(
    [],
  );

  await page.getByRole('button', { name: 'Entrar como Cliente Lucía', exact: true }).click();
  await expect(page).toHaveURL(/\/catalogo$/);

  await page
    .getByRole('navigation', { name: 'Accesos móviles' })
    .getByRole('link', { name: 'Inicio' })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((x) => ({ id: x.id, targets: x.nodes.map((n) => n.target) }))).toEqual(
    [],
  );
  await page
    .getByRole('navigation', { name: 'Accesos móviles' })
    .getByRole('link', { name: 'Explorar' })
    .click();
  const search = page.getByRole('textbox', { name: 'Buscar en el catálogo' });
  await search.fill('sin resultados 000');
  await expect(
    page.getByRole('heading', { name: 'No encontramos prendas para esta selección' }),
  ).toBeVisible();
  await page.reload();
  await expect(search).toHaveValue('sin resultados 000');
});

test('PWA conserva los recursos esenciales y abre un catálogo visitado sin conexión', async ({
  page,
  context,
}) => {
  await login(page, 'Entrar como Cliente Lucía');
  await expect(page.getByRole('heading', { name: 'Explora la colección' })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.goto('/catalogo');
  await expect(page.getByRole('heading', { name: 'Explora la colección' })).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Explora la colección' })).toBeVisible();
});

test('pantalla inicial de acceso: enlace directo sin sesión, bloqueo admin, cierre, recarga y atrás', async ({
  page,
}) => {
  // 1. Enlace directo de cliente sin sesión redirige a login y recupera el destino tras entrar
  await page.goto('/probador-virtual?p=vestido-amatista&v=vestido-amatista-m');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(/MODO DEMOSTRACIÓN/)).toBeVisible();
  await page.getByRole('button', { name: 'Acceder en Soy cliente' }).click();
  await expect(page).toHaveURL(/\/probador-virtual\?p=vestido-amatista&v=vestido-amatista-m$/);

  // 2. Cliente intentando abrir rutas administrativas recibe denegación de acceso
  for (const adminPath of ['/admin', '/admin/productos', '/admin/inventario']) {
    await page.goto(adminPath);
    await expect(page.getByRole('heading', { name: 'Acceso restringido' })).toBeVisible();
  }

  // 3. Recarga mantiene sesión; cierre de sesión limpia y bloquea volver atrás o recargar
  await page.goto('/catalogo');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Explora la colección' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);

  // 4. Enlace directo administrativo sin sesión se recupera si el rol tiene permiso
  await page.goto('/admin/inventario');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole('button', { name: 'Acceder en Administración' }).click();
  await expect(page).toHaveURL(/\/admin\/inventario$/);
  await expect(page.getByRole('heading', { name: 'Inventario físico' })).toBeVisible();
  await page.getByRole('link', { name: 'Catálogo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Catálogo' })).toBeVisible();

  // 5. Si el rol operativo no tiene permiso para el destino solicitado, cae a su panel permitido
  await page.getByRole('button', { name: 'Cerrar sesión' }).first().click();
  await page.goto('/admin/inventario');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByText('Otros roles operativos de prueba').click();
  await page.getByRole('button', { name: 'Asesoría', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Resumen operativo' })).toBeVisible();
});
