import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import tryOn from '../../netlify/functions/try-on';

const quota = vi.hoisted(() => ({ getWithMetadata: vi.fn(), setJSON: vi.fn() }));
vi.mock('@netlify/blobs', () => ({ getStore: () => quota }));

const origin = 'https://attira-rd.netlify.app';
const gateway = 'https://gateway.example/gemini';
const fixture = (name: string) => readFile(new URL('../../public/images/' + name, import.meta.url));
const send = (body: object, from = origin) =>
  tryOn(
    new Request(origin + '/api/try-on', {
      method: 'POST',
      headers: { Origin: from, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('GOOGLE_GEMINI_BASE_URL', gateway);
  vi.stubEnv('NETLIFY_AI_GATEWAY_KEY', 'test-key');
  quota.getWithMetadata.mockResolvedValue(null);
  quota.setJSON.mockResolvedValue({ modified: true });
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('requiere autorización y un origen válido y rechaza prendas fuera del catálogo', async () => {
  expect((await send({}, 'https://unrelated.example')).status).toBe(403);
  expect((await send({})).status).toBe(400);
  expect((await send({ consent: true, productIds: ['invented-id'] })).status).toBe(422);
  expect(quota.getWithMetadata).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

test('envía la foto y la referencia de catálogo al modelo y devuelve la imagen sin caché', async () => {
  const [input, garment, result] = await Promise.all([
    fixture('model-03.jpg'),
    fixture('model-01.jpg'),
    fixture('model-02.jpg'),
  ]);
  quota.getWithMetadata.mockResolvedValueOnce({ data: [], etag: 'etag-1' });
  quota.setJSON.mockResolvedValueOnce({ modified: false });
  vi.mocked(fetch).mockResolvedValue(
    Response.json({
      candidates: [
        {
          content: {
            parts: [{ inlineData: { mimeType: 'image/jpeg', data: result.toString('base64') } }],
          },
        },
      ],
    }),
  );

  const response = await send({
    consent: true,
    photo: input.toString('base64'),
    productIds: ['vestido-amatista'],
  });
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(Buffer.from(await response.arrayBuffer())).toEqual(result);
  expect(quota.setJSON).toHaveBeenNthCalledWith(1, 'generation-attempts', [expect.any(Number)], {
    onlyIfMatch: 'etag-1',
  });
  expect(quota.setJSON).toHaveBeenNthCalledWith(2, 'generation-attempts', [expect.any(Number)], {
    onlyIfNew: true,
  });
  const [url, request] = vi.mocked(fetch).mock.calls[0]!;
  expect(url).toBe(gateway + '/v1beta/models/gemini-3.1-flash-lite-image:generateContent');
  const [{ parts }] = JSON.parse(String(request?.body)).contents;
  expect(parts.filter((part: { inlineData?: unknown }) => part.inlineData)).toEqual([
    { inlineData: { mimeType: 'image/jpeg', data: input.toString('base64') } },
    { inlineData: { mimeType: 'image/jpeg', data: garment.toString('base64') } },
  ]);
});

test('detiene los intentos que exceden el cupo antes de enviar una foto a Gemini', async () => {
  const input = await fixture('model-03.jpg');
  quota.getWithMetadata.mockResolvedValue({ data: Array(24).fill(Date.now()), etag: 'full' });
  const response = await send({
    consent: true,
    photo: input.toString('base64'),
    productIds: ['vestido-amatista'],
  });
  expect(response.status).toBe(429);
  expect(await response.json()).toEqual({ error: 'quota' });
  expect(quota.setJSON).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
