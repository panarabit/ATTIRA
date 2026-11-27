import assetUrl from './mannequin-cc0.bin?url';
import { clamp, mix, type MannequinDimensions } from './mannequinMeasurements';

function decode(buffer: ArrayBuffer) {
  const header = new Uint32Array(buffer, 0, 5);
  const count = header[0]!;
  const values = new Float32Array(buffer, 20, count * 7);
  const IndexArray = count <= 65536 ? Uint16Array : Uint32Array;
  const indices = new IndexArray(buffer, 20 + count * 28);
  let offset = 0;
  const parts = [1, 2, 3, 4].map((i) => {
    const part = indices.subarray(offset, offset + header[i]!);
    offset += header[i]!;
    return part;
  });
  return {
    bodies: [values.subarray(0, count * 3), values.subarray(count * 3, count * 6)] as const,
    arms: values.subarray(count * 6),
    skin: parts[0]!,
    fabric: parts[1]!,
    eyes: parts.slice(2),
  };
}

export type MannequinAsset = ReturnType<typeof decode>;
export type MeshIndices = MannequinAsset['skin'];
let request: Promise<MannequinAsset> | undefined;
export function loadMannequinAsset() {
  request ??= fetch(assetUrl)
    .then((response) => {
      if (!response.ok) throw new Error('No se pudo cargar la malla del maniquí.');
      return response.arrayBuffer();
    })
    .then(decode)
    .catch((error: unknown) => {
      request = undefined;
      throw error;
    });
  return request;
}

export const landmarks = {
  crotch: 0.44,
  hip: 0.51,
  waist: 0.637,
  chest: 0.73,
  shoulder: 0.82,
  neck: 0.869,
};

function between(anchors: [number, number][], t: number) {
  const nearest = anchors.findIndex(([point], i) => i > 0 && t <= point);
  const end = nearest === -1 ? anchors.length - 1 : nearest;
  const [x1, y1] = anchors[end - 1]!;
  const [x2, y2] = anchors[end]!;
  return mix(y1, y2, (t - x1) / (x2 - x1));
}

function bump(value: number, center: number, width: number) {
  const t = clamp(1 - Math.abs(value - center) / width, 0, 1);
  return t * t * (3 - 2 * t);
}

export function deformMannequin(
  asset: MannequinAsset,
  d: MannequinDimensions,
  baseline: MannequinDimensions,
) {
  const native = asset.bodies[d.soft ? 0 : 1];
  const positions = new Float32Array(native.length);
  const anchors: [number, number][] = [
    [0, 0],
    [0.24, d.kneeY],
    [landmarks.crotch, d.crotchY],
    [landmarks.hip, d.hipY],
    [landmarks.waist, d.waistY],
    [landmarks.chest, d.chestY],
    [landmarks.shoulder, d.shoulderY],
    [landmarks.neck, d.height * landmarks.neck],
    [1, d.height],
  ];
  const scale = (d.height / baseline.height) ** 0.45;
  const chest = d.chest / baseline.chest - 1;
  const waist = d.waist / baseline.waist - 1;
  const hip = d.hip / baseline.hip - 1;
  const shoulder = d.shoulder / baseline.shoulder - 1;
  const neck = d.neck.rx / baseline.neck.rx - 1;
  const thigh = d.thigh.rx / baseline.thigh.rx - 1;
  const bicep = d.bicep.rx / baseline.bicep.rx - 1;
  const armLength = d.armLength / baseline.armLength;
  for (let vertex = 0; vertex < asset.arms.length; vertex++) {
    const i = vertex * 3;
    const x = native[i]!;
    const y = native[i + 1]! / baseline.height;
    const z = native[i + 2]!;
    const side = Math.sign(x);
    const arm = clamp((asset.arms[vertex]! - 0.06) / 0.86, 0, 1);
    const chestArea = chest * bump(y, landmarks.chest, 0.13);
    const waistArea = waist * bump(y, landmarks.waist, 0.14);
    const hipArea = hip * bump(y, landmarks.hip, 0.145);
    const shoulderArea = shoulder * bump(y, landmarks.shoulder, 0.115);
    const neckArea = neck * bump(y, 0.856, 0.046);
    const thighArea = thigh * bump(y, 0.385, 0.145);
    const legCenter = side * (d.soft ? 10.2 : 11.3);
    const torsoX =
      x * Math.max(0.33, scale + chestArea + waistArea + hipArea + shoulderArea + neckArea) +
      (x - legCenter) * thighArea;
    const torsoZ = z * Math.max(0.36, scale + chestArea + waistArea + hipArea + neckArea + thighArea);
    const armProgress = clamp((landmarks.shoulder - y) / 0.29, 0, 1);
    const armCenter = mix(
      d.soft ? 19.4 : 22.0,
      d.soft ? 22.8 : 25.4,
      Math.sin(armProgress * Math.PI * 0.8),
    );
    const armGirth = bicep * mix(0.95, 0.37, armProgress);
    const clearance =
      Math.max(0, chest * 7, waist * 13, hip * 17) * Math.sin((armProgress * Math.PI) / 2);
    const armX =
      x * scale + side * (shoulder * baseline.shoulder + clearance) + (x - side * armCenter) * armGirth;
    const armY = d.shoulderY + (y - landmarks.shoulder) * baseline.height * armLength;
    positions[i] = mix(torsoX, armX, arm);
    positions[i + 1] = mix(between(anchors, y), armY, arm);
    positions[i + 2] = mix(torsoZ, z * (scale + armGirth), arm);
  }
  return { positions, native, arms: asset.arms };
}

export type DeformedMannequin = ReturnType<typeof deformMannequin>;
