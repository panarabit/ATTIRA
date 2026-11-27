import { createDetector, SupportedModels } from '@tensorflow-models/pose-detection';
import type { PoseDetector } from '@tensorflow-models/pose-detection';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { browser, cast, getBackend, io, setBackend, tidy } from '@tensorflow/tfjs-core';
import type { Tensor3D } from '@tensorflow/tfjs-core';
import wasm from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url&no-inline';
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url&no-inline';
import threaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url&no-inline';
import detectorGraph from '../../../.photo-model/detector/pose-detector.json?url&no-inline';
import detectorWeights1 from '../../../.photo-model/detector/group1-shard1of2.bin?url&no-inline';
import detectorWeights2 from '../../../.photo-model/detector/group1-shard2of2.bin?url&no-inline';
import landmarkGraph from '../../../.photo-model/landmark/pose-landmark.json?url&no-inline';
import landmarkWeights from '../../../.photo-model/landmark/group1-shard1of1.bin?url&no-inline';
import { analyzePhoto, PhotoInputError } from './photoAnalysis';
import type { PhotoMarks, PhotoRequest } from './photoAnalysis';

const asset = (url: string) => new URL(url, globalThis.location.href).href;
const weights: Record<string, string> = {
  'group1-shard1of2.bin': detectorWeights1,
  'group1-shard2of2.bin': detectorWeights2,
  'group1-shard1of1.bin': landmarkWeights,
};

// BlazePose 2.1.3 exposes its detector pass on the instance. Its public landmark API returns
// only one pose, so use the detector pass to preserve rejection of photos with multiple people.
type BlazePose = PoseDetector & {
  maxPoses: number;
  detectPose: (image: Tensor3D) => Promise<unknown[]>;
};
let preparing: Promise<BlazePose> | undefined;

async function loadPose() {
  if (getBackend() !== 'wasm') {
    setWasmPaths({
      'tfjs-backend-wasm.wasm': asset(wasm),
      'tfjs-backend-wasm-simd.wasm': asset(simd),
      'tfjs-backend-wasm-threaded-simd.wasm': asset(threaded),
    });
    if (!(await setBackend('wasm'))) throw new Error('WASM backend unavailable');
  }
  const requestInit = { signal: AbortSignal.timeout(25_000) };
  const graph = (url: string) =>
    io.browserHTTPRequest(asset(url), {
      requestInit,
      weightUrlConverter: async (file) => {
        const url = weights[file];
        if (!url) throw new Error('Unknown pose model weights');
        return asset(url);
      },
    });
  const detector = await createDetector(SupportedModels.BlazePose, {
    runtime: 'tfjs',
    modelType: 'lite',
    enableSegmentation: true,
    enableSmoothing: false,
    smoothSegmentation: false,
    detectorModelUrl: graph(detectorGraph),
    landmarkModelUrl: graph(landmarkGraph),
  });
  const blazePose = detector as BlazePose;
  if (typeof blazePose.detectPose !== 'function') {
    detector.dispose();
    throw new Error('Unexpected pose detector API');
  }
  return blazePose;
}

export function preparePose() {
  return (preparing ??= loadPose().catch((error: unknown) => {
    preparing = undefined;
    throw error;
  }));
}

export async function observePose(
  detector: BlazePose,
  image: ImageData,
  request: Pick<PhotoRequest, 'view' | 'frontShoulder'>,
  onTrace: () => void,
  signal?: AbortSignal,
) {
  const input = tidy(() => cast(browser.fromPixels(image), 'float32') as Tensor3D);
  let mask: Tensor3D | undefined;
  try {
    detector.maxPoses = 2;
    if ((await detector.detectPose(input)).length > 1)
      throw new PhotoInputError(
        'Hay más de una persona en la foto. Usa una imagen donde aparezcas solo.',
      );
    signal?.throwIfAborted();
    const [pose] = await detector.estimatePoses(input);
    if (!pose?.segmentation)
      throw new PhotoInputError(
        'No encontramos una figura completa. Usa buena luz y encuadra desde la cabeza hasta los pies.',
      );
    mask = await pose.segmentation.mask.toTensor();
    signal?.throwIfAborted();
    onTrace();
    const [height, width, channels] = mask.shape;
    const data = await mask.data();
    const pixels = new Float32Array(width * height);
    for (let index = 0; index < pixels.length; index++) pixels[index] = data[index * channels]!;
    const landmarks = pose.keypoints.map(({ x, y, score }) => ({
      x: x / image.width,
      y: y / image.height,
      visibility: score ?? 0,
    }));
    const observation = analyzePhoto(
      landmarks,
      { pixels, width, height },
      request.view,
      request.frontShoulder,
    );
    if (observation.view === 'side') return { observation };
    const [left, right] = [landmarks[11]!, landmarks[12]!];
    const shoulderY = (left.y + right.y) / 2;
    const mouth = landmarks[9]?.y ?? landmarks[0]!.y;
    const neck = { x: (left.x + right.x) / 2, y: mouth + (shoulderY - mouth) * 0.86 };
    const visible = (indices: number[]) =>
      indices.flatMap((index) => {
        const landmark = landmarks[index];
        return landmark &&
          landmark.visibility >= 0.44 &&
          landmark.x >= 0 &&
          landmark.x <= 1 &&
          landmark.y >= 0 &&
          landmark.y <= 1
          ? [{ x: landmark.x, y: landmark.y }]
          : [];
      });
    const marks: PhotoMarks = {
      preserveAbove: mouth + (shoulderY - mouth) * 0.47,
      shoulderWidth: Math.abs(left.x - right.x),
      neck,
      ears: visible([7, 8]),
      wrists: visible([15, 16]),
      frame: (() => {
        // Front analysis already required both sets of shoulder, hip, knee and ankle landmarks.
        const side = (offset: number) => {
          const point = (index: number) => {
            const { x, y } = landmarks[index + offset]!;
            return { x, y };
          };
          return { shoulder: point(11), hip: point(23), knee: point(25), ankle: point(27) };
        };
        const sides: PhotoMarks['frame']['sides'] =
          left.x < right.x ? [side(0), side(1)] : [side(1), side(0)];
        const hip = {
          x: (sides[0].hip.x + sides[1].hip.x) / 2,
          y: (sides[0].hip.y + sides[1].hip.y) / 2,
        };
        const shoulderWidth = Math.abs(left.x - right.x);
        const pictureScale = shoulderWidth / observation.shoulderSpan;
        return {
          sides,
          waist: { x: neck.x + (hip.x - neck.x) * 0.73, y: shoulderY + (hip.y - shoulderY) * 0.73 },
          waistWidth:
            observation.widths.waist === undefined
              ? shoulderWidth * 0.76
              : observation.widths.waist * pictureScale,
          hipWidth:
            observation.widths.hip === undefined
              ? shoulderWidth * 0.98
              : observation.widths.hip * pictureScale,
        };
      })(),
    };
    return { observation, marks };
  } finally {
    mask?.dispose();
    input.dispose();
    detector.reset();
  }
}
