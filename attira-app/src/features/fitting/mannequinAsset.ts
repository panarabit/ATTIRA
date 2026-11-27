import assetUrl from './mannequin-cc0.bin?url';
import { clamp, mix, type MannequinDimensions } from './mannequinMeasurements';

export type DetailLevel = 'high' | 'medium';

function uniqueVertices(indices: Uint32Array, totalCount: number) {
  const seen = new Uint8Array(totalCount);
  let uniqueCount = 0;
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i]!;
    if (!seen[v]) {
      seen[v] = 1;
      uniqueCount++;
    }
  }
  const result = new Uint32Array(uniqueCount);
  let pos = 0;
  for (let i = 0; i < totalCount; i++) if (seen[i]) result[pos++] = i;
  return result;
}

function filterTrianglesByY(
  indices: Uint32Array,
  positions: Float32Array,
  baseHeight: number,
  pred: (yNorm: number) => boolean,
) {
  let count = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const ya = positions[indices[i]! * 3 + 1]! / baseHeight;
    const yb = positions[indices[i + 1]! * 3 + 1]! / baseHeight;
    const yc = positions[indices[i + 2]! * 3 + 1]! / baseHeight;
    if (pred(ya) || pred(yb) || pred(yc)) count += 3;
  }
  const out = new Uint32Array(count);
  let cursor = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!;
    const b = indices[i + 1]!;
    const c = indices[i + 2]!;
    const ya = positions[a * 3 + 1]! / baseHeight;
    const yb = positions[b * 3 + 1]! / baseHeight;
    const yc = positions[c * 3 + 1]! / baseHeight;
    if (pred(ya) || pred(yb) || pred(yc)) {
      out[cursor++] = a;
      out[cursor++] = b;
      out[cursor++] = c;
    }
  }
  return out;
}

function decodeIndexStream(bytes: Uint8Array, offset: number, byteLength: number, indexCount: number) {
  const out = new Uint32Array(indexCount);
  let pos = offset;
  const end = offset + byteLength;
  let watermark = 0;
  for (let i = 0; i < indexCount && pos < end; i++) {
    let zigzag = 0;
    let shift = 0;
    while (pos < end) {
      const byte = bytes[pos++]!;
      zigzag |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) break;
      shift += 7;
    }
    const delta = (zigzag >>> 1) ^ -(zigzag & 1);
    const value = watermark - delta;
    out[i] = value;
    if (value >= watermark) watermark = value + 1;
  }
  return out;
}

export function decodeMannequinBuffer(buffer: ArrayBuffer) {
  const magicBytes = new Uint8Array(buffer, 0, 4);
  const magic = String.fromCharCode(magicBytes[0]!, magicBytes[1]!, magicBytes[2]!, magicBytes[3]!);
  if (magic !== 'AT32') {
    const header = new Uint32Array(buffer, 0, 5);
    const count = header[0]!;
    const values = new Float32Array(buffer, 20, count * 7);
    const IndexArray = count <= 65536 ? Uint16Array : Uint32Array;
    const indices = new IndexArray(buffer, 20 + count * 28);
    let offset = 0;
    const parts = [1, 2, 3, 4].map((i) => {
      const part = indices.subarray(offset, offset + header[i]!);
      offset += header[i]!;
      return new Uint32Array(part);
    });
    const femalePos = values.subarray(0, count * 3);
    const hairTris = filterTrianglesByY(parts[0]!, femalePos, 166, (y) => y > 0.865);
    const shoeTris = filterTrianglesByY(parts[0]!, femalePos, 166, (y) => y < 0.055);
    const lod = {
      skin: parts[0]!,
      fabric: parts[1]!,
      skinVerts: uniqueVertices(parts[0]!, count),
      fabricVerts: uniqueVertices(parts[1]!, count),
      hairTris,
      shoeTris,
      hairVerts: uniqueVertices(hairTris, count),
      shoeVerts: uniqueVertices(shoeTris, count),
      eyes: [parts[2]!, parts[3]!] as const,
      activeVertices: undefined as Uint32Array | undefined,
    };
    return {
      vertexCount: count,
      bodies: [values.subarray(0, count * 3), values.subarray(count * 3, count * 6)] as const,
      arms: values.subarray(count * 6),
      lods: { high: lod, medium: lod },
    };
  }

  const meta = new Uint32Array(buffer, 4, 17);
  const count = meta[0]!;
  const triCounts = meta.subarray(1, 9);
  const byteLengths = meta.subarray(9, 17);
  const bounds = new Float32Array(buffer, 72, 12);
  const mins = bounds.subarray(0, 6);
  const maxs = bounds.subarray(6, 12);
  const quantXyz = new Uint16Array(buffer, 120, count * 6);
  const quantArm = new Uint16Array(buffer, 120 + count * 12, count);

  const female = new Float32Array(count * 3);
  const male = new Float32Array(count * 3);
  const arms = new Float32Array(count);
  const spans = Array.from({ length: 6 }, (_, k) => (maxs[k]! - mins[k]!) / 65535);
  const [fx0, fy0, fz0, mx0, my0, mz0] = mins as unknown as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const [sfx, sfy, sfz, smx, smy, smz] = spans as [number, number, number, number, number, number];

  for (let i = 0; i < count; i++) {
    const q = i * 6;
    const p = i * 3;
    female[p] = fx0 + quantXyz[q]! * sfx;
    female[p + 1] = fy0 + quantXyz[q + 1]! * sfy;
    female[p + 2] = fz0 + quantXyz[q + 2]! * sfz;
    male[p] = mx0 + quantXyz[q + 3]! * smx;
    male[p + 1] = my0 + quantXyz[q + 4]! * smy;
    male[p + 2] = mz0 + quantXyz[q + 5]! * smz;
    arms[i] = quantArm[i]! / 65535;
  }

  const rawBytes = new Uint8Array(buffer);
  let streamOffset = 120 + count * 14;
  const decoded: Uint32Array[] = [];
  for (let s = 0; s < 8; s++) {
    const len = byteLengths[s]!;
    decoded.push(decodeIndexStream(rawBytes, streamOffset, len, triCounts[s]!));
    streamOffset += len;
  }

  const usedInMedium = new Uint8Array(count);
  for (let s = 4; s < 8; s++) {
    const arr = decoded[s]!;
    for (let i = 0; i < arr.length; i++) usedInMedium[arr[i]!] = 1;
  }
  let mediumVertCount = 0;
  for (let i = 0; i < count; i++) if (usedInMedium[i]) mediumVertCount++;
  const mediumActive = new Uint32Array(mediumVertCount);
  let cursor = 0;
  for (let i = 0; i < count; i++) if (usedInMedium[i]) mediumActive[cursor++] = i;

  const highHairTris = filterTrianglesByY(decoded[0]!, female, 166, (y) => y > 0.865);
  const highShoeTris = filterTrianglesByY(decoded[0]!, female, 166, (y) => y < 0.055);
  const medHairTris = filterTrianglesByY(decoded[4]!, female, 166, (y) => y > 0.865);
  const medShoeTris = filterTrianglesByY(decoded[4]!, female, 166, (y) => y < 0.055);

  return {
    vertexCount: count,
    bodies: [female, male] as const,
    arms,
    lods: {
      high: {
        skin: decoded[0]!,
        fabric: decoded[1]!,
        skinVerts: uniqueVertices(decoded[0]!, count),
        fabricVerts: uniqueVertices(decoded[1]!, count),
        hairTris: highHairTris,
        shoeTris: highShoeTris,
        hairVerts: uniqueVertices(highHairTris, count),
        shoeVerts: uniqueVertices(highShoeTris, count),
        eyes: [decoded[2]!, decoded[3]!] as const,
        activeVertices: undefined as Uint32Array | undefined,
      },
      medium: {
        skin: decoded[4]!,
        fabric: decoded[5]!,
        skinVerts: uniqueVertices(decoded[4]!, count),
        fabricVerts: uniqueVertices(decoded[5]!, count),
        hairTris: medHairTris,
        shoeTris: medShoeTris,
        hairVerts: uniqueVertices(medHairTris, count),
        shoeVerts: uniqueVertices(medShoeTris, count),
        eyes: [decoded[6]!, decoded[7]!] as const,
        activeVertices: mediumActive,
      },
    },
  };
}

export type MannequinAsset = ReturnType<typeof decodeMannequinBuffer>;
export type MeshIndices = Uint32Array | Uint16Array;

let request: Promise<MannequinAsset> | undefined;
export function loadMannequinAsset() {
  request ??= fetch(assetUrl)
    .then((response) => {
      if (!response.ok) throw new Error('No se pudo cargar la malla del maniquí.');
      return response.arrayBuffer();
    })
    .then(decodeMannequinBuffer)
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
  options: { detail?: DetailLevel; extraHipClearance?: number } = {},
) {
  const detail = options.detail ?? 'high';
  const extraHipClearance = options.extraHipClearance ?? 0;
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

  // Natural poised arm clearance around shoulder pivot only when hip/skirt exceeds stance width
  const bodyBulkClearance = Math.max(0, chest * 4.5, waist * 9.5, hip * 14.5, thigh * 6.5);
  const requiredClearance = Math.max(bodyBulkClearance, extraHipClearance);
  const maxAbductionAngle = clamp(Math.atan2(requiredClearance, Math.max(36, d.armLength)), 0, 0.38);
  const cosAbd = Math.cos(maxAbductionAngle);
  const sinAbd = Math.sin(maxAbductionAngle);
  const activeVertices = asset.lods[detail].activeVertices;
  const totalIter = activeVertices ? activeVertices.length : asset.arms.length;

  for (let idx = 0; idx < totalIter; idx++) {
    const vertex = activeVertices ? activeVertices[idx]! : idx;
    const i = vertex * 3;
    const x = native[i]!;
    const y = native[i + 1]! / baseline.height;
    const z = native[i + 2]!;
    const side = x >= 0 ? 1 : -1;
    const arm = clamp((asset.arms[vertex]! - 0.05) / 0.87, 0, 1);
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
    const armProgress = clamp((landmarks.shoulder - y) / 0.34, 0, 1);
    const armCenter = mix(
      d.soft ? 18.8 : 21.4,
      d.soft ? 23.2 : 25.8,
      Math.sin(armProgress * Math.PI * 0.82),
    );
    const armGirth = bicep * mix(0.95, 0.34, armProgress);

    const pivotX = side * (baseline.shoulder * 0.84 * scale + shoulder * baseline.shoulder);
    const pivotY = d.shoulderY;
    const baseArmX =
      x * scale + side * (shoulder * baseline.shoulder) + (x - side * armCenter) * armGirth;
    const baseArmY = d.shoulderY + (y - landmarks.shoulder) * baseline.height * armLength;

    const dx = baseArmX - pivotX;
    const dy = baseArmY - pivotY;
    const rotArmX = pivotX + dx * cosAbd - side * dy * sinAbd;
    const rotArmY = pivotY + side * dx * sinAbd + dy * cosAbd;

    positions[i] = mix(torsoX, rotArmX, arm);
    positions[i + 1] = mix(between(anchors, y), rotArmY, arm);
    positions[i + 2] = mix(torsoZ, z * (scale + armGirth), arm);
  }

  const lod = asset.lods[detail];
  return {
    positions,
    native,
    arms: asset.arms,
    skin: lod.skin,
    fabric: lod.fabric,
    skinVerts: lod.skinVerts,
    fabricVerts: lod.fabricVerts,
    hairTris: lod.hairTris,
    shoeTris: lod.shoeTris,
    hairVerts: lod.hairVerts,
    shoeVerts: lod.shoeVerts,
    eyes: lod.eyes,
    detail,
  };
}

export type DeformedMannequin = ReturnType<typeof deformMannequin>;
