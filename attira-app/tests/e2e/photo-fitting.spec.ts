import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { shiftDay, today } from '../../src/domain/rules';

test.use({ ...devices['Pixel 7'], actionTimeout: 10_000 });

async function testPhotos(page: Page) {
  const fixture = await readFile(new URL('../fixtures/fitting-poses.png', import.meta.url));
  const photos = await page.evaluate(async (data) => {
    const source = new Image();
    source.src = 'data:image/png;base64,' + data;
    await source.decode();
    const width = source.naturalWidth / 2;
    function encode(x: number, height: number) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')!.drawImage(source, x, 0, width, height, 0, 0, width, height);
      return canvas.toDataURL('image/jpeg', 0.94).split(',')[1]!;
    }
    return {
      front: encode(0, source.naturalHeight),
      side: encode(width, source.naturalHeight),
      cropped: encode(0, Math.round(source.naturalHeight * 0.57)),
    };
  }, fixture.toString('base64'));
  return Object.fromEntries(
    Object.entries(photos).map(([view, data]) => [
      view,
      { name: view + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') },
    ]),
  ) as Record<keyof typeof photos, { name: string; mimeType: string; buffer: Buffer }>;
}

test('foto frontal y lateral, corrección de talla, variantes, inventario y retirada en móvil', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  const requests: { url: string; method: string; body: Buffer | null }[] = [];
  context.on('request', (request) => {
    requests.push({ url: request.url(), method: request.method(), body: request.postDataBuffer() });
  });
  await page.goto('/probador-virtual?p=vestido-iris&v=vestido-iris-s&date=' + shiftDay(today(), 4));
  await page
    .getByLabel(/Cintura/)
    .first()
    .fill('71');
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  const upload = page.getByLabel('Foto frontal', { exact: true });
  await expect(upload).toBeDisabled();
  expect(requests.some((request) => /photoWorker|pose_landmarker|\.wasm/.test(request.url))).toBe(false);
  const photos = await testPhotos(page);
  await page.getByRole('checkbox', { name: /Autorizo el procesamiento/ }).check();
  await page.getByLabel(/Estatura de referencia/).fill('170');
  await upload.setInputFiles(photos.front);
  await expect(page.getByRole('progressbar')).toBeVisible();
  const avatar = page.getByRole('img', { name: 'Recreación visual a partir de tu foto' });
  await expect(avatar).toBeVisible({ timeout: 50_000 });
  await expect(page.getByLabel('Hombros (cm)', { exact: true })).toHaveValue(/^\d+$/);
  const chest = page.getByLabel('Pecho o busto (cm)', { exact: true });
  await expect(chest).toHaveValue('');
  await expect(chest).toHaveAccessibleDescription('Pendiente de confirmar');

  await page.getByLabel(/Foto lateral/).setInputFiles(photos.side);
  await expect(page.getByText(/Foto lateral procesada/)).toBeVisible({ timeout: 50_000 });
  const waist = page.getByLabel('Cintura (cm)', { exact: true });
  const hip = page.getByLabel('Cadera (cm)', { exact: true });
  await expect
    .poll(async () =>
      (await Promise.all([chest, waist, hip].map((field) => field.inputValue()))).some((value) =>
        /^\d+$/.test(value),
      ),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Quitar foto lateral' }).click();
  await expect(waist).toHaveValue('');
  await expect(avatar).toBeVisible();

  await chest.fill('83');
  await waist.fill('63');
  await hip.fill('90');
  await page.getByLabel('Hombros (cm)', { exact: true }).fill('35');
  const confirm = page.getByRole('button', { name: 'Confirmar medidas' });
  await confirm.click();
  const recommendation = page.getByRole('status').filter({ hasText: 'Talla orientativa' });
  await expect(recommendation).toContainText('Talla orientativa S');
  const evidence = page.getByRole('list', { name: 'Medidas que respaldan la talla recomendada' });
  await expect(evidence).toContainText('Tú 83 cm · Prenda 88 cm');
  await chest.fill('103');
  await expect(page.getByText('Confirma tus medidas para calcular la talla.')).toBeVisible();
  await confirm.click();
  await expect(recommendation).toContainText('Talla orientativa M');
  await expect(evidence).toContainText('Tú 103 cm · Prenda 94 cm');

  const body = avatar.locator('[data-figure="photo"] path').last();
  const outline = await body.getAttribute('d');
  const original = await avatar
    .locator('[data-variant="vestido-iris-s"] path')
    .first()
    .getAttribute('d');
  const product = page.getByRole('combobox', { name: 'Prenda o accesorio', exact: true });
  const variant = page.getByRole('combobox', { name: 'Talla', exact: true });
  await page.getByRole('combobox', { name: 'Categoría', exact: true }).selectOption('Mujer');
  await expect(product.locator('option[value="esmoquin-medianoche"]')).toHaveCount(0);
  await expect(product.locator('option[value="vestido-olivo"]')).toHaveCount(0);
  await product.selectOption('midi-azul');
  await variant.selectOption('midi-azul-s');
  const blue = avatar.locator('[data-variant="midi-azul-s"] path').first();
  await expect(blue).not.toHaveAttribute('d', original!);
  const blueSmall = await blue.getAttribute('d');
  await variant.selectOption('midi-azul-l');
  await expect(avatar.locator('[data-variant="midi-azul-l"] path').first()).not.toHaveAttribute(
    'd',
    blueSmall!,
  );
  await expect(body).toHaveAttribute('d', outline!);

  await page.getByRole('combobox', { name: 'Filtrar por talla' }).selectOption('S');
  await expect(variant.locator('option')).toHaveCount(1);
  await product.selectOption('vestido-iris');
  const stock = page.locator('.availability');
  await expect(stock).toContainText('1 unidad disponible · Alquiler');
  await page.getByLabel('Fecha', { exact: true }).fill(shiftDay(today(), 9));
  await expect(stock).toContainText('Sin disponibilidad · Alquiler');
  await expect(page.getByRole('button', { name: 'Añadir al look' })).toBeDisabled();
  await page.getByRole('combobox', { name: 'Modalidad', exact: true }).selectOption('buy');
  await expect(stock).toContainText('1 unidad disponible · Compra');
  await expect(page.getByRole('button', { name: 'Añadir al look' })).toBeEnabled();
  await expect(avatar.locator('[data-variant="vestido-iris-s"]')).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  const accessibility = await new AxeBuilder({ page })
    .include('.fitting-grid-photo')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(accessibility.violations.map(({ id }) => id)).toEqual([]);
  expect(
    requests
      .filter(({ url }) => url.startsWith('http'))
      .every(
        ({ url, method, body }) =>
          new URL(url).origin === new URL(page.url()).origin && method === 'GET' && body === null,
      ),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      [localStorage, sessionStorage]
        .flatMap((storage) => Object.values(storage))
        .some((value) => /data:image|shoulderSpan|"chest":103|fitting-poses/.test(value)),
    ),
  ).toBe(false);

  await page.getByRole('button', { name: 'Quitar fotos y usar medidas manuales' }).click();
  await expect(avatar).toHaveCount(0);
  await expect(page.getByLabel(/Cintura/).first()).toHaveValue('71');
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  await expect(upload).toBeDisabled();
  await expect(avatar).toHaveCount(0);
});

test('reanuda la misma foto cuando el trabajador de análisis queda sin responder', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = new Proxy(window.Worker, {
      construct(original, args) {
        if (String(args[0]).includes('photoWorker')) {
          return { postMessage() {}, terminate() {} };
        }
        return Reflect.construct(original, args);
      },
    });
  });
  await page.goto('/probador-virtual');
  const photos = await testPhotos(page);
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  await page.getByRole('checkbox', { name: /Autorizo el procesamiento/ }).check();
  await page.clock.install();
  const chooser = page.waitForEvent('filechooser');
  await expect(page.getByText('Elegir foto', { exact: true })).toBeVisible();
  await page.getByLabel('Foto frontal', { exact: true }).click();
  await (await chooser).setFiles(photos.front);
  await expect(page.getByText('Iniciando el análisis…')).toBeVisible();
  await page.clock.fastForward(8_001);
  await expect(page.getByRole('img', { name: 'Recreación visual a partir de tu foto' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('Cambiar foto', { exact: true })).toBeVisible();
  await expect(page.locator('.photo-fitting [role=alert]')).toHaveCount(0);
});

test.describe('navegador sin OffscreenCanvas', () => {
  test.use({ serviceWorkers: 'block' });

  test('muestra errores de archivo y procesamiento y permite reintentar', async ({ page }) => {
    test.setTimeout(75_000);
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, 'OffscreenCanvas', { configurable: true, value: undefined });
    });
    await page.goto('/probador-virtual');
    const photos = await testPhotos(page);
    await page.getByRole('button', { name: 'Probar con mi foto' }).click();
    const consent = page.getByRole('checkbox', { name: /Autorizo el procesamiento/ });
    await consent.check();
    const upload = page.getByLabel('Foto frontal', { exact: true });
    const alert = page.getByRole('alert');
    await upload.setInputFiles({
      name: 'archivo.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('formato inválido'),
    });
    await expect(alert).toContainText('Elige una foto JPG, PNG o WebP');
    await page.route('**/*.task', (route) => route.abort());
    await upload.setInputFiles(photos.front);
    await expect(alert).toContainText('No pudimos procesar la foto en este navegador.');
    await page.unroute('**/*.task');

    await page.clock.install();
    let releaseModelRequest: () => void = () => {};
    const pausedModel = new Promise<void>((resolve) => {
      releaseModelRequest = resolve;
    });
    await page.route('**/*.task', async (route) => {
      await pausedModel;
      await route.abort().catch(() => {});
    });
    const modelRequest = page.waitForRequest('**/*.task');
    await upload.setInputFiles(photos.front);
    await modelRequest;
    await page.clock.fastForward(45_001);
    await expect(alert).toContainText('El modelo del probador tardó demasiado en cargar.');
    releaseModelRequest();
    await page.unroute('**/*.task');

    await upload.setInputFiles(photos.cropped);
    await expect(alert).toContainText(/cuerpo completo|figura completa/, { timeout: 50_000 });
    await upload.setInputFiles(photos.front);
    const avatar = page.getByRole('img', { name: 'Recreación visual a partir de tu foto' });
    await expect(avatar).toBeVisible({ timeout: 50_000 });
    await expect(page.getByLabel('Hombros (cm)', { exact: true })).toHaveValue('');
    await consent.uncheck();
    await expect(avatar).toHaveCount(0);
    await expect(upload).toBeDisabled();
  });
});
