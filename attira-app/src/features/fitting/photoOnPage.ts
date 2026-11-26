import type { PhotoRequest, PhotoStage } from './photoAnalysis';
import { processPhoto } from './photoProcessing';
export { preparePose } from './photoPose';

let pending = Promise.resolve();

export function processPhotoOnPage(
  request: PhotoRequest,
  onStage: (stage: PhotoStage) => void,
  signal: AbortSignal,
) {
  // The cached detector keeps a region of interest until each photo is finished or cancelled.
  const result = pending.then(() =>
    processPhoto(
      request,
      (width, height) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return canvas;
      },
      onStage,
      signal,
    ),
  );
  pending = result.then(
    () => {},
    () => {},
  );
  return result;
}
