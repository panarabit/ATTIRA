/// <reference lib="webworker" />
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url&no-inline';
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url&no-inline';
import { PhotoInputError } from './photoAnalysis';
import type { PhotoRequest, PhotoResponse } from './photoAnalysis';
import { processPhoto } from './photoProcessing';

const worker = self as unknown as DedicatedWorkerGlobalScope;
const send = (response: PhotoResponse) => worker.postMessage(response);

worker.onmessage = async ({ data }: MessageEvent<PhotoRequest>) => {
  try {
    const observation = await processPhoto(
      data,
      { loader, binary },
      (width, height) => new OffscreenCanvas(width, height),
      (stage) => send({ kind: 'stage', stage }),
    );
    send({ kind: 'success', observation });
  } catch (error) {
    send({ kind: 'error', message: error instanceof PhotoInputError ? error.message : undefined });
  }
};
