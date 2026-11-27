import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Body, FitPreference, Product, Variant, Zone } from '../../domain/types';
import { isAccessory, type AccessoryCut } from '../../domain/garments';
import {
  dressBodice,
  dressPattern,
  sampleSkirtPattern,
  type DressPattern,
  type SkirtPattern,
} from './dressPatterns';
import {
  deformMannequin,
  landmarks,
  type DeformedMannequin,
  type DetailLevel,
  type MannequinAsset,
  type MeshIndices,
} from './mannequinAsset';
import {
  clamp,
  mannequinDimensions,
  mix,
  skirtDrape,
  type MannequinDimensions,
  type MannequinShape,
  type Ring,
} from './mannequinMeasurements';

export type AccessorySide = 'both' | 'left' | 'right';
export type AccessorySides = Partial<Record<AccessoryCut, AccessorySide>>;
export type MannequinGarment = { product: Product; variant: Variant };
export type MannequinOptions = {
  body?: Body;
  garments: MannequinGarment[];
  shape: MannequinShape;
  skin: string;
  tint: string;
  sampleSkirt: boolean;
  accessorySides?: AccessorySides;
};

type Field = (x: number, y: number, z: number, arm: number) => number;
const TAU = Math.PI * 2;

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function fitProfile(preference: FitPreference = 'Regular') {
  if (preference === 'Entallado') {
    return {
      topSlack: -0.34,
      waistEase: -0.32,
      hipEase: -0.62,
      thighSlack: -0.68,
      legTaper: -0.82,
      flareScale: 0.74,
      flareAdd: -1.2,
      foldScale: 0.56,
    };
  }
  if (preference === 'Holgado') {
    return {
      topSlack: 0.78,
      waistEase: 0.48,
      hipEase: 1.15,
      thighSlack: 1.38,
      legTaper: 1.45,
      flareScale: 1.28,
      flareAdd: 2.6,
      foldScale: 1.36,
    };
  }
  return {
    topSlack: 0,
    waistEase: 0,
    hipEase: 0,
    thighSlack: 0,
    legTaper: 0,
    flareScale: 1,
    flareAdd: 0,
    foldScale: 1,
  };
}

function fabricMaterial(
  colorValue: string | Color,
  materialName = '',
  overrides: Partial<{
    roughness: number;
    metalness: number;
    sheen: number;
    sheenRoughness: number;
    clearcoat: number;
    polygonOffset: boolean;
  }> = {},
) {
  const base = new Color(colorValue);
  const sheenTint = base.clone().lerp(new Color('#fff6ec'), 0.42);
  const isSatin = /sat[eé]n|seda/i.test(materialName);
  const isTulle = /tul/i.test(materialName);
  const isCrepe = /crep[eé]/i.test(materialName);
  const isWool = /lana|gabardina/i.test(materialName);
  const isLinen = /lino|algod[oó]n/i.test(materialName);
  const isLeather = /cuero/i.test(materialName);
  const isCrystal = /cristal|perla/i.test(materialName);
  const isMetal = /metal/i.test(materialName);

  const roughness =
    overrides.roughness ??
    (isMetal
      ? 0.28
      : isCrystal
        ? 0.24
        : isSatin
          ? 0.45
          : isLeather
            ? 0.48
            : isTulle
              ? 0.58
              : isWool
                ? 0.65
                : isCrepe
                  ? 0.72
                  : isLinen
                    ? 0.79
                    : 0.74);
  const metalness = overrides.metalness ?? (isMetal ? 0.68 : 0.0);
  const sheen =
    overrides.sheen ??
    (isMetal
      ? 0
      : isSatin
        ? 0.66
        : isTulle
          ? 0.5
          : isCrepe
            ? 0.4
            : isWool
              ? 0.34
              : isLinen
                ? 0.22
                : 0.26);
  const sheenRoughness = overrides.sheenRoughness ?? (isSatin ? 0.44 : 0.78);
  const clearcoat = overrides.clearcoat ?? (isCrystal ? 0.48 : isSatin ? 0.04 : isLeather ? 0.12 : 0);
  const useOffset = overrides.polygonOffset ?? true;

  return new MeshPhysicalMaterial({
    color: base,
    roughness,
    metalness,
    sheen,
    sheenColor: sheenTint,
    sheenRoughness,
    clearcoat,
    clearcoatRoughness: 0.4,
    side: DoubleSide,
    polygonOffset: useOffset,
    polygonOffsetFactor: useOffset ? -1 : 0,
    polygonOffsetUnits: useOffset ? -1 : 0,
  });
}

function skinMaterial(colorValue: string) {
  const base = new Color(colorValue);
  return new MeshPhysicalMaterial({
    color: base,
    roughness: 0.66,
    metalness: 0,
    sheen: 0.2,
    sheenColor: base.clone().lerp(new Color('#ffe5d4'), 0.45),
    sheenRoughness: 0.78,
    side: DoubleSide,
  });
}

function add(group: Group, geometry: BufferGeometry, material: MeshPhysicalMaterial) {
  const mesh = new Mesh(geometry, material);
  group.add(mesh);
  return mesh;
}

function orb(
  group: Group,
  material: MeshPhysicalMaterial,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  detail: DetailLevel = 'high',
) {
  const segW = detail === 'high' ? 36 : 24;
  const segH = detail === 'high' ? 24 : 16;
  const mesh = add(group, new SphereGeometry(1, segW, segH), material);
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, ry, rz);
  return mesh;
}

// Fast zero-allocation typed-array vertex normal computation (~15x faster than BufferGeometry.computeVertexNormals)
function computeNormalsFast(
  positions: Float32Array,
  indices: Uint32Array | number[],
  normalsOut: Float32Array,
  uniqueVerts?: Uint32Array,
) {
  const len = indices.length;
  for (let i = 0; i < len; i += 3) {
    const a = indices[i]! * 3;
    const b = indices[i + 1]! * 3;
    const c = indices[i + 2]! * 3;
    const ax = positions[a]!;
    const ay = positions[a + 1]!;
    const az = positions[a + 2]!;
    const e1x = positions[b]! - ax;
    const e1y = positions[b + 1]! - ay;
    const e1z = positions[b + 2]! - az;
    const e2x = positions[c]! - ax;
    const e2y = positions[c + 1]! - ay;
    const e2z = positions[c + 2]! - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    normalsOut[a]! += nx;
    normalsOut[a + 1]! += ny;
    normalsOut[a + 2]! += nz;
    normalsOut[b]! += nx;
    normalsOut[b + 1]! += ny;
    normalsOut[b + 2]! += nz;
    normalsOut[c]! += nx;
    normalsOut[c + 1]! += ny;
    normalsOut[c + 2]! += nz;
  }
  if (uniqueVerts) {
    for (let u = 0; u < uniqueVerts.length; u++) {
      const p = uniqueVerts[u]! * 3;
      const l = Math.hypot(normalsOut[p]!, normalsOut[p + 1]!, normalsOut[p + 2]!);
      if (l > 1e-8) {
        const inv = 1 / l;
        normalsOut[p]! *= inv;
        normalsOut[p + 1]! *= inv;
        normalsOut[p + 2]! *= inv;
      }
    }
  } else {
    for (let p = 0; p < normalsOut.length; p += 3) {
      const l = Math.hypot(normalsOut[p]!, normalsOut[p + 1]!, normalsOut[p + 2]!);
      if (l > 1e-8) {
        const inv = 1 / l;
        normalsOut[p]! *= inv;
        normalsOut[p + 1]! *= inv;
        normalsOut[p + 2]! *= inv;
      }
    }
  }
}

function indexed(positions: Float32Array | number[], indices: MeshIndices | number[]) {
  const g = new BufferGeometry();
  const posArr = positions instanceof Float32Array ? positions : new Float32Array(positions);
  const idxArr =
    indices instanceof Uint32Array || indices instanceof Uint16Array
      ? indices
      : new Uint32Array(indices);
  const normArr = new Float32Array(posArr.length);
  computeNormalsFast(posArr, idxArr as Uint32Array, normArr);
  g.setAttribute('position', new BufferAttribute(posArr, 3));
  g.setAttribute('normal', new BufferAttribute(normArr, 3));
  g.setIndex(new BufferAttribute(idxArr, 1));
  return g;
}

// Fast indexed body mesh: keeps 100% of head, neck, shoulders, chest, back, and arms intact (zero gaps!),
// only omitting deep-interior pelvis/thigh triangles strictly inside opaque trousers or skirts above any slit.
function addIntactBodySkin(
  group: Group,
  posAttr: BufferAttribute,
  normAttr: BufferAttribute,
  model: DeformedMannequin,
  baseHeight: number,
  material: MeshPhysicalMaterial,
  hideDeepLowerBelowY: number,
  showLowerAboveY: number,
  measuredSkirt?: MeasuredSkirt,
) {
  const srcIndex = model.skin;
  const opening = measuredSkirt?.pattern.opening;
  const slitTopY = opening ? measuredSkirt.hemY + measuredSkirt.rise + 1.2 : showLowerAboveY;
  const slitSideSign = opening ? Math.sign(Math.sin(opening.angle)) : 0;

  const outIndices = new Uint32Array(srcIndex.length);
  let cursor = 0;
  for (let i = 0; i < srcIndex.length; i += 3) {
    const a = srcIndex[i]!;
    const b = srcIndex[i + 1]!;
    const c = srcIndex[i + 2]!;
    const minPosY = Math.min(
      model.positions[a * 3 + 1]!,
      model.positions[b * 3 + 1]!,
      model.positions[c * 3 + 1]!,
    );
    const visibleInSlit =
      Boolean(opening) &&
      minPosY <= slitTopY &&
      model.positions[a * 3 + 2]! > -1.2 &&
      model.positions[a * 3]! * slitSideSign >= -2.4;

    if (
      model.arms[a]! > 0.16 ||
      model.arms[b]! > 0.16 ||
      model.arms[c]! > 0.16 ||
      Math.max(model.native[a * 3 + 1]!, model.native[b * 3 + 1]!, model.native[c * 3 + 1]!) /
        baseHeight >=
        hideDeepLowerBelowY ||
      minPosY <= showLowerAboveY ||
      visibleInSlit
    ) {
      outIndices[cursor++] = a;
      outIndices[cursor++] = b;
      outIndices[cursor++] = c;
    }
  }

  const skinGeom = new BufferGeometry();
  skinGeom.setAttribute('position', posAttr);
  skinGeom.setAttribute('normal', normAttr);
  skinGeom.setIndex(new BufferAttribute(outIndices.subarray(0, cursor), 1));
  add(group, skinGeom, material);
}

// Reusable scratch arrays for zero-GC garment slicing!
let scratchCapacity = 0;
let scratchKeep = new Float32Array(0);
let scratchDisplaced = new Float32Array(0);

function ensureScratch(count: number) {
  if (count > scratchCapacity) {
    scratchCapacity = count;
    scratchKeep = new Float32Array(count);
    scratchDisplaced = new Float32Array(count * 3);
  }
}

function maskedGarmentSurface(
  group: Group,
  positionsSrc: Float32Array,
  normalsSrc: Float32Array,
  partIndices: Uint32Array,
  partVerts: Uint32Array,
  model: DeformedMannequin,
  height: number,
  material: MeshPhysicalMaterial,
  field: Field,
  offset: number | Field,
  flushBoundary = true,
) {
  ensureScratch(model.arms.length);
  const keep = scratchKeep;
  const displaced = scratchDisplaced;

  for (let u = 0; u < partVerts.length; u++) {
    const i = partVerts[u]!;
    const at = i * 3;
    const x = model.native[at]!;
    const y = model.native[at + 1]! / height;
    const z = model.native[at + 2]!;
    const arm = model.arms[i]!;
    const dVal = field(x, y, z, arm);
    keep[i] = dVal;
    const rawDist = typeof offset === 'number' ? offset : offset(x, y, z, arm);
    const seamRoll =
      flushBoundary && dVal > 0 && dVal < 0.018 ? Math.sin((dVal / 0.018) * Math.PI) * 0.11 : 0;
    const distance = flushBoundary ? mix(0.08, rawDist, smoothstep(0, 0.022, dVal)) + seamRoll : rawDist;
    displaced[at] = positionsSrc[at]! + normalsSrc[at]! * distance;
    displaced[at + 1] = positionsSrc[at + 1]! + normalsSrc[at + 1]! * distance;
    displaced[at + 2] = positionsSrc[at + 2]! + normalsSrc[at + 2]! * distance;
  }

  // Max 2 triangles (6 vertices = 18 floats) emitted per clipped source triangle
  let maxTris = 0;
  for (let i = 0; i < partIndices.length; i += 3) {
    if (
      keep[partIndices[i]!]! >= 0 ||
      keep[partIndices[i + 1]!]! >= 0 ||
      keep[partIndices[i + 2]!]! >= 0
    ) {
      maxTris += 2;
    }
  }
  if (!maxTris) {
    material.dispose();
    return;
  }

  const outPos = new Float32Array(maxTris * 9);
  const outNorm = new Float32Array(maxTris * 9);
  let outCursor = 0;
  // Fixed 5-vertex polygon ring buffer (6 floats per vertex: px, py, pz, nx, ny, nz)
  const poly = new Float32Array(30);
  const tri = [0, 0, 0];

  for (let i = 0; i < partIndices.length; i += 3) {
    const a = partIndices[i]!;
    const b = partIndices[i + 1]!;
    const c = partIndices[i + 2]!;
    const ka = keep[a]!;
    const kb = keep[b]!;
    const kc = keep[c]!;
    if (ka < 0 && kb < 0 && kc < 0) continue;

    if (ka >= 0 && kb >= 0 && kc >= 0) {
      // Fast path (~94% of interior garment triangles): zero clipping math!
      const a3 = a * 3;
      const b3 = b * 3;
      const c3 = c * 3;
      outPos[outCursor] = displaced[a3]!;
      outPos[outCursor + 1] = displaced[a3 + 1]!;
      outPos[outCursor + 2] = displaced[a3 + 2]!;
      outNorm[outCursor] = normalsSrc[a3]!;
      outNorm[outCursor + 1] = normalsSrc[a3 + 1]!;
      outNorm[outCursor + 2] = normalsSrc[a3 + 2]!;
      outCursor += 3;

      outPos[outCursor] = displaced[b3]!;
      outPos[outCursor + 1] = displaced[b3 + 1]!;
      outPos[outCursor + 2] = displaced[b3 + 2]!;
      outNorm[outCursor] = normalsSrc[b3]!;
      outNorm[outCursor + 1] = normalsSrc[b3 + 1]!;
      outNorm[outCursor + 2] = normalsSrc[b3 + 2]!;
      outCursor += 3;

      outPos[outCursor] = displaced[c3]!;
      outPos[outCursor + 1] = displaced[c3 + 1]!;
      outPos[outCursor + 2] = displaced[c3 + 2]!;
      outNorm[outCursor] = normalsSrc[c3]!;
      outNorm[outCursor + 1] = normalsSrc[c3 + 1]!;
      outNorm[outCursor + 2] = normalsSrc[c3 + 2]!;
      outCursor += 3;
      continue;
    }

    tri[0] = a;
    tri[1] = b;
    tri[2] = c;
    let polyCount = 0;
    for (let j = 0; j < 3; j++) {
      const fromIdx = tri[j]!;
      const toIdx = tri[(j + 1) % 3]!;
      const dFrom = keep[fromIdx]!;
      const dTo = keep[toIdx]!;
      const f3 = fromIdx * 3;
      if (dFrom >= 0) {
        const pOff = polyCount * 6;
        poly[pOff] = displaced[f3]!;
        poly[pOff + 1] = displaced[f3 + 1]!;
        poly[pOff + 2] = displaced[f3 + 2]!;
        poly[pOff + 3] = normalsSrc[f3]!;
        poly[pOff + 4] = normalsSrc[f3 + 1]!;
        poly[pOff + 5] = normalsSrc[f3 + 2]!;
        polyCount++;
      }
      if (dFrom < 0 !== dTo < 0) {
        const t = dFrom / (dFrom - dTo);
        const t3 = toIdx * 3;
        const nx = mix(normalsSrc[f3]!, normalsSrc[t3]!, t);
        const ny = mix(normalsSrc[f3 + 1]!, normalsSrc[t3 + 1]!, t);
        const nz = mix(normalsSrc[f3 + 2]!, normalsSrc[t3 + 2]!, t);
        const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
        const pOff = polyCount * 6;
        poly[pOff] = mix(displaced[f3]!, displaced[t3]!, t);
        poly[pOff + 1] = mix(displaced[f3 + 1]!, displaced[t3 + 1]!, t);
        poly[pOff + 2] = mix(displaced[f3 + 2]!, displaced[t3 + 2]!, t);
        poly[pOff + 3] = nx * inv;
        poly[pOff + 4] = ny * inv;
        poly[pOff + 5] = nz * inv;
        polyCount++;
      }
    }
    for (let j = 1; j + 1 < polyCount; j++) {
      for (const k of [0, j, j + 1]) {
        const pOff = k * 6;
        outPos[outCursor] = poly[pOff]!;
        outPos[outCursor + 1] = poly[pOff + 1]!;
        outPos[outCursor + 2] = poly[pOff + 2]!;
        outNorm[outCursor] = poly[pOff + 3]!;
        outNorm[outCursor + 1] = poly[pOff + 4]!;
        outNorm[outCursor + 2] = poly[pOff + 5]!;
        outCursor += 3;
      }
    }
  }

  const surface = new BufferGeometry();
  surface.setAttribute('position', new BufferAttribute(outPos.subarray(0, outCursor), 3));
  surface.setAttribute('normal', new BufferAttribute(outNorm.subarray(0, outCursor), 3));
  add(group, surface, material);
}

const costumeEase = (item: MannequinGarment | undefined, zone: Zone, actual: number, base: number) =>
  clamp(((item?.variant.measures[zone] ?? actual + base) - actual) / TAU, 0, 4.4);

function profile(
  model: DeformedMannequin,
  uniqueVerts: Uint32Array,
  nativeHeight: number,
  level: number,
  fallbackY: number,
  side = 0,
): Ring {
  let left = Infinity;
  let right = -Infinity;
  let back = Infinity;
  let front = -Infinity;
  let top = -Infinity;
  let bottom = Infinity;
  for (let idx = 0; idx < uniqueVerts.length; idx++) {
    const vertex = uniqueVerts[idx]!;
    const i = vertex * 3;
    if (model.arms[vertex]! > 0.31 || Math.abs(model.native[i + 1]! / nativeHeight - level) > 0.017)
      continue;
    if (side && model.native[i]! * side < 0) continue;
    const x = model.positions[i]!;
    const y = model.positions[i + 1]!;
    const z = model.positions[i + 2]!;
    left = Math.min(left, x);
    right = Math.max(right, x);
    back = Math.min(back, z);
    front = Math.max(front, z);
    top = Math.max(top, y);
    bottom = Math.min(bottom, y);
  }
  return {
    y: Number.isFinite(fallbackY) ? fallbackY : (top + bottom) / 2,
    x: (left + right) / 2,
    rx: (right - left) / 2,
    z: (front + back) / 2,
    rz: (front - back) / 2,
  };
}

type SplineKey = 'x' | 'z' | 'rx' | 'rz';

// Precomputes Fritsch–Carlson C1 monotone cubic spline tangents ONCE per ring array (O(1) per sample!).
function prepareMonotoneSpline(rings: Ring[]) {
  const n = rings.length;
  const keys: SplineKey[] = ['x', 'z', 'rx', 'rz'];
  const tangentsByKey = {} as Record<SplineKey, number[]>;

  for (const key of keys) {
    const tangents = new Array<number>(n).fill(0);
    if (n > 1) {
      const secants = new Array<number>(n - 1);
      for (let i = 0; i < n - 1; i++) {
        const dy = Math.max(1e-4, rings[i]!.y - rings[i + 1]!.y);
        secants[i] = ((rings[i + 1]![key] ?? 0) - (rings[i]![key] ?? 0)) / dy;
      }
      tangents[0] = secants[0]!;
      tangents[n - 1] = secants[n - 2]!;
      for (let i = 1; i < n - 1; i++) {
        const s0 = secants[i - 1]!;
        const s1 = secants[i]!;
        tangents[i] = s0 * s1 <= 0 ? 0 : (s0 + s1) * 0.5;
      }
      for (let i = 0; i < n - 1; i++) {
        const d = secants[i]!;
        if (Math.abs(d) < 1e-6) {
          tangents[i] = 0;
          tangents[i + 1] = 0;
        } else {
          const a = tangents[i]! / d;
          const b = tangents[i + 1]! / d;
          const hypot = Math.hypot(a, b);
          if (hypot > 3) {
            const tau = 3 / hypot;
            tangents[i] = tau * a * d;
            tangents[i + 1] = tau * b * d;
          }
        }
      }
    }
    tangentsByKey[key] = tangents;
  }

  return (y: number): Required<Ring> => {
    if (n === 1 || y >= rings[0]!.y) {
      const r = rings[0]!;
      return { y, x: r.x ?? 0, z: r.z ?? 0, rx: r.rx, rz: r.rz };
    }
    if (y <= rings[n - 1]!.y) {
      const r = rings[n - 1]!;
      return { y, x: r.x ?? 0, z: r.z ?? 0, rx: r.rx, rz: r.rz };
    }
    let seg = 0;
    for (let i = 0; i < n - 1; i++) {
      if (y <= rings[i]!.y && y >= rings[i + 1]!.y) {
        seg = i;
        break;
      }
    }
    const h = Math.max(1e-4, rings[seg]!.y - rings[seg + 1]!.y);
    const t = clamp((rings[seg]!.y - y) / h, 0, 1);
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const sample = (key: SplineKey) => {
      const v0 = rings[seg]![key] ?? 0;
      const v1 = rings[seg + 1]![key] ?? 0;
      const tg = tangentsByKey[key];
      return h00 * v0 + h10 * h * tg[seg]! + h01 * v1 + h11 * h * tg[seg + 1]!;
    };
    return {
      y,
      x: sample('x'),
      z: sample('z'),
      rx: sample('rx'),
      rz: sample('rz'),
    };
  };
}

function addWaistPiping(
  group: Group,
  points: Vector3[],
  radius: number,
  material: MeshPhysicalMaterial,
  detail: DetailLevel,
) {
  if (points.length < 6) return;
  const curve = new CatmullRomCurve3(points, true);
  const tubular = detail === 'high' ? 112 : 68;
  const radial = detail === 'high' ? 10 : 7;
  add(group, new TubeGeometry(curve, tubular, radius, radial, true), material);
}

function addTrousers(
  group: Group,
  model: DeformedMannequin,
  body: MannequinDimensions,
  baseHeight: number,
  topLevel: number,
  endLevel: number,
  material: MeshPhysicalMaterial,
  detail: DetailLevel,
  hasJacketOver: boolean,
  preference: FitPreference,
  item?: MannequinGarment,
) {
  const pref = fitProfile(preference);
  const samples = model.skinVerts;
  const waist = profile(model, samples, baseHeight, topLevel, NaN);
  const highHip = profile(
    model,
    samples,
    baseHeight,
    mix(topLevel, landmarks.hip, 0.52),
    mix(waist.y, body.hipY, 0.52),
  );
  const hip = profile(model, samples, baseHeight, landmarks.hip, body.hipY);
  const split = body.crotchY - body.height * 0.038;
  const wide = item?.product.cut === 'jumpsuit' ? 1.45 : 0;
  const waistEase = Math.max(
    0.38,
    0.72 + costumeEase(item, 'waist', body.waist, 4) * 0.36 + pref.waistEase,
  );
  const hipEase = Math.max(0.58, 1.12 + costumeEase(item, 'hip', body.hip, 4) * 0.42 + pref.hipEase);
  const thighEase = Math.max(
    0.52,
    1.08 + costumeEase(item, 'thigh', body.thighCircumference, 5) * 0.44 + pref.thighSlack,
  );
  const around = detail === 'high' ? 96 : 64;
  const bands = detail === 'high' ? 96 : 60;
  const evalPelvis = prepareMonotoneSpline([waist, highHip, hip]);

  if (item?.product.cut !== 'jumpsuit' && !hasJacketOver) {
    const beltPoints = Array.from({ length: 56 }, (_, k) => {
      const a = (k / 56) * TAU;
      return new Vector3(
        (waist.x ?? 0) + (waist.rx + waistEase + 0.08) * Math.sin(a),
        waist.y,
        (waist.z ?? 0) + (waist.rz + waistEase + 0.08) * Math.cos(a),
      );
    });
    addWaistPiping(group, beltPoints, 0.28, material, detail);
  }

  for (const side of [-1, 1]) {
    const levels = [0.445, 0.382, 0.33, 0.285, 0.219, 0.14, 0.08, 0.052];
    const leg = levels.map((level) => profile(model, samples, baseHeight, level, NaN, side));
    const evalLeg = prepareMonotoneSpline(leg);
    const end = leg[leg.length - 1]!.y;
    const vertices: number[] = [];
    const faces: number[] = [];
    const totalRows = bands + 2;

    for (let i = 0; i <= totalRows; i++) {
      const isHemTurn = i > bands;
      const t = Math.min(1, i / bands);
      const hemRoll = isHemTurn ? (i - bands) / 2 : 0;
      const y = mix(waist.y, end, t) + (isHemTurn ? hemRoll * 0.38 : 0);
      const bodyBand = evalPelvis(y);
      const legBand = evalLeg(y);
      const hipBlend = clamp((hip.y - y) / Math.max(1, hip.y - split), 0, 1);
      const blend = hipBlend * hipBlend * (3 - 2 * hipBlend);
      const separation = clamp((body.crotchY - y) / Math.max(1, body.crotchY - split), 0, 1);
      const unjoin = separation * separation * (3 - 2 * separation);
      const belowKnee = clamp((body.kneeY - y) / Math.max(1, body.kneeY), 0, 1);
      const hemLip = isHemTurn ? -0.3 * hemRoll : Math.exp(-(((1 - t) / 0.024) ** 2)) * 0.14;
      const slack = Math.max(0.42, thighEase + wide + belowKnee * (1.85 + pref.legTaper) + hemLip);
      const ease = mix(waistEase, hipEase, clamp((waist.y - y) / Math.max(1, waist.y - hip.y), 0, 1));
      const width = mix(bodyBand.rx + ease, Math.abs(legBand.x) + legBand.rx + slack, blend);

      for (let j = 0; j < around; j++) {
        const angle = (j / around) * TAU;
        const sin = Math.sin(angle);
        const cos = Math.cos(angle);
        const crease = unjoin * (0.18 * Math.exp(-((sin / 0.18) ** 2)) * (cos > 0 ? 1 : 0.55));
        const xAtSeam = side * Math.max(0, sin * side) * width;
        const xAtLeg = legBand.x + (legBand.rx + slack) * sin;
        const zAtPelvis = bodyBand.z + (bodyBand.rz + ease) * cos;
        const zAtLeg = legBand.z + (legBand.rz + slack * 0.8 + crease) * cos;

        vertices.push(mix(xAtSeam, xAtLeg, unjoin), y, mix(zAtPelvis, zAtLeg, blend));
        if (i < totalRows) {
          const a = i * around + j;
          const b = i * around + ((j + 1) % around);
          faces.push(a, a + around, b, b, a + around, b + around);
        }
      }
    }
    add(group, indexed(vertices, faces), material);
  }
}

type Point = [number, number, number];
type Segment = [Point, Point];

function outlinePoint(
  segments: Segment[],
  axis: 0 | 1,
  origin: [number, number],
  ray: [number, number],
) {
  let depth = 0;
  let point: Point | undefined;
  for (const [from, to] of segments) {
    const a = from[axis] - origin[0];
    const b = from[2] - origin[1];
    const dx = to[axis] - from[axis];
    const dz = to[2] - from[2];
    const cross = ray[0] * dz - ray[1] * dx;
    if (Math.abs(cross) < 0.0001) continue;
    const t = (a * ray[1] - b * ray[0]) / cross;
    if (t < 0 || t > 1) continue;
    const distance = (a * dz - b * dx) / cross;
    if (distance <= depth) continue;
    depth = distance;
    point = [mix(from[0], to[0], t), mix(from[1], to[1], t), mix(from[2], to[2], t)];
  }
  return { depth, point };
}

// Single-pass shoulder strap builder seated FLUSH on the intact shoulder skin (zero floating gap!).
function addDressStraps(
  group: Group,
  positionsSrc: Float32Array,
  model: DeformedMannequin,
  body: MannequinDimensions,
  baseline: MannequinDimensions,
  width: number,
  material: MeshPhysicalMaterial,
  detail: DetailLevel,
) {
  const indices = model.skin;
  const point = (vertex: number): Point => {
    const at = vertex * 3;
    return [positionsSrc[at]!, positionsSrc[at + 1]!, positionsSrc[at + 2]!];
  };
  const yOrigin = body.chestY + body.height * 0.008;
  const columns = detail === 'high' ? 9 : 6;
  const rows = detail === 'high' ? 48 : 30;
  const minNativeY = baseline.height * 0.66;

  for (const side of [-1, 1]) {
    const sliceXs = Array.from(
      { length: columns },
      (_, column) =>
        side * baseline.shoulder * (0.71 + mix(-width, width, column / (columns - 1)) * 0.72),
    );
    const minSliceX = Math.min(...sliceXs) - 0.5;
    const maxSliceX = Math.max(...sliceXs) + 0.5;
    const buckets: Segment[][] = Array.from({ length: columns }, () => []);

    // Single pass over upper-shoulder triangles instead of 26 full-mesh scans!
    for (let i = 0; i < indices.length; i += 3) {
      const v0 = indices[i]!;
      const v1 = indices[i + 1]!;
      const v2 = indices[i + 2]!;
      if (
        model.native[v0 * 3 + 1]! <= minNativeY ||
        model.native[v1 * 3 + 1]! <= minNativeY ||
        model.native[v2 * 3 + 1]! <= minNativeY
      )
        continue;
      const x0 = model.native[v0 * 3]!;
      const x1 = model.native[v1 * 3]!;
      const x2 = model.native[v2 * 3]!;
      const triMinX = Math.min(x0, x1, x2);
      const triMaxX = Math.max(x0, x1, x2);
      if (triMaxX < minSliceX || triMinX > maxSliceX) continue;

      const verts = [v0, v1, v2];
      const xs = [x0, x1, x2];
      for (let col = 0; col < columns; col++) {
        const targetX = sliceXs[col]!;
        if (targetX < triMinX || targetX > triMaxX) continue;
        const crossings: Point[] = [];
        for (let edge = 0; edge < 3; edge++) {
          const next = (edge + 1) % 3;
          const dFrom = xs[edge]! - targetX;
          const dTo = xs[next]! - targetX;
          if ((dFrom < 0 && dTo >= 0) || (dTo < 0 && dFrom >= 0)) {
            const a = point(verts[edge]!);
            const b = point(verts[next]!);
            const t = dFrom / (dFrom - dTo);
            crossings.push([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
          }
        }
        if (crossings.length === 2) buckets[col]!.push([crossings[0]!, crossings[1]!]);
      }
    }

    const vertices: number[] = [];
    const faces: number[] = [];
    let complete = true;
    const mid = Math.floor(columns / 2);
    for (let row = 0; row <= rows; row++) {
      const rowT = row / rows;
      const angle = mix(-0.18, Math.PI + 0.18, rowT);
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const center = outlinePoint(buckets[mid]!, 1, [yOrigin, 0], [sin, cos]).point;
      const endBlend = Math.sin(clamp(rowT, 0, 1) * Math.PI);
      for (let column = 0; column < columns; column++) {
        const colU = (column / (columns - 1)) * 2 - 1;
        const crown = (1 - colU * colU) * 0.08;
        const offset = side * body.shoulder * mix(-width, width, column / (columns - 1)) * 0.72;
        const hit =
          outlinePoint(buckets[column]!, 1, [yOrigin, 0], [sin, cos]).point ??
          (center && ([center[0] + offset, center[1], center[2]] as Point));
        if (!hit) {
          complete = false;
          continue;
        }
        // Seated directly on the intact shoulder skin (1.4–2.6 mm fabric thickness, zero floating!)
        const lift = 0.12 + endBlend * 0.14 + crown;
        vertices.push(hit[0], hit[1] + Math.max(0, sin) * lift, hit[2] + cos * lift);
        if (row === rows || column === columns - 1) continue;
        const a = row * columns + column;
        const b = a + columns;
        faces.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    if (complete) add(group, indexed(vertices, faces), material);
  }
}

function measureSkirt(
  model: DeformedMannequin,
  baseHeight: number,
  body: MannequinDimensions,
  pattern: SkirtPattern,
  preference: FitPreference,
  item?: MannequinGarment,
) {
  const pref = fitProfile(preference);
  const samples = model.skinVerts;
  const waist = profile(model, samples, baseHeight, landmarks.waist, body.waistY - 0.18);
  const highHip = profile(
    model,
    samples,
    baseHeight,
    mix(landmarks.waist, landmarks.hip, 0.52),
    mix(body.waistY, body.hipY, 0.52),
  );
  const hip = profile(model, samples, baseHeight, landmarks.hip, body.hipY - 0.5);
  const upperThigh = profile(model, samples, baseHeight, 0.42, body.crotchY - 2);
  const baseDrape = skirtDrape(body, {
    waist: item?.variant.measures.waist ?? 74,
    hip: item?.variant.measures.hip ?? 99,
    length: pattern.length + ((item?.variant.measures.waist ?? 74) - 74) * 0.12,
    stretch: item?.product.stretch ?? 0,
    folds: pattern.folds,
    flare: pattern.flare,
  });
  const drape = {
    hemY: baseDrape.hemY,
    flare: Math.max(1.5, baseDrape.flare * pref.flareScale + pref.flareAdd),
    folds: baseDrape.folds * pref.foldScale,
  };
  const hemY = Math.min(hip.y - 4, drape.hemY);
  const opening = pattern.opening;
  const rise = opening ? Math.min(opening.rise, Math.max(0, body.crotchY * 0.75 - hemY)) : 0;
  return {
    waist,
    highHip,
    hip,
    upperThigh,
    pattern,
    hemY,
    rise,
    drape,
    waistEase: Math.max(0.22, 0.52 + pref.waistEase * 0.55),
    hipEase: Math.max(0.68, 1.48 + costumeEase(item, 'hip', body.hip, 4) * 0.54 + pref.hipEase),
  };
}

type MeasuredSkirt = ReturnType<typeof measureSkirt>;

function openingAt(skirt: MeasuredSkirt, angle: number) {
  const opening = skirt.pattern.opening;
  if (!opening) return 0;
  const delta = angle - opening.angle;
  const distance = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
  return skirt.rise * clamp(1 - distance / opening.width, 0, 1) ** 1.45;
}

// Purely analytical C-infinity smooth skirt with zero grid binning (100% free of square reliefs!).
function addSkirt(
  group: Group,
  body: MannequinDimensions,
  measured: MeasuredSkirt,
  material: MeshPhysicalMaterial,
  detail: DetailLevel,
  isDress: boolean,
) {
  const { waist, highHip, hip, upperThigh, pattern, drape, waistEase, hipEase, hemY } = measured;
  const bands = detail === 'high' ? 112 : 68;
  const around = detail === 'high' ? 176 : 108;
  const vertices: number[] = [];
  const faces: number[] = [];
  const wEase = isDress ? Math.max(0.24, waistEase * 0.65) : waistEase + 0.35;
  const highHipEase = mix(wEase, hipEase, 0.58);
  const middleFlare = drape.flare * (pattern.taper ? 0.18 : 0.46) - (pattern.taper ?? 0) * 0.75;
  const lowerFlare = mix(middleFlare, drape.flare, 0.62);

  // Ensure mid-skirt never pinches narrower than actual upper-thigh width + clearance
  const midY = mix(hip.y, hemY, 0.46);
  const minMidRx = midY > upperThigh.y - 8 ? upperThigh.rx + 0.85 : 0;
  const minMidRz = midY > upperThigh.y - 8 ? upperThigh.rz + 0.85 : 0;

  const skirtRings: Ring[] = [
    { ...waist, rx: waist.rx + wEase, rz: waist.rz + wEase },
    { ...highHip, rx: highHip.rx + highHipEase, rz: highHip.rz + highHipEase },
    { ...hip, rx: hip.rx + hipEase, rz: hip.rz + hipEase },
    {
      ...hip,
      y: midY,
      rx: Math.max(minMidRx, hip.rx + hipEase + middleFlare),
      rz: Math.max(minMidRz, hip.rz + hipEase + middleFlare * 0.68),
    },
    {
      ...hip,
      y: mix(hip.y, hemY, 0.78),
      rx: Math.max(minMidRx * 0.96, hip.rx + hipEase + lowerFlare),
      rz: Math.max(minMidRz * 0.96, hip.rz + hipEase + lowerFlare * 0.7),
    },
    {
      ...hip,
      y: hemY,
      rx: hip.rx + hipEase + drape.flare,
      rz: hip.rz + hipEase + drape.flare * 0.72,
    },
  ];

  const evalSkirt = prepareMonotoneSpline(skirtRings);
  const openings = Array.from({ length: around }, (_, j) => openingAt(measured, (j / around) * TAU));
  const waistRingPoints: Vector3[] = [];
  const totalRows = bands + 2;

  for (let i = 0; i <= totalRows; i++) {
    const isHemTurn = i > bands;
    const t = Math.min(1, i / bands);
    const hemRoll = isHemTurn ? (i - bands) / 2 : 0;
    const y = mix(waist.y, hemY, t) + (isHemTurn ? hemRoll * 0.42 : 0);
    const fit = evalSkirt(Math.max(hemY, y));
    const fall = clamp((hip.y - y) / Math.max(1, hip.y - hemY), 0, 1);
    const tier =
      pattern.tiers?.reduce(
        (sum, edge) =>
          sum +
          0.5 * Math.exp(-(((t - edge) / 0.022) ** 2)) -
          0.12 * Math.exp(-(((t - (edge - 0.015)) / 0.013) ** 2)),
        0,
      ) ?? 0;
    const hemCurve = isHemTurn ? -0.38 * hemRoll : Math.exp(-(((1 - t) / 0.022) ** 2)) * 0.2;

    for (let j = 0; j < around; j++) {
      const angle = (j / around) * TAU;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const primaryPleat = Math.sin(angle * pattern.pleats + t * 0.5);
      const microDrape = 0.26 * Math.sin(angle * (pattern.pleats * 2 + 3) - t * 0.72);
      const pleat = (primaryPleat + microDrape) * drape.folds * t ** 1.35;
      const frontRise = openings[j]! * fall ** 1.42;

      const px = fit.x + (fit.rx + pleat + tier + hemCurve) * sin;
      const py = Math.max(body.height * 0.006, y + frontRise + pleat * 0.22);
      const pz = fit.z + (fit.rz + pleat + tier + hemCurve) * cos;

      if (i === 0 && j % 2 === 0) waistRingPoints.push(new Vector3(px, py, pz));
      vertices.push(px, py, pz);
      if (i < totalRows) {
        const a = i * around + j;
        const b = i * around + ((j + 1) % around);
        faces.push(a, a + around, b, b, a + around, b + around);
      }
    }
  }
  add(group, indexed(vertices, faces), material);
  addWaistPiping(group, waistRingPoints, isDress ? 0.22 : 0.32, material, detail);
}

function addTailoredLapels(
  group: Group,
  positionsSrc: Float32Array,
  normalsSrc: Float32Array,
  model: DeformedMannequin,
  body: MannequinDimensions,
  baseHeight: number,
  topOffset: Field,
  material: MeshPhysicalMaterial,
  isTuxedo: boolean,
  detail: DetailLevel,
) {
  const lapelMat = isTuxedo
    ? fabricMaterial('#1c1d22', 'Satén', { roughness: 0.32, sheen: 0.8 })
    : material;
  const steps = 20;
  const bestLeft = new Int32Array(steps + 1).fill(-1);
  const bestRight = new Int32Array(steps + 1).fill(-1);
  const distLeft = new Float32Array(steps + 1).fill(Infinity);
  const distRight = new Float32Array(steps + 1).fill(Infinity);
  const maxWidth = body.soft ? 5.5 : 6.4;

  const targetXAt = (t: number) =>
    t < 0.84 ? mix(0.35, maxWidth, t / 0.84) : mix(maxWidth, 0.4, (t - 0.84) / 0.16);

  for (let u = 0; u < model.fabricVerts.length; u++) {
    const v = model.fabricVerts[u]!;
    if (model.arms[v]! > 0.24) continue;
    const at = v * 3;
    const vx = model.native[at]!;
    const vy = model.native[at + 1]! / baseHeight;
    const vz = model.native[at + 2]!;
    if (vz < 0 || vy < 0.665 || vy > 0.868) continue;
    const s = Math.round(((vy - 0.675) / (0.858 - 0.675)) * steps);
    if (s < 0 || s > steps) continue;
    const t = s / steps;
    const tx = targetXAt(t);
    if (vx >= 0) {
      const d2 = (vx - tx) ** 2 + ((vy - mix(0.675, 0.858, t)) * baseHeight) ** 2;
      if (d2 < distRight[s]!) {
        distRight[s] = d2;
        bestRight[s] = v;
      }
    } else {
      const d2 = (vx + tx) ** 2 + ((vy - mix(0.675, 0.858, t)) * baseHeight) ** 2;
      if (d2 < distLeft[s]!) {
        distLeft[s] = d2;
        bestLeft[s] = v;
      }
    }
  }

  for (const indices of [bestLeft, bestRight]) {
    const curvePts: Vector3[] = [];
    for (let s = 0; s <= steps; s++) {
      const v = indices[s]!;
      if (v < 0) continue;
      const at = v * 3;
      const off =
        topOffset(
          model.native[at]!,
          model.native[at + 1]! / baseHeight,
          model.native[at + 2]!,
          model.arms[v]!,
        ) + 0.18;
      curvePts.push(
        new Vector3(
          positionsSrc[at]! + normalsSrc[at]! * off,
          positionsSrc[at + 1]! + normalsSrc[at + 1]! * off,
          positionsSrc[at + 2]! + normalsSrc[at + 2]! * off,
        ),
      );
    }
    if (curvePts.length >= 6) {
      const tube = new TubeGeometry(
        new CatmullRomCurve3(curvePts),
        detail === 'high' ? 56 : 32,
        0.48,
        detail === 'high' ? 10 : 7,
        false,
      );
      tube.scale(1.12, 1.0, 0.46);
      add(group, tube, lapelMat);
    }
  }
}

// Sculpted 3D hair with real recomputed vertex normals (crown volume, side part, combed strand grooves,
// natural hairline behind & above the ear with zero notches, and nested twisted chignon on female base).
let hairNormCapacity = 0;
let scratchHairNormals = new Float32Array(0);
let scratchHairDisplaced = new Float32Array(0);

function addSculptedHair(
  group: Group,
  model: DeformedMannequin,
  bodyNormals: Float32Array,
  d: MannequinDimensions,
  baseHeight: number,
  detail: DetailLevel,
) {
  const totalVerts = model.arms.length;
  if (totalVerts > hairNormCapacity) {
    hairNormCapacity = totalVerts;
    scratchHairNormals = new Float32Array(totalVerts * 3);
    scratchHairDisplaced = new Float32Array(totalVerts * 3);
  }
  ensureScratch(totalVerts);
  const keep = scratchKeep;
  const displaced = scratchHairDisplaced;
  const hairNormals = scratchHairNormals;

  const hairMat = fabricMaterial('#2b1d19', '', {
    roughness: 0.72,
    sheen: 0.46,
    sheenRoughness: 0.52,
    clearcoat: 0,
  });

  // Exact ear centers measured on MakeHuman female (z=+0.47, top=0.9364) and male (z=+0.76, top=0.9411)
  const earCenterZ = d.soft ? 0.48 : 0.76;
  const earHalfWidthZ = d.soft ? 1.48 : 1.52;

  const hairField: Field = (x, y, z) => {
    const absX = Math.abs(x);
    // Smooth longitudinal progression from nape (z=-5.8) to forehead (z=+8.8)
    const zProg = smoothstep(-5.8, 8.6, z);

    if (d.soft) {
      // Female: low covered nape (0.890) -> full coverage behind ear -> neat arch right over ear -> parted forehead
      const baseCurve = mix(0.89, 0.952, zProg ** 0.92);
      const sideLat = smoothstep(5.8, 7.2, absX);
      // Lift ONLY directly over the anatomical ear [z = -0.8..+1.8], NEVER behind the ear!
      const overEar = sideLat * Math.exp(-(((z - earCenterZ) / earHalfWidthZ) ** 2)) * 0.022;
      // Gentle salon side-part curve across forehead (part at x = -2.3 cm)
      const foreMask = smoothstep(4.2, 8.5, z) * (1 - smoothstep(4.8, 7.2, absX));
      const partDip = foreMask * (-0.005 * Math.cos(((x + 2.3) / 4.2) * Math.PI * 0.75));
      return y - (baseCurve + overEar + partDip);
    }

    // Male: clean barbershop taper nape (0.900) -> covered mastoid behind ear -> crisp arch over ear -> masculine temples
    const baseCurve = mix(0.9, 0.957, zProg ** 0.88);
    const sideLat = smoothstep(6.0, 7.5, absX);
    const overEar = sideLat * Math.exp(-(((z - earCenterZ) / earHalfWidthZ) ** 2)) * 0.023;
    const templeCorner = smoothstep(4.5, 8.2, z) * Math.exp(-(((absX - 5.1) / 1.45) ** 2)) * 0.0065;
    return y - (baseCurve + overEar + templeCorner);
  };

  const hairThickness = (x: number, y: number, z: number, dVal: number) => {
    const edgeRamp = smoothstep(0, 0.024, dVal);
    if (d.soft) {
      const crownLift = smoothstep(0.935, 0.985, y) * 1.18 + smoothstep(0.905, 0.955, y) * 0.52;
      const backGather = smoothstep(-1.0, -6.2, z) * smoothstep(0.892, 0.935, y) * 0.58;
      // Defined side-part groove at x = -2.35 cm on upper/front crown
      const partLineX = -2.35 + (0.985 - y) * 0.65;
      const partMask = smoothstep(0.946, 0.968, y) * smoothstep(-3.0, 2.5, z);
      const partGroove = -0.62 * Math.exp(-(((x - partLineX) / 0.52) ** 2)) * partMask;
      const sweepSwell = 0.34 * Math.exp(-(((x - (partLineX + 2.4)) / 2.6) ** 2)) * partMask;
      // Combed hair-lock ridges flowing toward the back chignon
      const angleAround = Math.atan2(x - partLineX * 0.4, z + 3.5);
      const strands =
        (0.11 * Math.sin(angleAround * 18 + y * 14) + 0.05 * Math.sin(angleAround * 37 - z * 0.8)) *
        smoothstep(0.008, 0.03, dVal);
      return (
        0.08 +
        edgeRamp * Math.max(0.22, 0.38 + crownLift + backGather + partGroove + sweepSwell + strands)
      );
    }

    // Male tailored taper crop: close fade at sides/nape, fuller textured quiff on top & front
    const topFade = smoothstep(0.94, 0.976, y);
    const frontQuiff = smoothstep(2.5, 9.5, z) * smoothstep(0.952, 0.975, y) * 0.48;
    const partGroove =
      -0.28 *
      Math.exp(-(((x + 3.1) / 0.55) ** 2)) *
      smoothstep(0.958, 0.978, y) *
      smoothstep(-1.0, 4.0, z);
    const strands =
      (0.085 * Math.sin(x * 2.4 + z * 0.65) + 0.04 * Math.sin(x * 5.1 - z * 1.1)) * topFade * edgeRamp;
    return 0.07 + edgeRamp * (0.2 + topFade * 1.18 + frontQuiff + partGroove + strands);
  };

  // Clear normals for hair vertices, displace scalp into 3D hair volume, then recompute TRUE sculpted normals!
  for (let u = 0; u < model.hairVerts.length; u++) {
    const i = model.hairVerts[u]!;
    const at = i * 3;
    hairNormals[at] = 0;
    hairNormals[at + 1] = 0;
    hairNormals[at + 2] = 0;
    const x = model.native[at]!;
    const y = model.native[at + 1]! / baseHeight;
    const z = model.native[at + 2]!;
    const dVal = hairField(x, y, z, 0);
    keep[i] = dVal;
    const dist = dVal > -0.025 ? hairThickness(x, y, z, Math.max(0, dVal)) : 0;
    displaced[at] = model.positions[at]! + bodyNormals[at]! * dist;
    displaced[at + 1] = model.positions[at + 1]! + bodyNormals[at + 1]! * dist;
    displaced[at + 2] = model.positions[at + 2]! + bodyNormals[at + 2]! * dist;
  }

  computeNormalsFast(displaced, model.hairTris, hairNormals, model.hairVerts);

  // Clip along dVal = 0 using the freshly computed sculpted hair positions & normals
  let maxTris = 0;
  for (let i = 0; i < model.hairTris.length; i += 3) {
    if (
      keep[model.hairTris[i]!]! >= 0 ||
      keep[model.hairTris[i + 1]!]! >= 0 ||
      keep[model.hairTris[i + 2]!]! >= 0
    ) {
      maxTris += 2;
    }
  }
  if (maxTris > 0) {
    const outPos = new Float32Array(maxTris * 9);
    const outNorm = new Float32Array(maxTris * 9);
    let outCursor = 0;
    const poly = new Float32Array(30);
    const tri = [0, 0, 0];

    for (let i = 0; i < model.hairTris.length; i += 3) {
      const a = model.hairTris[i]!;
      const b = model.hairTris[i + 1]!;
      const c = model.hairTris[i + 2]!;
      const ka = keep[a]!;
      const kb = keep[b]!;
      const kc = keep[c]!;
      if (ka < 0 && kb < 0 && kc < 0) continue;

      if (ka >= 0 && kb >= 0 && kc >= 0) {
        for (const v of [a, b, c]) {
          const v3 = v * 3;
          outPos[outCursor] = displaced[v3]!;
          outPos[outCursor + 1] = displaced[v3 + 1]!;
          outPos[outCursor + 2] = displaced[v3 + 2]!;
          outNorm[outCursor] = hairNormals[v3]!;
          outNorm[outCursor + 1] = hairNormals[v3 + 1]!;
          outNorm[outCursor + 2] = hairNormals[v3 + 2]!;
          outCursor += 3;
        }
        continue;
      }

      tri[0] = a;
      tri[1] = b;
      tri[2] = c;
      let polyCount = 0;
      for (let j = 0; j < 3; j++) {
        const fromIdx = tri[j]!;
        const toIdx = tri[(j + 1) % 3]!;
        const dFrom = keep[fromIdx]!;
        const dTo = keep[toIdx]!;
        const f3 = fromIdx * 3;
        if (dFrom >= 0) {
          const pOff = polyCount * 6;
          poly[pOff] = displaced[f3]!;
          poly[pOff + 1] = displaced[f3 + 1]!;
          poly[pOff + 2] = displaced[f3] === undefined ? 0 : displaced[f3 + 2]!;
          poly[pOff + 3] = hairNormals[f3]!;
          poly[pOff + 4] = hairNormals[f3 + 1]!;
          poly[pOff + 5] = hairNormals[f3 + 2]!;
          polyCount++;
        }
        if (dFrom < 0 !== dTo < 0) {
          const t = dFrom / (dFrom - dTo);
          const t3 = toIdx * 3;
          const nx = mix(hairNormals[f3]!, hairNormals[t3]!, t);
          const ny = mix(hairNormals[f3 + 1]!, hairNormals[t3 + 1]!, t);
          const nz = mix(hairNormals[f3 + 2]!, hairNormals[t3 + 2]!, t);
          const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
          const pOff = polyCount * 6;
          poly[pOff] = mix(displaced[f3]!, displaced[t3]!, t);
          poly[pOff + 1] = mix(displaced[f3 + 1]!, displaced[t3 + 1]!, t);
          poly[pOff + 2] = mix(displaced[f3 + 2]!, displaced[t3 + 2]!, t);
          poly[pOff + 3] = nx * inv;
          poly[pOff + 4] = ny * inv;
          poly[pOff + 5] = nz * inv;
          polyCount++;
        }
      }
      for (let j = 1; j + 1 < polyCount; j++) {
        for (const k of [0, j, j + 1]) {
          const pOff = k * 6;
          outPos[outCursor] = poly[pOff]!;
          outPos[outCursor + 1] = poly[pOff + 1]!;
          outPos[outCursor + 2] = poly[pOff + 2]!;
          outNorm[outCursor] = poly[pOff + 3]!;
          outNorm[outCursor + 1] = poly[pOff + 4]!;
          outNorm[outCursor + 2] = poly[pOff + 5]!;
          outCursor += 3;
        }
      }
    }

    const surface = new BufferGeometry();
    surface.setAttribute('position', new BufferAttribute(outPos.subarray(0, outCursor), 3));
    surface.setAttribute('normal', new BufferAttribute(outNorm.subarray(0, outCursor), 3));
    add(group, surface, hairMat);
  }

  // Female hair: sleek tucked-behind-the-ears salon bob (ears & neck 100% clear, zero floating bun!)
  if (d.soft) {
    addFemaleTuckedBob(group, model, baseHeight, hairMat, detail);
  }
}

function addEyes(group: Group, model: DeformedMannequin, detail: DetailLevel) {
  const sclera = fabricMaterial('#e2d4c5', '', { roughness: 0.64, sheen: 0.04, polygonOffset: false });
  const pupil = fabricMaterial('#352821', '', { roughness: 0.45, sheen: 0.04, polygonOffset: false });
  for (const face of model.eyes) {
    add(group, indexed(model.positions, face), sclera);
    const vertices = Array.from(new Set(face));
    const xs = vertices.map((i) => model.positions[i * 3]!);
    const ys = vertices.map((i) => model.positions[i * 3 + 1]!);
    const zs = vertices.map((i) => model.positions[i * 3 + 2]!);
    orb(
      group,
      pupil,
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
      Math.max(...zs) - 0.09,
      0.56,
      0.59,
      0.18,
      detail,
    );
  }
}

function resolveSides(side: AccessorySide | undefined, fallback: number[]) {
  if (side === 'left') return [-1];
  if (side === 'right') return [1];
  if (side === 'both') return [-1, 1];
  return fallback;
}

function sampleNecklineContour(
  model: DeformedMannequin,
  baseHeight: number,
  samplesCount: number,
  extraFrontLift: number,
) {
  // Measure true cylindrical neck column strictly inside |nativeX| < 8.5 cm (excluding outer shoulder slope!)
  let left = Infinity;
  let right = -Infinity;
  let back = Infinity;
  let frontMax = -Infinity;
  let top = -Infinity;
  let bottom = Infinity;
  for (let idx = 0; idx < model.skinVerts.length; idx++) {
    const v = model.skinVerts[idx]!;
    const at = v * 3;
    const ny = model.native[at + 1]! / baseHeight;
    if (Math.abs(model.native[at]!) > 8.2 || ny < 0.854 || ny > 0.874) continue;
    const px = model.positions[at]!;
    const py = model.positions[at + 1]!;
    const pz = model.positions[at + 2]!;
    left = Math.min(left, px);
    right = Math.max(right, px);
    back = Math.min(back, pz);
    frontMax = Math.max(frontMax, pz);
    top = Math.max(top, py);
    bottom = Math.min(bottom, py);
  }
  const cx = Number.isFinite(left) ? (left + right) / 2 : 0;
  const cz = Number.isFinite(back) ? (frontMax + back) / 2 : 0;
  const neckY = Number.isFinite(top) ? (top + bottom) / 2 : baseHeight * 0.862;
  const baseRx = (Number.isFinite(left) ? (right - left) / 2 : 5.4) + 0.24;
  const baseRz = (Number.isFinite(back) ? (frontMax - back) / 2 : 5.5) + 0.24;

  const targetX = new Float32Array(samplesCount);
  const targetY = new Float32Array(samplesCount);
  const rawZ = new Float32Array(samplesCount);

  for (let s = 0; s < samplesCount; s++) {
    const angle = (s / samplesCount) * TAU;
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const front = Math.max(0, cos);
    const drop = front ** 1.8;
    const rx = baseRx * mix(1.0, 1.32, drop);
    targetX[s] = cx + rx * sin;
    targetY[s] = mix(neckY + 0.15, neckY - 5.1, drop);
    rawZ[s] = cz + baseRz * mix(1.0, 1.18, drop) * cos;
  }

  for (let idx = 0; idx < model.skinVerts.length; idx++) {
    const v = model.skinVerts[idx]!;
    if (model.arms[v]! > 0.18) continue;
    const at = v * 3;
    const ny = model.native[at + 1]! / baseHeight;
    if (ny < 0.79 || ny > 0.875) continue;
    const px = model.positions[at]!;
    const py = model.positions[at + 1]!;
    const pz = model.positions[at + 2]!;
    if (pz <= cz) continue;
    const ang = (Math.atan2(px - cx, pz - cz) + TAU) % TAU;
    const bin = Math.round((ang / TAU) * samplesCount) % samplesCount;
    if (Math.abs(px - targetX[bin]!) > 0.95 || Math.abs(py - targetY[bin]!) > 1.15) continue;
    if (pz > rawZ[bin]!) rawZ[bin] = pz;
  }

  const points: Vector3[] = [];
  const weights = [0.12, 0.22, 0.32, 0.22, 0.12];
  for (let s = 0; s < samplesCount; s++) {
    let smoothZ = 0;
    for (let k = -2; k <= 2; k++) {
      smoothZ += rawZ[(s + k + samplesCount) % samplesCount]! * weights[k + 2]!;
    }
    const angle = (s / samplesCount) * TAU;
    const cos = Math.cos(angle);
    const front = Math.max(0, cos);
    const radialPad = 0.18 + extraFrontLift * front ** 1.4;
    points.push(
      new Vector3(
        targetX[s]! + Math.sin(angle) * 0.12,
        targetY[s]!,
        smoothZ + (cos >= 0 ? radialPad : -0.16),
      ),
    );
  }
  return points;
}

function accessory(
  group: Group,
  model: DeformedMannequin,
  baseHeight: number,
  item: MannequinGarment,
  skinTone: string,
  detail: DetailLevel,
  sidePref?: AccessorySide,
  frontChestLift = 0.18,
) {
  const vertices = model.skinVerts;
  const { product } = item;
  const hardwareHex =
    product.id === 'gemelos-plata' || product.id === 'aretes-cristal'
      ? '#cfd3da'
      : skinTone === '#513122'
        ? '#e4c398'
        : '#c9a259';
  const metalTrim = fabricMaterial(hardwareHex, 'Metal', {
    roughness: 0.2,
    metalness: 0.84,
    clearcoat: 0.32,
    polygonOffset: false,
  });

  if (product.cut === 'jewelry') {
    const earSides = resolveSides(sidePref, [-1, 1]);
    for (const direction of earSides) {
      let ear: number | undefined;
      for (let idx = 0; idx < vertices.length; idx++) {
        const i = vertices[idx]!;
        const y = model.native[i * 3 + 1]! / baseHeight;
        const x = model.native[i * 3]!;
        if (
          y > 0.892 &&
          y < 0.931 &&
          direction * x > (ear === undefined ? 0 : direction * model.native[ear * 3]!)
        )
          ear = i;
      }
      if (ear === undefined) continue;
      const i = ear * 3;
      const lobeX = model.positions[i]! - direction * 0.08;
      const lobeY = model.positions[i + 1]! - 0.58;
      const lobeZ = model.positions[i + 2]! + 0.34;

      // Seated stud cabochon flush against the earlobe (never floating!)
      orb(group, metalTrim, lobeX, lobeY, lobeZ, 0.24, 0.24, 0.2, detail);

      if (product.id === 'aretes-aro') {
        const goldHoopMat = fabricMaterial(product.hex, 'Metal', {
          roughness: 0.19,
          metalness: 0.86,
          clearcoat: 0.36,
          polygonOffset: false,
        });
        const hoop = add(
          group,
          new TorusGeometry(0.96, 0.155, detail === 'high' ? 20 : 12, detail === 'high' ? 68 : 42),
          goldHoopMat,
        );
        hoop.position.set(lobeX + direction * 0.14, lobeY - 0.88, lobeZ + 0.06);
        hoop.rotation.y = direction * 0.42;
        hoop.scale.set(1, 1.08, 0.92);
        continue;
      }

      // Delicate connecting jump-ring below stud
      const ring = add(group, new TorusGeometry(0.16, 0.045, 10, 24), metalTrim);
      ring.position.set(lobeX + direction * 0.08, lobeY - 0.3, lobeZ + 0.02);
      ring.rotation.y = Math.PI / 2;

      // Sculpted LatheGeometry pendant (faceted crystal briolette or smooth bronze teardrop)
      const isCrystal = product.id === 'aretes-cristal';
      const latheProfile = [
        new Vector2(0.01, 0),
        new Vector2(0.36, 0.26),
        new Vector2(0.56, 0.68),
        new Vector2(0.46, 1.24),
        new Vector2(0.2, 1.72),
        new Vector2(0.02, 1.98),
      ];
      const dropMat = isCrystal
        ? fabricMaterial('#dfe5ef', 'Cristal', {
            roughness: 0.09,
            metalness: 0.12,
            clearcoat: 0.94,
            polygonOffset: false,
          })
        : fabricMaterial(product.hex, 'Metal', {
            roughness: 0.22,
            metalness: 0.8,
            clearcoat: 0.3,
            polygonOffset: false,
          });
      const dropGeom = new LatheGeometry(latheProfile, isCrystal ? 10 : detail === 'high' ? 32 : 20);
      const drop = add(group, dropGeom, dropMat);
      drop.position.set(lobeX + direction * 0.1, lobeY - 2.38, lobeZ + 0.03);
      // Prong crown cap at top of pendant
      const cap = add(group, new CylinderGeometry(0.07, 0.22, 0.28, 12), metalTrim);
      cap.position.set(lobeX + direction * 0.1, lobeY - 0.52, lobeZ + 0.03);
    }
    return;
  }

  if (product.cut === 'necklace') {
    const samplesCount = detail === 'high' ? 80 : 48;
    const points = sampleNecklineContour(model, baseHeight, samplesCount, frontChestLift);
    const chainMat =
      product.id === 'collar-perla'
        ? fabricMaterial('#dfd3be', 'Seda', { roughness: 0.45, polygonOffset: false })
        : metalTrim;
    add(
      group,
      new TubeGeometry(
        new CatmullRomCurve3(points, true),
        detail === 'high' ? 112 : 64,
        product.id === 'collar-perla' ? 0.075 : 0.105,
        detail === 'high' ? 12 : 8,
        true,
      ),
      chainMat,
    );
    // Back clasp barrel at nape
    const nape = points[Math.floor(samplesCount / 2)]!;
    const clasp = add(group, new CylinderGeometry(0.18, 0.18, 0.62, 14), metalTrim);
    clasp.rotation.z = Math.PI / 2;
    clasp.position.copy(nape);

    if (product.id === 'collar-perla') {
      const pearlMat = fabricMaterial(product.hex, 'Perlas', {
        roughness: 0.18,
        metalness: 0.04,
        clearcoat: 0.82,
        sheen: 0.45,
        polygonOffset: false,
      });
      const step = detail === 'high' ? 2 : 2;
      const count = Math.floor(points.length / step);
      const beads = new InstancedMesh(
        new SphereGeometry(1, detail === 'high' ? 22 : 14, detail === 'high' ? 16 : 10),
        pearlMat,
        count,
      );
      const mtx = new Matrix4();
      const scaleVec = new Vector3();
      for (let i = 0; i < count; i++) {
        const idx = i * step;
        const angle = (idx / samplesCount) * TAU;
        const frontFactor = (Math.cos(angle) + 1) * 0.5;
        // Graduated atelier pearls: 0.44 cm at center collarbone tapering to 0.27 cm at nape
        const r = mix(0.27, 0.44, frontFactor ** 1.3);
        const pt = points[idx]!;
        mtx.makeTranslation(pt.x, pt.y, pt.z);
        mtx.scale(scaleVec.set(r, r, r));
        beads.setMatrixAt(i, mtx);
      }
      group.add(beads);
    } else {
      const frontPt = points[0]!;
      const bail = add(group, new TorusGeometry(0.18, 0.05, 10, 22), metalTrim);
      bail.position.set(frontPt.x, frontPt.y - 0.18, frontPt.z + 0.06);
      bail.rotation.y = Math.PI / 2;
      const bezel = add(group, new CylinderGeometry(0.56, 0.48, 0.24, 24), metalTrim);
      bezel.rotation.x = Math.PI / 2 - 0.18;
      bezel.position.set(frontPt.x, frontPt.y - 0.72, frontPt.z + 0.14);
      const gem = orb(
        group,
        fabricMaterial('#fff7e8', 'Cristal', {
          roughness: 0.08,
          clearcoat: 0.95,
          polygonOffset: false,
        }),
        frontPt.x,
        frontPt.y - 0.72,
        frontPt.z + 0.24,
        0.42,
        0.52,
        0.22,
        detail,
      );
      gem.rotation.x = -0.18;
    }
    return;
  }

  if (product.cut === 'tie') {
    const bandPts = sampleNecklineContour(model, baseHeight, 48, 0.22).map(
      (p) => new Vector3(p.x, p.y + 0.85, p.z),
    );
    const satinTieMat = fabricMaterial(product.hex, 'Seda', {
      roughness: 0.34,
      sheen: 0.78,
      clearcoat: 0.08,
      polygonOffset: false,
    });
    add(group, new TubeGeometry(new CatmullRomCurve3(bandPts, true), 56, 0.19, 8, true), satinTieMat);
    const frontNeck = bandPts[0]!;
    const y = frontNeck.y - 0.12;
    const zBase = frontNeck.z + 0.42;
    // Sculpted double-layer butterfly silk bow with pinched ribbon lobes
    for (const side of [-1, 1]) {
      for (const layer of [0, 1]) {
        const wing = add(
          group,
          new RoundedBoxGeometry(2.65 - layer * 0.25, 1.78 - layer * 0.22, 0.42, 4, 0.2),
          satinTieMat,
        );
        wing.position.set(side * (1.48 + layer * 0.08), y, zBase - layer * 0.22);
        wing.rotation.z = side * (0.12 - layer * 0.05);
        wing.rotation.y = -side * (0.2 + layer * 0.06);
      }
      // Subtle silk pinch pleat toward knot
      orb(group, satinTieMat, side * 0.75, y, zBase + 0.12, 0.78, 0.52, 0.36, detail);
    }
    const knot = add(group, new RoundedBoxGeometry(0.96, 1.18, 0.78, 4, 0.26), satinTieMat);
    knot.position.set(0, y, zBase + 0.22);
    return;
  }

  const defaultDirs = product.cut === 'bag' ? [1] : product.cut === 'bracelet' ? [-1] : [-1, 1];
  const directions = resolveSides(sidePref, defaultDirs);
  for (const side of directions) {
    let wrist: number | undefined;
    for (let idx = 0; idx < vertices.length; idx++) {
      const i = vertices[idx]!;
      const y = model.native[i * 3 + 1]! / baseHeight;
      if (model.arms[i]! < 0.9 || side * model.native[i * 3]! < 9 || y < 0.47 || y > 0.54) continue;
      if (wrist === undefined || side * model.positions[i * 3]! > side * model.positions[wrist * 3]!)
        wrist = i;
    }
    if (wrist === undefined) continue;
    const i = wrist * 3;
    const x = model.positions[i]!;
    const y = model.positions[i + 1]!;
    const z = model.positions[i + 2]!;

    if (product.cut === 'bag') {
      const segs = detail === 'high' ? 5 : 3;
      const bagGroup = new Group();
      const isLeatherTote = product.id === 'bolso-olivo';

      if (isLeatherTote) {
        const leatherMat = fabricMaterial(product.hex, 'Cuero', {
          roughness: 0.44,
          clearcoat: 0.18,
          polygonOffset: false,
        });
        const bodyMesh = add(bagGroup, new RoundedBoxGeometry(14.8, 10.6, 4.6, segs, 0.72), leatherMat);
        bodyMesh.position.set(0, -1.2, 0);
        // Structured front envelope flap
        const flap = add(bagGroup, new RoundedBoxGeometry(14.2, 4.6, 0.65, segs, 0.32), leatherMat);
        flap.position.set(0, 1.65, 2.18);
        // Turn-lock metallic plaque & toggle
        const plaque = add(bagGroup, new RoundedBoxGeometry(1.95, 1.35, 0.35, 3, 0.12), metalTrim);
        plaque.position.set(0, -0.35, 2.48);
        orb(bagGroup, metalTrim, 0, -0.35, 2.72, 0.48, 0.24, 0.24, detail);
        // Twin curved tubular leather top handles reaching up into the hand
        for (const zSign of [-1, 1]) {
          const handleCurve = new CatmullRomCurve3([
            new Vector3(-3.4, 3.8, zSign * 1.45),
            new Vector3(-2.5, 7.6, zSign * 0.85),
            new Vector3(0, 8.9, zSign * 0.55),
            new Vector3(2.5, 7.6, zSign * 0.85),
            new Vector3(3.4, 3.8, zSign * 1.45),
          ]);
          add(
            bagGroup,
            new TubeGeometry(handleCurve, detail === 'high' ? 36 : 22, 0.34, 10, false),
            leatherMat,
          );
        }
        bagGroup.position.set(x + side * 2.4, y - 8.2, z + 0.8);
      } else {
        // Satin evening minaudière clutch (Clutch Luz) with gold frame & kiss-lock jewel clasp
        const satinClutchMat = fabricMaterial(product.hex, 'Satén', {
          roughness: 0.36,
          sheen: 0.74,
          clearcoat: 0.12,
          polygonOffset: false,
        });
        add(bagGroup, new RoundedBoxGeometry(13.8, 7.8, 3.6, segs, 0.88), satinClutchMat);
        const frameBar = add(bagGroup, new RoundedBoxGeometry(13.2, 0.68, 3.1, 3, 0.24), metalTrim);
        frameBar.position.set(0, 3.95, 0);
        // Kiss-lock jewel spheres
        for (const kSide of [-1, 1]) {
          orb(bagGroup, metalTrim, kSide * 0.58, 4.55, 0, 0.44, 0.46, 0.42, detail);
        }
        // Delicate evening wrist chain loop
        const chainCurve = new CatmullRomCurve3([
          new Vector3(-5.8, 4.1, 0),
          new Vector3(-3.2, 6.8, 0.35),
          new Vector3(0, 7.6, 0.45),
          new Vector3(3.2, 6.8, 0.35),
          new Vector3(5.8, 4.1, 0),
        ]);
        add(
          bagGroup,
          new TubeGeometry(chainCurve, detail === 'high' ? 40 : 24, 0.13, 8, false),
          metalTrim,
        );
        bagGroup.position.set(x + side * 3.1, y - 5.2, z + 1.0);
      }
      bagGroup.rotation.z = -side * 0.12;
      bagGroup.rotation.y = side * 0.24;
      group.add(bagGroup);
    } else if (product.cut === 'bracelet') {
      const level = model.native[i + 1]!;
      let left = x;
      let right = x;
      let back = z;
      let front = z;
      for (let idx = 0; idx < vertices.length; idx++) {
        const vertex = vertices[idx]!;
        const j = vertex * 3;
        if (
          model.arms[vertex]! < 0.85 ||
          side * model.native[j]! < 9 ||
          Math.abs(model.native[j + 1]! - level) > baseHeight * 0.007
        )
          continue;
        left = Math.min(left, model.positions[j]!);
        right = Math.max(right, model.positions[j]!);
        back = Math.min(back, model.positions[j + 2]!);
        front = Math.max(front, model.positions[j + 2]!);
      }
      const cuffMat = fabricMaterial(product.hex, 'Metal', {
        roughness: 0.19,
        metalness: 0.86,
        clearcoat: 0.36,
        polygonOffset: false,
      });
      const cx = (left + right) / 2;
      const cz = (back + front) / 2;
      const rx = Math.max(1.55, (right - left) / 2 + 0.32);
      const rz = Math.max(1.68, (front - back) / 2 + 0.32);
      for (const offsetH of [-0.32, 0.32]) {
        const band = add(
          group,
          new TorusGeometry(1, 0.088, detail === 'high' ? 16 : 10, detail === 'high' ? 64 : 42),
          cuffMat,
        );
        band.rotation.x = Math.PI / 2;
        band.position.set(cx, y + 0.45 + offsetH, cz);
        band.scale.set(rx, rz, 2.6);
      }
      // Sculptural clasp medallion on outer wrist
      orb(group, cuffMat, cx + side * rx * 0.96, y + 0.45, cz + 0.15, 0.28, 0.56, 0.46, detail);
    } else {
      // Tailored cufflinks (Gemelos Plata): silver bezel + toggle stem + dark onyx inlay
      const cuffX = x + side * 0.72;
      const cuffY = y + 2.05;
      const cuffZ = z + 0.25;
      const stem = add(group, new CylinderGeometry(0.11, 0.11, 0.55, 10), metalTrim);
      stem.rotation.z = Math.PI / 2;
      stem.position.set(cuffX - side * 0.18, cuffY, cuffZ);
      const bezel = add(group, new CylinderGeometry(0.56, 0.56, 0.22, 8), metalTrim);
      bezel.rotation.z = Math.PI / 2;
      bezel.position.set(cuffX + side * 0.08, cuffY, cuffZ);
      const onyx = add(
        group,
        new CylinderGeometry(0.41, 0.41, 0.25, 16),
        fabricMaterial('#22242a', 'Cristal', {
          roughness: 0.12,
          clearcoat: 0.88,
          polygonOffset: false,
        }),
      );
      onyx.rotation.z = Math.PI / 2;
      onyx.position.set(cuffX + side * 0.1, cuffY, cuffZ);
    }
  }
}

export function countGroupTriangles(group: Group) {
  let triangles = 0;
  group.traverse((obj) => {
    if (obj instanceof Mesh) {
      const geom = obj.geometry as BufferGeometry;
      const instances = obj instanceof InstancedMesh ? obj.count : 1;
      const count = geom.index ? geom.index.count / 3 : geom.getAttribute('position').count / 3;
      triangles += count * instances;
    }
  });
  return Math.round(triangles);
}

export function buildMannequin(
  asset: MannequinAsset,
  options: MannequinOptions,
  detail: DetailLevel = 'high',
) {
  const preference: FitPreference = options.body?.preference ?? 'Regular';
  const pref = fitProfile(preference);
  const d = mannequinDimensions(options.body?.measures, options.shape);
  const baseline = mannequinDimensions({}, options.shape);
  const baseHeight = baseline.height;

  const get = (cut: Product['cut']) => options.garments.find(({ product }) => product.cut === cut);
  const dress = options.sampleSkirt ? undefined : get('dress');
  const pattern = dress ? dressPattern(dress.product) : undefined;
  const catalogSkirt = options.sampleSkirt ? undefined : get('skirt');
  const suit = options.sampleSkirt ? undefined : get('suit');
  const jumpsuit = options.sampleSkirt ? undefined : get('jumpsuit');
  const skirt = options.sampleSkirt || !!dress || !!catalogSkirt;
  const skirtPattern: SkirtPattern =
    catalogSkirt?.product.id === 'falda-perla'
      ? { length: 65, flare: 7, taper: 2, folds: 1.4, pleats: 9 }
      : sampleSkirtPattern;
  const activeSkirtPattern = pattern?.skirt ?? skirtPattern;
  const activeSkirtItem = dress ?? catalogSkirt;

  // Dynamic arm clearance proportional to actual skirt/hip radius (including fit preference!)
  let extraHipClearance = 0;
  if (skirt) {
    const previewDrape = skirtDrape(d, {
      waist: activeSkirtItem?.variant.measures.waist ?? 74,
      hip: activeSkirtItem?.variant.measures.hip ?? 99,
      length: activeSkirtPattern.length + ((activeSkirtItem?.variant.measures.waist ?? 74) - 74) * 0.12,
      stretch: activeSkirtItem?.product.stretch ?? 0,
      folds: activeSkirtPattern.folds,
      flare: activeSkirtPattern.flare,
    });
    const effFlare = Math.max(1.5, previewDrape.flare * pref.flareScale + pref.flareAdd);
    const handSpanRatio = clamp(
      (d.hipY - d.height * 0.47) / Math.max(8, d.hipY - previewDrape.hemY),
      0,
      0.42,
    );
    const skirtLateral =
      d.hipRadii.rx +
      1.6 +
      costumeEase(activeSkirtItem, 'hip', d.hip, 4) * 0.52 +
      pref.hipEase +
      effFlare * handSpanRatio +
      previewDrape.folds * pref.foldScale * 0.55;
    const baseWristX = (d.soft ? 21.8 : 24.4) * (d.height / baseHeight) ** 0.45;
    extraHipClearance = Math.max(0, skirtLateral - baseWristX + 2.1);
  } else {
    extraHipClearance = Math.max(
      0,
      (d.hipRadii.rx - baseline.hipRadii.rx) * 1.1 + Math.max(0, pref.hipEase) + 0.6,
    );
  }

  const model = deformMannequin(asset, d, baseline, { detail, extraHipClearance });
  const sharedNormals = new Float32Array(model.positions.length);
  computeNormalsFast(model.positions, model.skin, sharedNormals, model.skinVerts);
  computeNormalsFast(model.positions, model.fabric, sharedNormals, model.fabricVerts);
  const bodyPosAttr = new BufferAttribute(model.positions, 3);
  const bodyNormAttr = new BufferAttribute(sharedNormals, 3);
  const group = new Group();

  const measuredSkirt = skirt
    ? measureSkirt(model, baseHeight, d, activeSkirtPattern, preference, activeSkirtItem)
    : undefined;

  const shirt = get('shirt');
  const jacket = suit ?? get('blazer');
  const top = dress ?? jumpsuit ?? jacket ?? shirt;
  const bottom = jumpsuit ?? suit ?? get('trousers');
  const sleeveless = !jacket && shirt?.product.id === 'blusa-almendra';
  const bodice: DressPattern | undefined =
    pattern ?? (sleeveless ? { neck: 'square', strap: 0.143, skirt: sampleSkirtPattern } : undefined);
  const sleeves = !!(jacket || shirt) && !dress && !jumpsuit && !sleeveless;
  const color = (garment: MannequinGarment | undefined, fallback: string) =>
    options.tint || garment?.product.hex || fallback;

  const topLength = pattern
    ? landmarks.waist - 0.022
    : jacket
      ? 0.515
      : skirt || jumpsuit
        ? landmarks.waist - 0.022
        : 0.618;
  const waistCut = jacket ? landmarks.waist - 0.005 : skirt ? landmarks.waist : topLength + 0.004;
  const sleeveCm = top?.variant.measures.sleeve ?? 58;
  const sleeveEnd =
    !jacket && shirt?.product.id === 'blusa-borgona'
      ? 0.738
      : 0.522 + clamp((d.sleeve - sleeveCm) / baseHeight, -0.044, 0.135);
  const legEnd = bottom
    ? 0.039 +
      clamp((d.crotchY - (bottom.variant.measures.inseam ?? d.crotchY) - 6) / d.height, -0.018, 0.13)
    : 0.042 + clamp((d.waistY - d.outsideLeg) / d.height, -0.018, 0.095);

  const upperBase: Field = (x, y, z, arm) => {
    if (bodice) return dressBodice(bodice, baseline.shoulder, topLength, x, y, z, arm);
    const front = clamp((z + 1) / 10, 0, 1);
    const center = clamp(1 - Math.abs(x) / (d.soft ? 13.6 : 15.4), 0, 1);
    const neck = (sleeves ? 0.864 : 0.848) - front * center ** 1.6 * (sleeves ? 0.022 : 0.062);
    const cutaway = jacket && z > 0 ? front * clamp(1 - Math.abs(x) / 6.2, 0, 1) ** 1.8 * 0.028 : 0;
    const armLimit = sleeves ? 0.48 : 0.28;
    const trunk = Math.min(neck - y, y - (topLength + cutaway), (armLimit - arm) * 0.28);
    if (!sleeves) return trunk;
    return Math.max(trunk, Math.min((arm - 0.21) * 0.25, y - sleeveEnd, 0.844 - y));
  };

  const jacketVOpening: Field = (x, y, z) => {
    if (!jacket || dress || jumpsuit) return -1;
    const halfV = mix(0.28, d.soft ? 5.5 : 6.4, clamp((y - 0.675) / 0.18, 0, 1));
    return Math.min((z - 1.2) / 22, y - 0.675, (halfV - Math.abs(x)) / 24);
  };
  const upperJacket: Field = (x, y, z, arm) =>
    Math.min(upperBase(x, y, z, arm), -jacketVOpening(x, y, z, arm));

  // Keep 100% of upper body, shoulders, neck, and arms intact so garments NEVER float or show air gaps!
  const lowerExposeY = measuredSkirt ? measuredSkirt.hemY + 1.8 : legEnd * d.height + 1.2;
  addIntactBodySkin(
    group,
    bodyPosAttr,
    bodyNormAttr,
    model,
    baseHeight,
    skinMaterial(options.skin),
    waistCut - 0.04,
    lowerExposeY,
    measuredSkirt,
  );
  addEyes(group, model, detail);
  addSculptedHair(group, model, sharedNormals, d, baseHeight, detail);

  const chestEase = costumeEase(top, 'chest', d.chest, 4);
  const waistEase = costumeEase(top, 'waist', d.waist, 5);
  const baseBodicePad = pattern ? 0.58 : jacket ? 1.18 : 0.52;
  const bodicePadding = Math.max(0.24, baseBodicePad + pref.topSlack);

  // Smooth low-frequency anatomical offset (zero quad-grid aliasing / zero square reliefs!)
  const topOffset: Field = (_x, y, z, arm) => {
    const ease = mix(waistEase, chestEase, clamp((y - landmarks.waist) / 0.1, 0, 1));
    const cowl =
      pattern?.neck === 'cowl'
        ? Math.exp(-(((y - 0.742) / 0.042) ** 2)) * clamp((z - 3.6) / 7, 0, 1) * 0.38
        : 0;
    const jacketSkirtClearance =
      jacket && y < landmarks.waist + 0.02 ? clamp((landmarks.waist + 0.02 - y) / 0.1, 0, 1) * 0.45 : 0;
    const sleeve =
      pattern?.sleeve === 'flutter'
        ? clamp((0.824 - y) / 0.09, 0, 1) * arm * (2.2 + Math.max(0, pref.topSlack))
        : pattern?.sleeve === 'long'
          ? arm * (0.52 + pref.topSlack * 0.45)
          : jacket
            ? arm * (0.45 + pref.topSlack * 0.4)
            : sleeves
              ? arm * Math.max(0, pref.topSlack * 0.45)
              : 0;
    return bodicePadding + ease * (1 - arm * 0.78) * 0.46 + cowl + jacketSkirtClearance + sleeve;
  };

  const topFabric = fabricMaterial(color(top, '#ab8b80'), top?.product.material ?? 'Crepé');
  maskedGarmentSurface(
    group,
    model.positions,
    sharedNormals,
    model.fabric,
    model.fabricVerts,
    model,
    baseHeight,
    topFabric,
    upperJacket,
    topOffset,
    true,
  );
  if (bodice?.strap)
    addDressStraps(group, model.positions, model, d, baseline, bodice.strap, topFabric, detail);

  if (jacket && !dress && !jumpsuit) {
    const insert: Field = (x, y, z, arm) =>
      Math.min(
        upperBase(x, y, z, arm) + 0.006,
        (z - 0.4) / 28,
        y - 0.655,
        (mix(1.2, d.soft ? 7.2 : 8.2, clamp((y - 0.655) / 0.2, 0, 1)) - Math.abs(x)) / 32,
      );
    maskedGarmentSurface(
      group,
      model.positions,
      sharedNormals,
      model.fabric,
      model.fabricVerts,
      model,
      baseHeight,
      fabricMaterial(shirt?.product.hex ?? '#f4eadb', shirt?.product.material ?? 'Algodón'),
      insert,
      (x, y, z, arm) => Math.max(0.18, topOffset(x, y, z, arm) - 0.34),
      true,
    );
    addTailoredLapels(
      group,
      model.positions,
      sharedNormals,
      model,
      d,
      baseHeight,
      topOffset,
      topFabric,
      jacket.product.id === 'esmoquin-medianoche',
      detail,
    );
    const buttonMat = fabricMaterial(
      jacket.product.id === 'esmoquin-medianoche' ? '#1c1d22' : '#9c7858',
      jacket.product.id === 'esmoquin-medianoche' ? 'Satén' : 'Metal',
      { polygonOffset: false },
    );
    for (const level of [0.625, 0.662]) {
      const ring = profile(
        model,
        model.fabricVerts,
        baseHeight,
        level,
        d.waistY + (level - landmarks.waist) * d.height,
      );
      if (Number.isFinite(ring.rz))
        orb(
          group,
          buttonMat,
          0,
          ring.y,
          ring.z! + ring.rz + bodicePadding + 0.42,
          0.44,
          0.44,
          0.22,
          detail,
        );
    }
  }

  if (shirt && !dress && !jumpsuit && !sleeveless) {
    const shirtButtonMat = fabricMaterial('#f8f2e8', 'Perlas', {
      roughness: 0.24,
      clearcoat: 0.65,
      polygonOffset: false,
    });
    const levels = jacket ? [0.71, 0.755, 0.8] : [0.64, 0.695, 0.75, 0.805];
    for (const level of levels) {
      const ring = profile(
        model,
        model.fabricVerts,
        baseHeight,
        level,
        d.waistY + (level - landmarks.waist) * d.height,
      );
      if (Number.isFinite(ring.rz)) {
        orb(
          group,
          shirtButtonMat,
          0,
          ring.y,
          (ring.z ?? 0) +
            ring.rz +
            (jacket ? Math.max(0.18, bodicePadding - 0.1) : bodicePadding + 0.25),
          0.26,
          0.26,
          0.14,
          detail,
        );
      }
    }
  }

  if (measuredSkirt) {
    addSkirt(
      group,
      d,
      measuredSkirt,
      fabricMaterial(
        color(dress ?? catalogSkirt, '#733949'),
        (dress ?? catalogSkirt)?.product.material ?? 'Crepé',
      ),
      detail,
      Boolean(pattern),
    );
  } else {
    addTrousers(
      group,
      model,
      d,
      baseHeight,
      waistCut,
      legEnd,
      fabricMaterial(color(bottom, '#8f7970'), bottom?.product.material ?? 'Gabardina'),
      detail,
      Boolean(jacket),
      preference,
      bottom,
    );
  }

  // Sculpted court shoes / dress loafers with anatomical vamp cut + darker leather sole welt
  const shoeUpperColor = d.soft ? '#4e352e' : '#322622';
  maskedGarmentSurface(
    group,
    model.positions,
    sharedNormals,
    model.shoeTris,
    model.shoeVerts,
    model,
    baseHeight,
    fabricMaterial(shoeUpperColor, 'Cuero', { roughness: 0.4, clearcoat: 0.22 }),
    (x, y, z, arm) => {
      const vampScoop = d.soft
        ? clamp((z - 1.5) / 8.5, 0, 1) * clamp(1 - Math.abs(Math.abs(x) - 6.8) / 4.2, 0, 1) * 0.017
        : 0;
      const shoeTop = (d.soft ? 0.036 : 0.043) + clamp(-z / 320, -0.008, 0.012) - vampScoop;
      return Math.min(shoeTop - y, 0.5 - arm);
    },
    0.34,
    true,
  );
  maskedGarmentSurface(
    group,
    model.positions,
    sharedNormals,
    model.shoeTris,
    model.shoeVerts,
    model,
    baseHeight,
    fabricMaterial('#261b18', 'Cuero', { roughness: 0.55 }),
    (_x, y, _z, arm) => Math.min(0.0125 - y, 0.5 - arm),
    0.48,
    false,
  );

  const frontNeckCovered = upperJacket(0, 0.805, 6, 0) > 0;
  const frontChestLift = frontNeckCovered ? bodicePadding + 0.22 : 0.16;

  for (const item of options.garments) {
    if (isAccessory(item.product.cut)) {
      accessory(
        group,
        model,
        baseHeight,
        item,
        options.skin,
        detail,
        options.accessorySides?.[item.product.cut],
        frontChestLift,
      );
    }
  }

  return group;
}
