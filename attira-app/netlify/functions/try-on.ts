import { getStore } from '@netlify/blobs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { imageSize } from 'image-size';
import { demoProducts } from '../../src/data/demo';
import { isAccessory } from '../../src/domain/garments';

const model = 'gemini-3.1-flash-lite-image';
const maxRequestSize = 2_000_000;
const rollingWindow = 30 * 24 * 60 * 60 * 1000;
const generationLimit = 24;
const quotaKey = 'generation-attempts';
const aspects = ['9:16', '2:3', '3:4', '4:5', '1:1', '5:4', '4:3', '3:2', '16:9'] as const;
const noStore = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const instructions =
  'Edit the first photograph to show the same person wearing the selected garments. ' +
  'Preserve the exact face, expression, hair, body shape, pose, shoes, camera framing, and background. ' +
  'Use the later images as garment references. Match their fabric, color, neckline, sleeves, details, and hem. ' +
  'Render the fabric with natural drape, folds, lighting, and contact shadows. Keep hands and arms in front where they cross the clothing. ' +
  'Replace the original clothing in the corresponding areas. Return one photorealistic photograph of the person in the first image.';

export const config = {
  path: '/api/try-on',
  rateLimit: { windowLimit: 4, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

function errorResponse(status: number, error: string) {
  return Response.json({ error }, { status, headers: noStore });
}

function photoAspect(photo: unknown) {
  if (typeof photo !== 'string' || !photo.startsWith('/9j/') || !/^[A-Za-z0-9+/]+={0,2}$/.test(photo))
    return;
  try {
    const { type, width, height } = imageSize(Buffer.from(photo, 'base64'));
    if (type !== 'jpg' || Math.min(width, height) < 64 || Math.max(width, height) > 960) return;
    const ratio = width / height;
    const distance = (aspect: string) => {
      const [w, h] = aspect.split(':').map(Number);
      return Math.abs(Math.log(ratio / (w! / h!)));
    };
    return aspects.reduce((closest, aspect) =>
      distance(aspect) < distance(closest) ? aspect : closest,
    );
  } catch {
    return undefined;
  }
}

function garmentReference(id: string) {
  const product = demoProducts.find((item) => item.id === id && !item.archived);
  if (!product?.image || isAccessory(product.cut)) return;
  const path = product.image;
  if (!/^\/images\/(model-\d\d\.jpg|catalog\/[a-z0-9-]+\.webp)$/.test(path)) return;
  return { name: product.name, cut: product.cut, path };
}

async function reserveGeneration() {
  const store = getStore({ name: 'attira-try-on-quota', consistency: 'strong' });
  const now = Date.now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const previous = await store.getWithMetadata(quotaKey, { type: 'json' });
    const timestamps = ((previous?.data ?? []) as number[]).filter((time) => time > now - rollingWindow);
    if (timestamps.length >= generationLimit) return false;
    const options = previous ? { onlyIfMatch: previous.etag } : { onlyIfNew: true };
    const write = await store.setJSON(quotaKey, [...timestamps, now], options);
    if (write.modified) return true;
  }
  throw new Error('Could not reserve a try-on generation');
}

type ImagePart = { mimeType: string; data: string };
type GeminiResult = { candidates?: { content?: { parts?: { inlineData?: ImagePart }[] } }[] };

export default async function tryOn(request: Request) {
  if (request.method !== 'POST') return errorResponse(405, 'method');
  if (request.headers.get('origin') !== new URL(request.url).origin) return errorResponse(403, 'origin');
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return errorResponse(415, 'content_type');
  if (Number(request.headers.get('content-length')) > maxRequestSize)
    return errorResponse(413, 'photo_size');

  let payload: { photo?: unknown; productIds?: unknown; consent?: unknown };
  try {
    const body = await request.text();
    if (body.length > maxRequestSize) return errorResponse(413, 'photo_size');
    payload = JSON.parse(body);
  } catch {
    return errorResponse(400, 'invalid_request');
  }
  if (payload?.consent !== true) return errorResponse(400, 'consent_required');
  const { photo, productIds } = payload;
  if (
    !Array.isArray(productIds) ||
    !productIds.length ||
    productIds.length > 4 ||
    !productIds.every((id): id is string => typeof id === 'string' && id.length <= 80) ||
    new Set(productIds).size !== productIds.length
  )
    return errorResponse(400, 'invalid_outfit');
  const garments = productIds.map(garmentReference);
  if (garments.some((garment) => !garment)) return errorResponse(422, 'missing_reference');
  const aspectRatio = photoAspect(photo);
  if (!aspectRatio) return errorResponse(400, 'invalid_photo');

  const gateway = process.env.GOOGLE_GEMINI_BASE_URL;
  const key = process.env.NETLIFY_AI_GATEWAY_KEY;
  if (!gateway || !key) return errorResponse(503, 'gateway_unavailable');

  try {
    const references = await Promise.all(
      garments.map(async (garment) => {
        const { path, name, cut } = garment!;
        const file = await readFile(join(process.cwd(), 'public', path.slice(1)));
        return [
          { text: `Selected garment: ${name} (${cut}).` },
          {
            inlineData: {
              mimeType: path.endsWith('.jpg') ? 'image/jpeg' : 'image/webp',
              data: file.toString('base64'),
            },
          },
        ];
      }),
    );
    if (!(await reserveGeneration())) return errorResponse(429, 'quota');
    const response = await fetch(
      `${gateway.replace(/\/+$/, '')}/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: instructions },
                { inlineData: { mimeType: 'image/jpeg', data: photo } },
                ...references.flat(),
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['IMAGE'],
            imageConfig: { aspectRatio, imageSize: '1K' },
          },
        }),
        redirect: 'error',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(49_000)]),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      console.warn('ATTIRA AI Gateway returned', response.status);
      if (response.status === 429) return errorResponse(429, 'busy');
      if ([401, 403, 404, 503].includes(response.status))
        return errorResponse(503, 'gateway_unavailable');
      return errorResponse(502, 'generation_failed');
    }
    const result = (await response.json()) as GeminiResult;
    const image = result.candidates?.[0]?.content?.parts?.find(
      (part) => part.inlineData?.data,
    )?.inlineData;
    if (!image || !['image/png', 'image/jpeg', 'image/webp'].includes(image.mimeType))
      return errorResponse(502, 'no_image');
    const bytes = Buffer.from(image.data, 'base64');
    if (!bytes.length || bytes.length > 4_000_000) return errorResponse(502, 'invalid_image');
    return new Response(new Uint8Array(bytes), {
      headers: { ...noStore, 'Content-Type': image.mimeType },
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') return errorResponse(504, 'timeout');
    console.warn('ATTIRA try-on failed', error instanceof Error ? error.name : 'unknown');
    return errorResponse(503, 'generation_unavailable');
  }
}
