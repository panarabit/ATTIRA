import { encodePhotoPortrait, preparePhotoImage } from './photoImage';
import { observePose, preparePose } from './photoPose';
import type { PhotoRequest, PhotoStage } from './photoAnalysis';

type Canvas = HTMLCanvasElement | OffscreenCanvas;

async function detectorForPhoto(signal?: AbortSignal) {
  if (!signal) return preparePose();
  signal.throwIfAborted();
  let cancel: () => void = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
  });
  try {
    return await Promise.race([preparePose(), cancelled]);
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

export async function processPhoto(
  request: PhotoRequest,
  createCanvas: (width: number, height: number) => Canvas,
  onStage: (stage: PhotoStage) => void,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  onStage('read');
  const image = await preparePhotoImage(request.file, createCanvas, signal);
  onStage('load');
  const detector = await detectorForPhoto(signal);
  onStage('detect');
  // Let the page paint before running inference if a worker is unavailable.
  if (signal) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  signal?.throwIfAborted();
  const { observation, marks } = await observePose(
    detector,
    image,
    request,
    () => onStage('trace'),
    signal,
  );
  if (observation.view === 'front' && marks) {
    signal?.throwIfAborted();
    observation.portrait = { image: await encodePhotoPortrait(image, createCanvas), marks };
  }
  return observation;
}
