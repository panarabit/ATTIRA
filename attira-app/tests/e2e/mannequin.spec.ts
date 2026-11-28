import { expect, test, type Page } from '@playwright/test';

async function enterFitting(page: Page, path = '/probador-virtual') {
  await page.goto(path);
  await expect(page).toHaveURL(/\/login$/);
  await page.getByText('Modo demostración', { exact: true }).click();
  await page.getByRole('button', { name: 'Entrar como Cliente Lucía', exact: true }).click();
  await expect(page).toHaveURL(/\/probador-virtual/);
}

test('cambia el vestido con la misma talla y bloquea parte de arriba y abajo al elegir conjunto', async ({
  page,
}) => {
  await enterFitting(page, '/probador-virtual?p=vestido-amatista&v=vestido-amatista-s');
  const canvas = page.locator('[data-mode="ready"] canvas');
  const fullOutfit = page.getByLabel('Conjunto completo');
  const upperPart = page.getByLabel('Parte de arriba', { exact: true });
  const lowerPart = page.getByLabel('Parte de abajo', { exact: true });
  const size = page.getByRole('combobox', { name: 'Talla', exact: true });
  await expect(canvas).toBeVisible();
  await expect(size).toHaveValue('vestido-amatista-s');
  await expect(upperPart).toBeDisabled();
  await expect(lowerPart).toBeDisabled();
  const before = (await canvas.screenshot()).toString('base64');

  await fullOutfit.selectOption('midi-azul');
  await expect(size).toHaveValue('midi-azul-s');
  await expect(page.getByRole('button', { name: 'Quitar Midi Azul' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar Vestido Amatista' })).toHaveCount(0);
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(before);
  const midiBlue = (await canvas.screenshot()).toString('base64');

  await fullOutfit.selectOption('vestido-esmeralda');
  await expect(size).toHaveValue('vestido-esmeralda-s');
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(midiBlue);

  // Al quitar el conjunto se desbloquean Parte de arriba y Parte de abajo
  await fullOutfit.selectOption('');
  await expect(upperPart).toBeEnabled();
  await expect(lowerPart).toBeEnabled();
});

test('viste, gira 360°, aplica Entallado/Regular/Holgado y ajusta medidas sin lag', async ({ page }) => {
  await enterFitting(page, '/probador-virtual');
  const canvas = page.locator('[data-mode="ready"] canvas');
  await expect(canvas).toBeVisible();
  await expect
    .poll(async () => Number(await canvas.getAttribute('data-triangles')))
    .toBeGreaterThan(280_000);

  const waist = page.getByRole('slider', { name: 'Cintura', exact: true });
  const hip = page.getByRole('slider', { name: 'Cadera', exact: true });
  const skirt = page.getByRole('button', { name: 'Falda de muestra' });
  const front = page.getByRole('button', { name: 'Frente', exact: true });

  const model = (await canvas.screenshot()).toString('base64');
  await skirt.click();
  await expect(skirt).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(model);

  // Verificar diferencia visual real entre Entallado, Regular y Holgado
  const fitGroup = page.getByRole('group', { name: 'Selector rápido de ajuste' });
  await fitGroup.getByRole('button', { name: 'Entallado', exact: true }).click();
  await page.waitForTimeout(180);
  const slimShot = (await canvas.screenshot()).toString('base64');

  await fitGroup.getByRole('button', { name: 'Holgado', exact: true }).click();
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(slimShot);
  await fitGroup.getByRole('button', { name: 'Regular', exact: true }).click();

  // Extremos mínimo y máximo de cintura y cadera
  await waist.fill('35');
  await hip.fill('40');
  await expect(page.getByRole('button', { name: 'Editar Cintura, 35 cm' })).toBeVisible();
  const minShot = (await canvas.screenshot()).toString('base64');

  await waist.fill('220');
  await hip.fill('240');
  await expect(page.getByRole('button', { name: 'Editar Cintura, 220 cm' })).toBeVisible();
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(minShot);

  await waist.fill('105');
  await hip.fill('108');
  await page.getByRole('button', { name: /Editar Cintura/ }).click();
  const exact = page.getByRole('spinbutton', { name: 'Valor de Cintura en cm' });
  await exact.fill('92.5');
  await exact.press('Enter');
  await expect(waist).toHaveValue('92.5');

  const beforeTurn = (await canvas.screenshot()).toString('base64');
  const back = page.getByRole('button', { name: 'Espalda', exact: true });
  await back.click();
  await expect(back).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(beforeTurn);
  await canvas.press('Home');
  await expect(front).toHaveAttribute('aria-pressed', 'true');
  await canvas.press('ArrowRight');
  await expect(front).toHaveAttribute('aria-pressed', 'false');

  // Verificar zoom con botones (+ / Restablecer), presets de enfoque y rueda de scroll, y panel fijo
  const panelStyle = await page.locator('.mannequin-panel').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { position: cs.position, height: el.getBoundingClientRect().height };
  });
  expect(panelStyle.position).toBe('sticky');
  expect(panelStyle.height).toBeGreaterThan(580);

  const zoom100Shot = (await canvas.screenshot()).toString('base64');
  await page.getByRole('button', { name: 'Acercar vista' }).click();
  await expect.poll(async () => Number(await canvas.getAttribute('data-zoom'))).toBeGreaterThan(1.15);
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(zoom100Shot);

  // Zoom adicional con scroll del ratón sobre el lienzo 3D
  await canvas.hover();
  await page.mouse.wheel(0, -320);
  await expect.poll(async () => Number(await canvas.getAttribute('data-zoom'))).toBeGreaterThan(1.5);

  await page.getByRole('button', { name: 'Restablecer zoom' }).click();
  await expect.poll(async () => await canvas.getAttribute('data-zoom')).toBe('1.00');

  // También permite alejar bastante (< 100%) para ver el maniquí parado completo con amplio margen
  await page.getByRole('button', { name: 'Alejar vista' }).click();
  await page.getByRole('button', { name: 'Alejar vista' }).click();
  await expect.poll(async () => Number(await canvas.getAttribute('data-zoom'))).toBeLessThan(0.75);
  await page.getByRole('button', { name: 'Restablecer zoom' }).click();

  await page.getByText('Medidas adicionales', { exact: true }).click();
  await expect(page.getByRole('slider')).toHaveCount(13);
  await page.getByRole('slider', { name: 'Muslo', exact: true }).fill('72');
  await expect(page.getByRole('button', { name: 'Editar Muslo, 72 cm' })).toBeVisible();
  await page.getByRole('button', { name: 'Masculina' }).click();
  await expect(page.getByRole('button', { name: 'Masculina' })).toHaveAttribute('aria-pressed', 'true');
  await expect(waist).toHaveValue('92.5');

  await page.getByLabel('Conjunto completo').selectOption('esmoquin-medianoche');
  await expect(skirt).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Quitar Esmoquin Medianoche' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const rotElapsed = await page.evaluate(async () => {
    const el = document.querySelector('[data-mode="ready"] canvas') as HTMLElement;
    const t0 = performance.now();
    for (let i = 0; i < 12; i++) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return performance.now() - t0;
  });
  expect(rotElapsed).toBeLessThan(2000);
});

test('mantiene las medidas disponibles en móvil sin WebGL', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
        return kind === 'webgl2' ? null : Reflect.apply(original, this, [kind, ...args]);
      },
    });
  });
  await enterFitting(page, '/probador-virtual');
  await expect(page.getByRole('heading', { name: 'Maniquí ilustrativo' })).toBeVisible();
  await page.getByRole('slider', { name: 'Estatura', exact: true }).fill('187');
  await expect(page.getByRole('button', { name: 'Editar Estatura, 187 cm' })).toBeVisible();
});

test('combina arriba, abajo y zona aparte de aretes y accesorios por lado, y bloquea al elegir conjunto', async ({
  page,
}) => {
  await enterFitting(page, '/probador-virtual');
  const canvas = page.locator('[data-mode="ready"] canvas');
  await expect(canvas).toBeVisible();

  const upper = page.getByLabel('Parte de arriba', { exact: true });
  const lower = page.getByLabel('Parte de abajo', { exact: true });
  const earrings = page.getByLabel('Aretes', { exact: true });
  const neck = page.getByLabel('Cuello (collares y pajaritas)', { exact: true });
  const bag = page.getByLabel('Carteras y bolsos', { exact: true });

  await upper.selectOption('blusa-almendra');
  await lower.selectOption('falda-terracota');
  await earrings.selectOption('aretes-aro');
  await neck.selectOption('collar-perla');
  await bag.selectOption('clutch-luz');

  // Cambiar lado de aretes y bolso actualiza el modelo 3D
  const bothEarsShot = (await canvas.screenshot()).toString('base64');
  await page.getByLabel('Lado de aretes').selectOption('left');
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(bothEarsShot);
  await page.getByLabel('Lado del bolso').selectOption('left');

  for (const product of [
    'Blusa Almendra',
    'Falda Terracota',
    'Aretes Aro Dorado',
    'Collar Perla',
    'Clutch Luz',
  ]) {
    await expect(page.getByRole('button', { name: 'Quitar ' + product })).toBeVisible();
  }

  // Al poner un conjunto completo se bloquean arriba y abajo, se reemplaza la ropa suelta y quedan los accesorios
  await page.getByLabel('Conjunto completo').selectOption('vestido-amatista');
  await expect(upper).toBeDisabled();
  await expect(lower).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Quitar Blusa Almendra' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Quitar Falda Terracota' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Quitar Aretes Aro Dorado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar Collar Perla' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar Clutch Luz' })).toBeVisible();
});
