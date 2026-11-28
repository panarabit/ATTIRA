import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { shiftDay, today } from '../../src/domain/rules';

test.use({ ...devices['Pixel 7'], actionTimeout: 10_000 });

const detectorGraph = /\/assets\/pose-detector-[^/]+\.json$/;

async function openFitting(page: Page, path = '/probador-virtual') {
  await page.goto(path);
  await expect(page).toHaveURL(/\/login$/);
  await page.getByText('Modo demostración', { exact: true }).click();
  await page.getByRole('button', { name: 'Entrar como Cliente Lucía', exact: true }).click();
  await expect(page).toHaveURL(/\/probador-virtual/);
}

async function testPhotos(page: Page, large = false) {
  const fixture = await readFile(new URL('../fixtures/fitting-poses.png', import.meta.url));
  const photos = await page.evaluate(
    async ({ data, large }) => {
      const source = new Image();
      source.src = 'data:image/png;base64,' + data;
      await source.decode();
      const width = source.naturalWidth / 2;
      function encode(x: number, height: number, outputHeight = height, rotate = false) {
        const canvas = document.createElement('canvas');
        const outputWidth = Math.round((width / height) * outputHeight);
        canvas.width = rotate ? outputHeight : outputWidth;
        canvas.height = rotate ? outputWidth : outputHeight;
        const context = canvas.getContext('2d')!;
        if (rotate) context.setTransform(0, -1, 1, 0, 0, outputWidth);
        context.drawImage(source, x, 0, width, height, 0, 0, outputWidth, outputHeight);
        const base64 = canvas.toDataURL('image/jpeg', 0.94).split(',')[1]!;
        canvas.width = canvas.height = 0;
        return base64;
      }
      return {
        front: encode(0, source.naturalHeight, large ? 8_000 : source.naturalHeight, large),
        side: encode(width, source.naturalHeight),
        cropped: encode(0, Math.round(source.naturalHeight * 0.57)),
      };
    },
    { data: fixture.toString('base64'), large },
  );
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
  await openFitting(
    page,
    '/probador-virtual?p=vestido-iris&v=vestido-iris-s&date=' + shiftDay(today(), 4),
  );
  const manualWaist = page.getByRole('slider', { name: 'Cintura', exact: true });
  await manualWaist.fill('72');
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  const upload = page.getByLabel('Foto frontal', { exact: true });
  await expect(upload).toBeDisabled();
  expect(
    requests.some((request) => /photoWorker|pose-detector|pose-landmark|\.wasm/.test(request.url)),
  ).toBe(false);
  const photos = await testPhotos(page);
  const renders: { photo: string; productIds: string[] }[] = [];
  let releaseFirst = () => {};
  const firstRender = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  await page.route('**/api/try-on', async (route) => {
    const render = route.request().postDataJSON();
    renders.push(render);
    if (renders.length === 1) await firstRender;
    await route.fulfill({
      contentType: 'image/jpeg',
      body: render.productIds[0] === 'midi-azul' ? photos.side.buffer : photos.front.buffer,
    });
  });
  await page.getByRole('checkbox', { name: /Autorizo el análisis/ }).check();
  await page.getByLabel(/Estatura de referencia/).fill('170');
  await upload.setInputFiles(photos.front);
  await expect(page.getByRole('progressbar')).toBeVisible();
  const avatar = page.locator('.try-on-photo');
  await expect(avatar).toBeVisible({ timeout: 50_000 });
  await expect(avatar).toHaveAccessibleName('Tu foto original');
  expect(renders).toHaveLength(0);
  const generate = page.getByRole('button', { name: 'Generar foto', exact: true });
  await generate.click();
  await expect(
    page.getByRole('progressbar', { name: 'Progreso de generación de la foto' }),
  ).toHaveAttribute('max', '100');
  releaseFirst();
  await expect(avatar).toHaveAccessibleName('Tu foto con Vestido Iris');
  await expect(page.getByText(/Foto lista · 100%/)).toBeVisible();
  await expect(page.getByLabel('Hombros (cm)', { exact: true })).toHaveValue(/^\d+$/);
  const chest = page.getByLabel('Pecho o busto (cm)', { exact: true });
  await expect(chest).toHaveValue('');
  await expect(chest).toHaveAccessibleDescription('Pendiente de confirmar');

  const modelRequests = () => requests.filter(({ url }) => detectorGraph.test(url)).length;
  const afterFront = modelRequests();
  await page.getByLabel(/Foto lateral/).setInputFiles(photos.side);
  await expect(page.getByText(/Foto lateral procesada/)).toBeVisible({ timeout: 50_000 });
  expect(afterFront).toBeGreaterThan(0);
  expect(modelRequests()).toBe(afterFront);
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

  const original = await avatar.getAttribute('src');
  const product = page.getByLabel('Conjunto completo');
  const variant = page.getByRole('combobox', { name: 'Talla', exact: true });
  await page.getByRole('combobox', { name: 'Categoría', exact: true }).selectOption('Mujer');
  await expect(product.locator('option[value="esmoquin-medianoche"]')).toHaveCount(0);
  await expect(product.locator('option[value="vestido-olivo"]')).toHaveCount(1);
  await product.selectOption('midi-azul');
  await variant.selectOption('midi-azul-s');
  await expect(avatar).toHaveAccessibleName('Tu foto original');
  await generate.click();
  await expect(avatar).toHaveAccessibleName('Tu foto con Midi Azul');
  await expect(avatar).not.toHaveAttribute('src', original!);
  const blueSmall = await avatar.getAttribute('src');
  await variant.selectOption('midi-azul-l');
  await expect(avatar).toHaveAttribute('src', blueSmall!);
  expect(renders.map(({ productIds }) => productIds)).toEqual([['vestido-iris'], ['midi-azul']]);
  expect(renders[0]?.photo).toBe(renders[1]?.photo);

  await page.getByRole('combobox', { name: 'Filtrar por talla' }).selectOption('S');
  await expect(variant.locator('option')).toHaveCount(1);
  await product.selectOption('vestido-iris');
  const stock = page.locator('.availability');
  await expect(stock).toContainText('1 unidad disponible · Alquiler');
  await page.getByLabel('Fecha', { exact: true }).fill(shiftDay(today(), 9));
  await expect(stock).toContainText('Sin disponibilidad · Alquiler');
  await page.getByRole('combobox', { name: 'Modalidad', exact: true }).selectOption('buy');
  await expect(stock).toContainText('1 unidad disponible · Compra');
  await expect(avatar).toHaveAccessibleName('Tu foto original');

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
          new URL(url).origin === new URL(page.url()).origin &&
          ((method === 'GET' && body === null) || (method === 'POST' && url.endsWith('/api/try-on'))),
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
  await expect(manualWaist).toHaveValue('72');
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  await expect(upload).toBeDisabled();
  await expect(avatar).toHaveCount(0);
});

test('ajusta una foto de teléfono de 48 MP y más de 15 MB y abre HEIC', async ({ page }) => {
  test.setTimeout(75_000);
  await openFitting(page, '/probador-virtual');
  const { front } = await testPhotos(page, true);
  // A landscape JPEG with orientation 6 models a phone recording a portrait without rotating
  // the stored pixels. JPEG readers also ignore the padding after EOI that exercises the old limit.
  const orientation = Buffer.from(
    'ffe100224578696600004d4d002a00000008000101120003000000010006000000000000',
    'hex',
  );
  const original = Buffer.concat([
    front.buffer.subarray(0, 2),
    orientation,
    front.buffer.subarray(2),
    Buffer.alloc(16 * 1024 * 1024),
  ]);
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  await page.getByRole('checkbox', { name: /Autorizo el análisis/ }).check();
  const upload = page.getByLabel('Foto frontal', { exact: true });
  await upload.setInputFiles({ ...front, buffer: original });
  const figure = page.getByRole('img', { name: 'Tu foto original' });
  await expect(figure).toBeVisible({ timeout: 25_000 });

  const heic = await readFile(new URL('../fixtures/fitting-front.heic', import.meta.url));
  await upload.setInputFiles({ name: 'foto-del-telefono.heic', mimeType: 'image/heic', buffer: heic });
  await expect(page.getByText('Foto frontal lista. Arma tu look y genera la foto.')).toBeVisible({
    timeout: 25_000,
  });
  await expect(figure).toBeVisible();
  await expect(page.locator('.photo-fitting [role=alert]')).toHaveCount(0);
});

test('muestra los fallos del generador y permite volver a generar conjuntos con accesorios', async ({
  page,
}) => {
  test.setTimeout(75_000);
  await openFitting(page, '/probador-virtual');
  const photos = await testPhotos(page);
  const outfits: string[][] = [];
  await page.route('**/api/try-on', async (route) => {
    outfits.push(route.request().postDataJSON().productIds);
    if (outfits.length === 1) {
      await route.fulfill({ status: 503 });
    } else if (outfits.length === 2) {
      await route.fulfill({
        contentType: 'application/x-ndjson',
        body: JSON.stringify({ kind: 'error', error: 'generation_failed' }) + '\n',
      });
    } else {
      await route.fulfill({ contentType: 'image/jpeg', body: photos.side.buffer });
    }
  });
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  await page.getByRole('checkbox', { name: /Autorizo el análisis/ }).check();
  await page.getByLabel('Foto frontal', { exact: true }).setInputFiles(photos.front);
  const picture = page.locator('.try-on-photo');
  await expect(picture).toHaveAccessibleName('Tu foto original', { timeout: 30_000 });
  const controls = page.locator('.photo-render-controls');
  const generate = controls.getByRole('button', { name: /^(Generar foto|Volver a intentar)$/ });
  await expect(generate).toBeDisabled();
  const layers = new Set<string>();
  page.on('response', (response) => {
    if (response.ok() && response.url().includes('/images/catalog/'))
      layers.add(new URL(response.url()).pathname);
  });
  const original = await picture.getAttribute('src');

  await page.getByLabel('Parte de arriba', { exact: true }).selectOption('blusa-almendra');
  await page.getByLabel('Parte de abajo', { exact: true }).selectOption('falda-terracota');
  await generate.click();
  await expect(controls.getByRole('alert')).toContainText('generador local de IA no está disponible');
  await expect(picture).toHaveAttribute('src', original!);
  await expect(controls.getByRole('status')).toHaveCount(0);
  await generate.click();
  await expect(controls.getByRole('alert')).toContainText('No se pudo generar la foto');
  await expect(picture).toHaveAttribute('src', original!);
  await expect(controls.getByRole('status')).toHaveCount(0);
  await generate.click();
  await expect(picture).toHaveAccessibleName('Tu foto con Blusa Almendra, Falda Terracota', {
    timeout: 15_000,
  });
  const withoutAccessoriesShot = (await picture.screenshot()).toString('base64');

  await page.getByLabel('Aretes', { exact: true }).selectOption('aretes-aro');
  await page.getByLabel('Cuello (collares y pajaritas)', { exact: true }).selectOption('collar-perla');
  await expect(picture).toHaveAttribute('src', original!);
  await generate.click();
  await expect(picture).toHaveAccessibleName(
    'Tu foto con Blusa Almendra, Falda Terracota, Aretes Aro Dorado, Collar Perla',
    { timeout: 15_000 },
  );
  await expect(picture).not.toHaveAttribute('src', original!);
  await expect(controls.getByRole('status')).toHaveText('Foto lista · 100% · Generada con IA');
  await expect(page.getByText(/El resultado incluye piezas ilustradas|Sin punto visible/)).toHaveCount(
    0,
  );
  const withAccessoriesShot = (await picture.screenshot()).toString('base64');
  expect(withAccessoriesShot).not.toBe(withoutAccessoriesShot);
  for (const product of ['aretes-aro', 'collar-perla'])
    expect(layers.has('/images/catalog/' + product + '.webp')).toBe(true);
  expect(outfits).toEqual(Array.from({ length: 4 }, () => ['blusa-almendra', 'falda-terracota']));

  await page.getByRole('button', { name: 'Quitar Blusa Almendra' }).click();
  await page.getByRole('button', { name: 'Quitar Falda Terracota' }).click();
  await generate.click();
  await expect(controls.getByRole('status')).toHaveText('Vista de accesorios · 100%', {
    timeout: 15_000,
  });
  expect(outfits).toHaveLength(4);

  await page.goto(
    '/probador-virtual?look=sastre-marfil~sastre-marfil-s~rent,blusa-almendra~blusa-almendra-s~rent',
  );
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  await page.getByRole('checkbox', { name: /Autorizo el análisis/ }).check();
  await page.getByLabel('Foto frontal', { exact: true }).setInputFiles(photos.front);
  await expect(picture).toHaveAccessibleName('Tu foto original', { timeout: 30_000 });
  await generate.click();
  await expect(controls.getByRole('status')).toHaveText('Foto lista · 100% · Generada con IA');
  expect(outfits).toHaveLength(5);
  expect(outfits.at(-1)).toEqual(['sastre-marfil', 'blusa-almendra']);
});

test('envía la foto frontal al mismo sitio tras autorizar la generación en línea', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(75_000);
  const origin = 'https://attira.test';
  const requests: object[] = [];
  await context.route(origin + '/**', async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: baseURL + url.pathname + url.search });
    await route.fulfill({ response });
  });
  await openFitting(page, origin + '/probador-virtual?p=vestido-amatista');
  const photos = await testPhotos(page);
  await context.route(origin + '/api/try-on', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ contentType: 'image/jpeg', body: photos.side.buffer });
  });
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  await page.getByRole('checkbox', { name: /Autorizo el análisis/ }).check();
  await page.getByLabel('Foto frontal', { exact: true }).setInputFiles(photos.front);
  const picture = page.locator('.try-on-photo');
  await expect(picture).toHaveAccessibleName('Tu foto original', { timeout: 30_000 });
  const authorization = page.getByRole('checkbox', { name: /Autorizo el envío/ });
  const generate = page.getByRole('button', { name: 'Generar foto', exact: true });
  await expect(authorization).not.toBeChecked();
  await expect(generate).toBeDisabled();
  expect(requests).toHaveLength(0);
  await authorization.check();
  await generate.click();
  await expect(picture).toHaveAccessibleName('Tu foto con Vestido Amatista', { timeout: 15_000 });
  expect(requests).toEqual([
    { consent: true, photo: expect.any(String), productIds: ['vestido-amatista'] },
  ]);
  await authorization.uncheck();
  await expect(picture).toHaveAccessibleName('Tu foto original');
  await expect(generate).toBeDisabled();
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
  await openFitting(page, '/probador-virtual');
  const photos = await testPhotos(page);
  await page.getByRole('button', { name: 'Probar con mi foto' }).click();
  await page.getByRole('checkbox', { name: /Autorizo el análisis/ }).check();
  await page.clock.install();
  const chooser = page.waitForEvent('filechooser');
  await expect(page.getByText('Elegir foto', { exact: true })).toBeVisible();
  await page.getByLabel('Foto frontal', { exact: true }).click();
  await (await chooser).setFiles(photos.front);
  await expect(page.getByText('Iniciando el análisis…')).toBeVisible();
  await page.clock.fastForward(8_001);
  await expect(page.getByRole('img', { name: 'Tu foto original' })).toBeVisible({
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
      const canvasContext = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        value(this: HTMLCanvasElement, type: string, ...options: unknown[]) {
          return type.includes('webgl') ? null : Reflect.apply(canvasContext, this, [type, ...options]);
        },
      });
    });
    await openFitting(page, '/probador-virtual');
    const photos = await testPhotos(page);
    await page.getByRole('button', { name: 'Probar con mi foto' }).click();
    const consent = page.getByRole('checkbox', { name: /Autorizo el análisis/ });
    await consent.check();
    const upload = page.getByLabel('Foto frontal', { exact: true });
    const alert = page.getByRole('alert');
    await upload.setInputFiles({
      name: 'archivo.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('formato inválido'),
    });
    await expect(alert).toContainText('Elige una foto JPG, PNG, WebP');
    await page.route(detectorGraph, (route) => route.abort());
    await upload.setInputFiles(photos.front);
    await expect(alert).toContainText('No pudimos procesar la foto en este navegador.');
    await page.unroute(detectorGraph);

    await page.clock.install();
    let releaseModelRequest: () => void = () => {};
    const pausedModel = new Promise<void>((resolve) => {
      releaseModelRequest = resolve;
    });
    await page.route(detectorGraph, async (route) => {
      await pausedModel;
      await route.abort().catch(() => {});
    });
    const modelRequest = page.waitForRequest(detectorGraph);
    await upload.setInputFiles(photos.front);
    await modelRequest;
    await page.clock.fastForward(45_001);
    await expect(alert).toContainText('El modelo del probador tardó demasiado en cargar.');
    releaseModelRequest();
    await page.unroute(detectorGraph);

    await upload.setInputFiles(photos.cropped);
    await expect(alert).toContainText(/cuerpo completo|figura completa/, { timeout: 50_000 });
    await upload.setInputFiles(photos.front);
    const avatar = page.getByRole('img', { name: 'Tu foto original' });
    await expect(avatar).toBeVisible({ timeout: 50_000 });
    await expect(page.getByLabel('Hombros (cm)', { exact: true })).toHaveValue('');
    await consent.uncheck();
    await expect(avatar).toHaveCount(0);
    await expect(upload).toBeDisabled();
  });
});
