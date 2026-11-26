import loader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url&no-inline';
import binary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url&no-inline';
import type { PhotoRequest, PhotoStage } from './photoAnalysis';
import { processPhoto } from './photoProcessing';

let pending = Promise.resolve();

export function processPhotoOnPage(
  request: PhotoRequest,
  onStage: (stage: PhotoStage) => void,
  signal: AbortSignal,
) {
  // The classic MediaPipe loader uses temporary globals on the page during initialization.
  const result = pending.then(() =>
    processPhoto(
      request,
      { loader, binary },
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
