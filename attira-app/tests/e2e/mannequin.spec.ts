import { expect, test } from '@playwright/test';

test('cambia el vestido al elegir la prenda con la misma talla', async ({ page }) => {
  await page.goto('/probador-virtual?p=vestido-amatista&v=vestido-amatista-s');
  const canvas = page.locator('[data-mode="ready"] canvas');
  const dress = page.getByRole('combobox', { name: 'Prenda o accesorio', exact: true });
  const size = page.getByRole('combobox', { name: 'Talla', exact: true });
  const original = page.getByRole('button', { name: 'Quitar Vestido Amatista' });
  const replacement = page.getByRole('button', { name: 'Quitar Midi Azul' });
  await expect(canvas).toBeVisible();
  await expect(size).toHaveValue('vestido-amatista-s');
  const before = (await canvas.screenshot()).toString('base64');

  await dress.selectOption('midi-azul');
  await expect(size).toHaveValue('midi-azul-s');
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(before);
  await expect(original).toBeVisible();
  await expect(replacement).toHaveCount(0);

  await size.selectOption('midi-azul-m');
  await expect(dress).toHaveValue('midi-azul');
  await expect(original).toBeVisible();
  await expect(replacement).toHaveCount(0);
  await page.getByRole('button', { name: 'Añadir al look' }).click();
  await expect(replacement).toBeVisible();
  await expect(original).toHaveCount(0);
});

test('viste, gira y cambia las medidas del maniquí 3D', async ({ page }) => {
  await page.goto('/probador-virtual');
  const canvas = page.locator('[data-mode="ready"] canvas');
  await expect(canvas).toBeVisible();
  const waist = page.getByRole('slider', { name: 'Cintura', exact: true });
  const skirt = page.getByRole('button', { name: 'Falda de muestra' });
  const front = page.getByRole('button', { name: 'Frente', exact: true });

  const model = (await canvas.screenshot()).toString('base64');
  await skirt.click();
  await expect(skirt).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(model);
  const inSkirt = (await canvas.screenshot()).toString('base64');

  await waist.fill('105');
  await expect(page.getByRole('button', { name: 'Editar Cintura, 105 cm' })).toBeVisible();
  await expect.poll(async () => (await canvas.screenshot()).toString('base64')).not.toBe(inSkirt);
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

  await page.getByText('Medidas adicionales', { exact: true }).click();
  await expect(page.getByRole('slider')).toHaveCount(13);
  await page.getByRole('slider', { name: 'Muslo', exact: true }).fill('72');
  await expect(page.getByRole('button', { name: 'Editar Muslo, 72 cm' })).toBeVisible();
  await page.getByRole('button', { name: 'Masculina' }).click();
  await expect(page.getByRole('button', { name: 'Masculina' })).toHaveAttribute('aria-pressed', 'true');
  await expect(waist).toHaveValue('92.5');

  await page.getByLabel('Prenda o accesorio').selectOption('esmoquin-medianoche');
  await page.getByRole('button', { name: 'Añadir al look' }).click();
  await expect(skirt).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Quitar Esmoquin Medianoche' })).toBeVisible();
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
  await page.goto('/probador-virtual');
  await expect(page.getByRole('heading', { name: 'Maniquí ilustrativo' })).toBeVisible();
  await page.getByRole('slider', { name: 'Estatura', exact: true }).fill('187');
  await expect(page.getByRole('button', { name: 'Editar Estatura, 187 cm' })).toBeVisible();
});

test('combina arriba, abajo y dos tipos de accesorios y los conserva al poner un vestido', async ({
  page,
}) => {
  await page.goto('/probador-virtual');
  await expect(page.locator('[data-mode="ready"] canvas')).toBeVisible();
  const choice = page.getByLabel('Prenda o accesorio');
  for (const product of ['blusa-almendra', 'falda-terracota', 'aretes-aro', 'collar-perla']) {
    await choice.selectOption(product);
    await page.getByRole('button', { name: 'Añadir al look' }).click();
  }
  for (const product of ['Blusa Almendra', 'Falda Terracota', 'Aretes Aro Dorado', 'Collar Perla'])
    await expect(page.getByRole('button', { name: 'Quitar ' + product })).toBeVisible();
  await choice.selectOption('vestido-amatista');
  await page.getByRole('button', { name: 'Añadir al look' }).click();
  await expect(page.getByRole('button', { name: 'Quitar Blusa Almendra' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Quitar Falda Terracota' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Quitar Aretes Aro Dorado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Quitar Collar Perla' })).toBeVisible();
});
