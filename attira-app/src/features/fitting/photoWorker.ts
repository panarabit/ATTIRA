/// <reference lib="webworker" />
import { PhotoInputError } from './photoAnalysis';
import type { PhotoRequest, PhotoResponse } from './photoAnalysis';
import { processPhoto } from './photoProcessing';
import { preparePose } from './photoPose';

const worker = self as unknown as DedicatedWorkerGlobalScope;
const send = (response: PhotoResponse) => worker.postMessage(response);

// The worker is started when the photo picker is enabled. No photo is needed to warm the model.
void preparePose().catch(() => {});

worker.onmessage = async ({ data }: MessageEvent<PhotoRequest>) => {
  try {
    const observation = await processPhoto(
      data,
      (width, height) => new OffscreenCanvas(width, height),
      (stage) => send({ kind: 'stage', stage }),
    );
    send({ kind: 'success', observation });
  } catch (error) {
    send({ kind: 'error', message: error instanceof PhotoInputError ? error.message : undefined });
  }
};
