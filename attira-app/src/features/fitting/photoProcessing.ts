import { PoseLandmarker } from '@mediapipe/tasks-vision';
import model from '../../../.photo-model/pose_landmarker_lite.task?url&no-inline';
import { analyzePhoto, PhotoInputError } from './photoAnalysis';
import type { PhotoObservation, PhotoRequest, PhotoStage } from './photoAnalysis';

type Canvas = HTMLCanvasElement | OffscreenCanvas;
const asset = (url: string) => new URL(url, globalThis.location.href).href;
const unsupported = 'Elige una foto JPG, PNG o WebP de hasta 15 MB.';

async function decodePhoto(file: File, signal?: AbortSignal) {
  if (!file.size || file.size > 15 * 1024 * 1024) throw new PhotoInputError(unsupported);
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const jpeg = [0xff, 0xd8, 0xff].every((byte, i) => header[i] === byte);
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, i) => header[i] === byte);
  const tag = String.fromCharCode(...header);
  if (!jpeg && !png && !(tag.startsWith('RIFF') && tag.slice(8) === 'WEBP'))
    throw new PhotoInputError(unsupported);

  signal?.throwIfAborted();
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoInputError('No pudimos abrir esta foto. Exporta una copia en JPG, PNG o WebP.');
  }
}

export async function processPhoto(
  { file, view, frontShoulder }: PhotoRequest,
  fileset: { loader: string; binary: string },
  createCanvas: (width: number, height: number) => Canvas,
  onStage: (stage: PhotoStage) => void,
  signal?: AbortSignal,
) {
  let bitmap: ImageBitmap | undefined;
  let canvas: Canvas | undefined;
  let task: PoseLandmarker | undefined;
  function releasePixels() {
    bitmap?.close();
    bitmap = undefined;
    if (canvas) canvas.width = canvas.height = 0;
  }
  signal?.addEventListener('abort', releasePixels, { once: true });
  try {
    signal?.throwIfAborted();
    onStage('read');
    bitmap = await decodePhoto(file, signal);
    signal?.throwIfAborted();
    if (Math.min(bitmap.width, bitmap.height) < 180)
      throw new PhotoInputError(
        'La foto es demasiado pequeña. Usa una imagen más nítida del cuerpo completo.',
      );

    const ratio = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
    canvas = createCanvas(Math.round(bitmap.width * ratio), Math.round(bitmap.height * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D unavailable');
    // The model receives only this new pixel buffer, without the original file or metadata.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    bitmap = undefined;

    onStage('load');
    const response = await fetch(asset(model), { signal });
    if (!response.ok) throw new Error('Photo model unavailable');
    const modelAssetBuffer = new Uint8Array(await response.arrayBuffer());
    signal?.throwIfAborted();
    task = await PoseLandmarker.createFromOptions(
      { wasmLoaderPath: asset(fileset.loader), wasmBinaryPath: asset(fileset.binary) },
      {
        baseOptions: { modelAssetBuffer, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numPoses: 2,
        outputSegmentationMasks: true,
      },
    );
    onStage('detect');
    // The DOM fallback lets the page paint the progress message before synchronous inference.
    if (signal) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    let observation: PhotoObservation | undefined;
    task.detect(canvas, ({ landmarks, segmentationMasks }) => {
      const [pose] = landmarks;
      const mask = segmentationMasks?.[0];
      if (landmarks.length > 1)
        throw new PhotoInputError(
          'Hay más de una persona en la foto. Usa una imagen donde aparezcas solo.',
        );
      if (!pose || !mask)
        throw new PhotoInputError(
          'No encontramos una figura completa. Usa buena luz y encuadra desde la cabeza hasta los pies.',
        );
      onStage('trace');
      observation = analyzePhoto(
        pose,
        { pixels: mask.getAsFloat32Array(), width: mask.width, height: mask.height },
        view,
        frontShoulder,
      );
    });
    if (!observation) throw new Error('Missing pose result');
    return observation;
  } finally {
    signal?.removeEventListener('abort', releasePixels);
    releasePixels();
    task?.close();
  }
}
