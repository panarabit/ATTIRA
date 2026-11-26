import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

const directory = new URL('../.photo-model/', import.meta.url);
const destination = new URL('pose_landmarker_lite.task', directory);
const source =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const expected = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a';
const verified = (bytes) => bytes && createHash('sha256').update(bytes).digest('hex') === expected;

const cached = await readFile(destination).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
});
if (!verified(cached)) {
  console.log('Preparando el modelo local del probador con foto…');
  const response = await fetch(source, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error('No se pudo descargar el modelo. HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!verified(bytes)) throw new Error('El archivo del modelo no coincide con el SHA-256 esperado.');

  await mkdir(directory, { recursive: true });
  const temporary = new URL(randomUUID() + '.tmp', directory);
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}
