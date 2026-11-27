import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Body, Product, Variant, Zone } from '../../domain/types';
import { isAccessory } from '../../domain/garments';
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

export type MannequinGarment = { product: Product; variant: Variant };
export type MannequinOptions = {
  body?: Body;
  garments: MannequinGarment[];
  shape: MannequinShape;
  skin: string;
  tint: string;
  sampleSkirt: boolean;
};
type Field = (x: number, y: number, z: number, arm: number) => number;
type MeshField = (x: number, y: number, z: number, arm: number, vertex: number) => number;
const TAU = Math.PI * 2;
const matte = (color: string | Color, roughness = 0.79, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness, side: DoubleSide });

function add(group: Group, geometry: BufferGeometry, material: MeshStandardMaterial) {
  const mesh = new Mesh(geometry, material);
  group.add(mesh);
  return mesh;
}

function orb(
  group: Group,
  material: MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
) {
  const mesh = add(group, new SphereGeometry(1, 36, 24), material);
  mesh.position.set(x, y, z);
  mesh.scale.set(rx, ry, rz);
  return mesh;
}

function indexed(positions: Float32Array | number[], indices: MeshIndices | number[]) {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    positions instanceof Float32Array
      ? new BufferAttribute(positions, 3)
      : new Float32BufferAttribute(positions, 3),
  );
  g.setIndex(Array.isArray(indices) ? indices : new BufferAttribute(indices, 1));
  g.computeVertexNormals();
  return g;
}

type SurfaceVertex = { values: number[]; distance: number };

// Cutting triangles at the garment edges keeps collars and hems smooth on the source topology.
function maskedSurface(
  group: Group,
  geometry: BufferGeometry,
  model: DeformedMannequin,
  height: number,
  material: MeshStandardMaterial,
  field: MeshField,
  offset: number | Field = 0,
) {
  const pos = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const index = geometry.index!.array;
  const keep = new Float32Array(model.arms.length);
  const displaced = new Float32Array(pos.count * 3);
  for (let i = 0; i < keep.length; i++) {
    const at = i * 3;
    const x = model.native[at]!;
    const y = model.native[at + 1]! / height;
    const z = model.native[at + 2]!;
    const arm = model.arms[i]!;
    keep[i] = field(x, y, z, arm, i);
    const distance = typeof offset === 'number' ? offset : offset(x, y, z, arm);
    displaced[at] = pos.getX(i) + normal.getX(i) * distance;
    displaced[at + 1] = pos.getY(i) + normal.getY(i) * distance;
    displaced[at + 2] = pos.getZ(i) + normal.getZ(i) * distance;
  }
  const positions: number[] = [];
  const normals: number[] = [];
  const vertex = (i: number): SurfaceVertex => ({
    values: [
      displaced[i * 3]!,
      displaced[i * 3 + 1]!,
      displaced[i * 3 + 2]!,
      normal.getX(i),
      normal.getY(i),
      normal.getZ(i),
    ],
    distance: keep[i]!,
  });
  const append = ({ values }: SurfaceVertex) => {
    positions.push(values[0]!, values[1]!, values[2]!);
    normals.push(values[3]!, values[4]!, values[5]!);
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]!;
    const b = index[i + 1]!;
    const c = index[i + 2]!;
    if (keep[a]! < 0 && keep[b]! < 0 && keep[c]! < 0) continue;
    const vertices = [vertex(a), vertex(b), vertex(c)];
    const polygon: SurfaceVertex[] = [];
    for (let j = 0; j < 3; j++) {
      const from = vertices[j]!;
      const to = vertices[(j + 1) % 3]!;
      if (from.distance >= 0) polygon.push(from);
      if (from.distance < 0 !== to.distance < 0) {
        const t = from.distance / (from.distance - to.distance);
        polygon.push({
          distance: 0,
          values: from.values.map((value, k) => mix(value, to.values[k]!, t)),
        });
      }
    }
    for (let j = 1; j + 1 < polygon.length; j++) {
      append(polygon[0]!);
      append(polygon[j]!);
      append(polygon[j + 1]!);
    }
  }
  if (!positions.length) {
    material.dispose();
    return;
  }
  const surface = new BufferGeometry();
  surface.setAttribute('position', new Float32BufferAttribute(positions, 3));
  surface.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  add(group, surface, material);
}

const costumeEase = (item: MannequinGarment | undefined, zone: Zone, actual: number, base: number) =>
  clamp(((item?.variant.measures[zone] ?? actual + base) - actual) / TAU, 0, 4.1);

function profile(
  model: DeformedMannequin,
  vertices: MeshIndices,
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
  for (const vertex of vertices) {
    const i = vertex * 3;
    if (model.arms[vertex]! > 0.32 || Math.abs(model.native[i + 1]! / nativeHeight - level) > 0.017)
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

function section(rings: Ring[], y: number): Required<Ring> {
  const next = rings.findIndex((ring, i) => i > 0 && y >= ring.y);
  const at = next < 0 ? rings.length - 1 : next;
  const from = rings[at - 1]!;
  const to = rings[at]!;
  const before = rings[Math.max(0, at - 2)]!;
  const after = rings[Math.min(rings.length - 1, at + 1)]!;
  const length = Math.max(0.001, from.y - to.y);
  const t = clamp((from.y - y) / length, 0, 1);
  const sample = (key: 'x' | 'z' | 'rx' | 'rz') => {
    const a = from[key] ?? 0;
    const b = to[key] ?? 0;
    const m0 = ((b - (before[key] ?? 0)) * length) / Math.max(0.001, before.y - to.y);
    const m1 = (((after[key] ?? 0) - a) * length) / Math.max(0.001, from.y - after.y);
    const curve = mix(a, b, t * t * (3 - 2 * t)) + t * (1 - t) * (m0 * (1 - t) - m1 * t);
    return clamp(curve, Math.min(a, b), Math.max(a, b));
  };
  return {
    y,
    x: sample('x'),
    z: sample('z'),
    rx: sample('rx'),
    rz: sample('rz'),
  };
}

function addTrousers(
  group: Group,
  model: DeformedMannequin,
  samples: MeshIndices,
  body: MannequinDimensions,
  baseHeight: number,
  topLevel: number,
  endLevel: number,
  material: MeshStandardMaterial,
  item?: MannequinGarment,
) {
  const waist = profile(model, samples, baseHeight, topLevel, NaN);
  const hip = profile(model, samples, baseHeight, landmarks.hip, body.hipY);
  const split = body.crotchY - body.height * 0.041;
  const wide = item?.product.cut === 'jumpsuit' ? 1.25 : 0;
  const waistEase = 0.75 + costumeEase(item, 'waist', body.waist, 4) * 0.37;
  const hipEase = 1.05 + costumeEase(item, 'hip', body.hip, 4) * 0.4;
  const thighEase = 1.05 + costumeEase(item, 'thigh', body.thighCircumference, 5) * 0.43;
  const around = 80;
  const bands = 84;
  for (const side of [-1, 1]) {
    const levels = [0.445, 0.382, 0.285, 0.219, 0.14, 0.08, 0.052];
    const leg = levels.map((level) => profile(model, samples, baseHeight, level, NaN, side));
    const end = profile(model, samples, baseHeight, endLevel, NaN, side).y;
    const vertices: number[] = [];
    const faces: number[] = [];
    for (let i = 0; i <= bands; i++) {
      const y = mix(waist.y, end, i / bands);
      const bodyBand = section([waist, hip], y);
      const legBand = section(leg, y);
      const hipBlend = clamp((hip.y - y) / Math.max(1, hip.y - split), 0, 1);
      const blend = hipBlend * hipBlend * (3 - 2 * hipBlend);
      const separation = clamp((body.crotchY - y) / (body.crotchY - split), 0, 1);
      const unjoin = separation * separation * (3 - 2 * separation);
      const belowKnee = clamp((body.kneeY - y) / body.kneeY, 0, 1);
      const slack = thighEase + wide + belowKnee * 2;
      const ease = mix(waistEase, hipEase, clamp((waist.y - y) / Math.max(1, waist.y - hip.y), 0, 1));
      const width = mix(bodyBand.rx + ease, Math.abs(legBand.x) + legBand.rx + slack, blend);
      for (let j = 0; j < around; j++) {
        const angle = (j / around) * TAU;
        const sin = Math.sin(angle);
        const cos = Math.cos(angle);
        const xAtSeam = side * Math.max(0, sin * side) * width;
        const xAtLeg = legBand.x + (legBand.rx + slack) * sin;
        const zAtPelvis = bodyBand.z + (bodyBand.rz + ease) * cos;
        const zAtLeg = legBand.z + (legBand.rz + slack * 0.77) * cos;
        vertices.push(mix(xAtSeam, xAtLeg, unjoin), y, mix(zAtPelvis, zAtLeg, blend));
        if (i < bands) {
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

function sliceFabric(
  fabric: BufferGeometry,
  signedDistance: (vertex: number) => number,
  point: (vertex: number) => Point,
  included: (vertex: number) => boolean,
) {
  const indices = fabric.index!.array;
  const segments: Segment[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const vertices = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    if (!vertices.every(included)) continue;
    const distances = vertices.map(signedDistance);
    const crossings: Point[] = [];
    for (let edge = 0; edge < 3; edge++) {
      const next = (edge + 1) % 3;
      const from = distances[edge]!;
      const to = distances[next]!;
      const enters = from < 0 && to >= 0;
      const leaves = to < 0 && from >= 0;
      if (!enters && !leaves) continue;
      const a = point(vertices[edge]!);
      const b = point(vertices[next]!);
      const t = from / (from - to);
      crossings.push([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
    }
    if (crossings.length === 2) segments.push([crossings[0]!, crossings[1]!]);
  }
  return segments;
}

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

function traceWaist(fabric: BufferGeometry, arms: Float32Array, waist: Ring, padding: number) {
  const positions = fabric.getAttribute('position');
  const normals = fabric.getAttribute('normal');
  const point = (vertex: number): Point => [
    positions.getX(vertex) + normals.getX(vertex) * padding,
    positions.getY(vertex) + normals.getY(vertex) * padding,
    positions.getZ(vertex) + normals.getZ(vertex) * padding,
  ];
  const segments = sliceFabric(
    fabric,
    (vertex) => positions.getY(vertex) + normals.getY(vertex) * padding - waist.y,
    point,
    (vertex) => arms[vertex]! < 0.39,
  );
  return (x: number, z: number) =>
    outlinePoint(segments, 0, [waist.x ?? 0, waist.z ?? 0], [x, z]).depth || 1;
}

function addDressStraps(
  group: Group,
  fabric: BufferGeometry,
  model: DeformedMannequin,
  body: MannequinDimensions,
  baseline: MannequinDimensions,
  width: number,
  material: MeshStandardMaterial,
) {
  const positions = fabric.getAttribute('position');
  const point = (vertex: number): Point => [
    positions.getX(vertex),
    positions.getY(vertex),
    positions.getZ(vertex),
  ];
  const y = body.chestY + body.height * 0.013;
  const columns = 7;
  const rows = 40;
  for (const side of [-1, 1]) {
    const sections = Array.from({ length: columns }, (_, column) => {
      const x = side * baseline.shoulder * (0.72 + mix(-width, width, column / (columns - 1)) * 0.78);
      return sliceFabric(
        fabric,
        (vertex) => model.native[vertex * 3]! - x,
        point,
        (vertex) => model.native[vertex * 3 + 1]! > baseline.height * 0.66,
      );
    });
    const vertices: number[] = [];
    const faces: number[] = [];
    let complete = true;
    for (let row = 0; row <= rows; row++) {
      const angle = mix(-0.095, Math.PI + 0.095, row / rows);
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const center = outlinePoint(sections[(columns - 1) / 2]!, 1, [y, 0], [sin, cos]).point;
      for (let column = 0; column < columns; column++) {
        const offset = side * body.shoulder * mix(-width, width, column / (columns - 1)) * 0.78;
        const hit =
          outlinePoint(sections[column]!, 1, [y, 0], [sin, cos]).point ??
          (center && ([center[0] + offset, center[1], center[2]] as Point));
        if (!hit) {
          complete = false;
          continue;
        }
        const lift = 0.51 + Math.sin((row / rows) * Math.PI) * 0.38;
        vertices.push(hit[0], hit[1] + sin * lift, hit[2] + cos * lift);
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
  vertices: MeshIndices,
  baseHeight: number,
  body: MannequinDimensions,
  pattern: SkirtPattern,
  item?: MannequinGarment,
) {
  const waist = profile(model, vertices, baseHeight, landmarks.waist, body.waistY - 0.28);
  const hip = profile(model, vertices, baseHeight, landmarks.hip, body.hipY - 0.8);
  const drape = skirtDrape(body, {
    waist: item?.variant.measures.waist ?? 74,
    hip: item?.variant.measures.hip ?? 99,
    length: pattern.length + ((item?.variant.measures.waist ?? 74) - 74) * 0.12,
    stretch: item?.product.stretch ?? 0,
    folds: pattern.folds,
    flare: pattern.flare,
  });
  const hemY = Math.min(hip.y - 4, drape.hemY);
  const opening = pattern.opening;
  const rise = opening ? Math.min(opening.rise, Math.max(0, body.crotchY * 0.75 - hemY)) : 0;
  return {
    waist,
    hip,
    pattern,
    hemY,
    rise,
    drape,
    hipEase: 1.75 + costumeEase(item, 'hip', body.hip, 4) * 0.56,
  };
}

type MeasuredSkirt = ReturnType<typeof measureSkirt>;

function openingAt(skirt: MeasuredSkirt, angle: number) {
  const opening = skirt.pattern.opening;
  if (!opening) return 0;
  const delta = angle - opening.angle;
  const distance = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
  return skirt.rise * clamp(1 - distance / opening.width, 0, 1) ** 1.35;
}

function addSkirt(
  group: Group,
  body: MannequinDimensions,
  measured: MeasuredSkirt,
  material: MeshStandardMaterial,
  join?: ReturnType<typeof traceWaist>,
) {
  const { waist, hip, pattern, drape, hipEase, hemY } = measured;
  const bands = 84;
  const around = 128;
  const vertices: number[] = [];
  const faces: number[] = [];
  const waistEase = join ? 0.22 : 1.42;
  const middleFlare = drape.flare * (pattern.taper ? 0.16 : 0.47) - (pattern.taper ?? 0);
  const skirt = [
    { ...waist, rx: waist.rx + waistEase, rz: waist.rz + waistEase },
    { ...hip, rx: hip.rx + hipEase, rz: hip.rz + hipEase },
    {
      ...hip,
      y: mix(hip.y, hemY, 0.53),
      rx: hip.rx + hipEase + middleFlare,
      rz: hip.rz + hipEase + middleFlare * 0.63,
    },
    {
      ...hip,
      y: hemY,
      rx: hip.rx + hipEase + drape.flare,
      rz: hip.rz + hipEase + drape.flare * 0.66,
    },
  ];
  const waistScales = Array.from({ length: around }, (_, j) => {
    const angle = (j / around) * TAU;
    return join?.(waist.rx * Math.sin(angle), waist.rz * Math.cos(angle)) ?? 1;
  });
  const openings = Array.from({ length: around }, (_, j) => openingAt(measured, (j / around) * TAU));
  for (let i = 0; i <= bands; i++) {
    const t = i / bands;
    const y = mix(waist.y, hemY, t);
    const fit = section(skirt, y);
    const toHip = clamp((waist.y - y) / (waist.y - hip.y), 0, 1);
    const fall = clamp((hip.y - y) / (hip.y - hemY), 0, 1);
    const tier =
      pattern.tiers?.reduce((sum, edge) => sum + 0.48 * Math.exp(-(((t - edge) / 0.021) ** 2)), 0) ?? 0;
    for (let j = 0; j < around; j++) {
      const angle = (j / around) * TAU;
      const pleat =
        (Math.sin(angle * pattern.pleats + t * 0.55) +
          0.29 * Math.sin(angle * (pattern.pleats + 5) - t * 0.8)) *
        drape.folds *
        t ** 1.28;
      const waistScale = mix(waistScales[j]!, 1, toHip);
      const frontRise = openings[j]! * fall ** 1.45;
      vertices.push(
        fit.x + (fit.rx * waistScale + pleat + tier) * Math.sin(angle),
        Math.max(body.height * 0.006, y + frontRise + pleat * 0.3),
        fit.z + (fit.rz * waistScale + pleat + tier) * Math.cos(angle),
      );
      if (i < bands) {
        const a = i * around + j;
        const b = i * around + ((j + 1) % around);
        faces.push(a, a + around, b, b, a + around, b + around);
      }
    }
  }
  add(group, indexed(vertices, faces), material);
}

function addEyes(group: Group, asset: MannequinAsset, model: DeformedMannequin) {
  const white = '#e6d7c8';
  const pupil = matte('#392c25', 0.49);
  for (const face of asset.eyes) {
    add(group, indexed(model.positions, face), matte(white, 0.57));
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
    );
  }
}

function accessory(
  group: Group,
  model: DeformedMannequin,
  vertices: MeshIndices,
  baseHeight: number,
  item: MannequinGarment,
  skinTone: string,
) {
  const { product } = item;
  const material = matte(product.hex, 0.47, 0.25);
  if (product.cut === 'jewelry') {
    for (const direction of [-1, 1]) {
      let ear: number | undefined;
      for (let i = 0; i < model.arms.length; i++) {
        const y = model.native[i * 3 + 1]! / baseHeight;
        const x = model.native[i * 3]!;
        if (
          y > 0.891 &&
          y < 0.932 &&
          direction * x > (ear === undefined ? 0 : direction * model.native[ear * 3]!)
        )
          ear = i;
      }
      if (ear !== undefined) {
        const i = ear * 3;
        if (product.id === 'aretes-aro') {
          const hoop = add(group, new TorusGeometry(0.89, 0.14, 12, 48), material);
          hoop.position.set(
            model.positions[i]! + direction * 0.24,
            model.positions[i + 1]! - 1.22,
            model.positions[i + 2]! + 0.55,
          );
          hoop.rotation.y = direction * 0.32;
          continue;
        }
        orb(
          group,
          material,
          model.positions[i]! + direction * 0.2,
          model.positions[i + 1]! - 1.2,
          model.positions[i + 2]! + 0.45,
          0.62,
          1.25,
          0.6,
        );
      }
    }
    return;
  }
  if (product.cut === 'necklace') {
    const neck = profile(model, vertices, baseHeight, 0.851, NaN);
    const chest = profile(model, vertices, baseHeight, 0.784, NaN);
    const points = Array.from({ length: 64 }, (_, i) => {
      const angle = (i / 64) * TAU;
      const front = Math.max(0, Math.cos(angle));
      const drop = front ** 1.8;
      return new Vector3(
        (neck.rx * 0.62 + 1.3) * Math.sin(angle),
        neck.y + 0.3 - drop * 7,
        (neck.z ?? 0) +
          (neck.rz + 0.98) * Math.cos(angle) +
          drop * Math.max(0, (chest.z ?? 0) + chest.rz - ((neck.z ?? 0) + neck.rz) + 0.8),
      );
    });
    add(group, new TubeGeometry(new CatmullRomCurve3(points, true), 88, 0.14, 10, true), material);
    if (product.id === 'collar-perla') {
      const beads = new InstancedMesh(new SphereGeometry(0.38, 20, 14), material, points.length / 2);
      const position = new Matrix4();
      for (let i = 0; i < points.length; i += 2) {
        const { x, y, z } = points[i]!;
        beads.setMatrixAt(i / 2, position.makeTranslation(x, y, z));
      }
      group.add(beads);
    } else {
      const { x, y, z } = points[0]!;
      orb(group, material, x, y - 0.54, z + 0.18, 0.64, 0.91, 0.31);
    }
    return;
  }
  if (product.cut === 'tie') {
    const neck = profile(model, vertices, baseHeight, 0.85, NaN);
    const y = neck.y + 0.5;
    for (const side of [-1, 1]) {
      const wing = orb(group, material, side * 2.06, y, (neck.z ?? 0) + neck.rz + 1.6, 2.5, 1.33, 0.77);
      wing.rotation.z = side * 0.23;
    }
    orb(group, material, 0, y, (neck.z ?? 0) + neck.rz + 2.05, 1.05, 1.05, 0.72);
    return;
  }
  const directions = product.cut === 'bag' ? [1] : product.cut === 'bracelet' ? [-1] : [-1, 1];
  for (const side of directions) {
    let wrist: number | undefined;
    for (let i = 0; i < model.arms.length; i++) {
      const y = model.native[i * 3 + 1]! / baseHeight;
      if (model.arms[i]! < 0.92 || side * model.native[i * 3]! < 9 || y < 0.47 || y > 0.52) continue;
      if (wrist === undefined || model.positions[i * 3 + 2]! > model.positions[wrist * 3 + 2]!)
        wrist = i;
    }
    if (wrist === undefined) continue;
    const i = wrist * 3;
    const x = model.positions[i]!;
    const y = model.positions[i + 1]!;
    const z = model.positions[i + 2]!;
    if (product.cut === 'bag') {
      const bag = add(group, new RoundedBoxGeometry(14.8, 8.5, 4.1, 3, 0.65), material);
      bag.position.set(x + 2.9, y - 3.8, z + 1.3);
      bag.rotation.z = -0.16;
      orb(
        group,
        matte(skinTone === '#513122' ? '#e4c398' : '#be9569', 0.42, 0.35),
        x + 2.9,
        y - 3.1,
        z + 3.43,
        0.91,
        0.63,
        0.3,
      );
    } else if (product.cut === 'bracelet') {
      const level = model.native[i + 1]!;
      let left = x;
      let right = x;
      let back = z;
      let front = z;
      for (const vertex of vertices) {
        const j = vertex * 3;
        if (
          model.arms[vertex]! < 0.86 ||
          side * model.native[j]! < 9 ||
          Math.abs(model.native[j + 1]! - level) > baseHeight * 0.006
        )
          continue;
        left = Math.min(left, model.positions[j]!);
        right = Math.max(right, model.positions[j]!);
        back = Math.min(back, model.positions[j + 2]!);
        front = Math.max(front, model.positions[j + 2]!);
      }
      const band = add(group, new TorusGeometry(1, 0.106, 14, 60), material);
      band.rotation.x = Math.PI / 2;
      band.position.set((left + right) / 2, y + 0.3, (back + front) / 2);
      band.scale.set(
        Math.max(1.55, (right - left) / 2 + 0.34),
        Math.max(1.7, (front - back) / 2 + 0.34),
        3.9,
      );
    } else {
      orb(group, material, x, y, z + 1.5, 0.7, 0.7, 0.45);
    }
  }
}

export function buildMannequin(asset: MannequinAsset, options: MannequinOptions) {
  const d = mannequinDimensions(options.body?.measures, options.shape);
  const baseline = mannequinDimensions({}, options.shape);
  const baseHeight = baseline.height;
  const model = deformMannequin(asset, d, baseline);
  const body = indexed(model.positions, asset.skin);
  const fabric = indexed(model.positions, asset.fabric);
  const group = new Group();
  const get = (cut: Product['cut']) => options.garments.find(({ product }) => product.cut === cut);
  const dress = options.sampleSkirt ? undefined : get('dress');
  const pattern = dress ? dressPattern(dress.product) : undefined;
  const catalogSkirt = options.sampleSkirt ? undefined : get('skirt');
  const suit = options.sampleSkirt ? undefined : get('suit');
  const jumpsuit = options.sampleSkirt ? undefined : get('jumpsuit');
  const skirt = options.sampleSkirt || !!dress || !!catalogSkirt;
  const skirtPattern =
    catalogSkirt?.product.id === 'falda-perla'
      ? { length: 65, flare: 7, taper: 2, folds: 1.4, pleats: 9 }
      : sampleSkirtPattern;
  const measuredSkirt = skirt
    ? measureSkirt(
        model,
        asset.fabric,
        baseHeight,
        d,
        pattern?.skirt ?? skirtPattern,
        dress ?? catalogSkirt,
      )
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
  const texture = (garment?: MannequinGarment) =>
    /sat[eé]n|seda/i.test(garment?.product.material ?? '') ? 0.45 : 0.74;
  const topLength = pattern
    ? landmarks.waist - 0.012
    : jacket
      ? 0.551
      : skirt || jumpsuit
        ? landmarks.waist - 0.007
        : 0.604;
  const waistCut = jacket ? landmarks.waist - 0.008 : topLength + 0.015;
  const sleeveCm = top?.variant.measures.sleeve ?? 58;
  const sleeveEnd =
    !jacket && shirt?.product.id === 'blusa-borgona'
      ? 0.738
      : 0.524 + clamp((d.sleeve - sleeveCm) / baseHeight, -0.044, 0.135);
  const legEnd = bottom
    ? 0.039 +
      clamp((d.crotchY - (bottom.variant.measures.inseam ?? d.crotchY) - 6) / d.height, -0.018, 0.13)
    : 0.042 + clamp((d.waistY - d.outsideLeg) / d.height, -0.018, 0.095);
  const upper: Field = (x, y, z, arm) => {
    if (bodice) return dressBodice(bodice, baseline.shoulder, topLength, x, y, z, arm);
    const front = clamp((z + 1) / 10, 0, 1);
    const center = clamp(1 - Math.abs(x) / (d.soft ? 14 : 16), 0, 1);
    const neck = (sleeves ? 0.864 : 0.851) - front * center ** 1.55 * (sleeves ? 0.021 : 0.068);
    const trunk = Math.min(neck - y, y - topLength, (0.46 - arm) * 0.27);
    if (!sleeves) return trunk;
    return Math.max(trunk, Math.min((arm - 0.24) * 0.24, y - sleeveEnd, 0.842 - y));
  };
  const lower: MeshField = (_x, y, _z, arm, vertex) => {
    if (!measuredSkirt) return Math.min(waistCut - y, y - legEnd, (0.49 - arm) * 0.25);
    const across = Math.min(waistCut + 0.071 - y, (0.45 - arm) * 0.25);
    if (across < 0) return across;

    const index = vertex * 3;
    const { hip, hemY, pattern, hipEase, drape } = measuredSkirt;
    let opening = 0;
    if (pattern.opening) {
      const x = model.positions[index]! - (hip.x ?? 0);
      const z = model.positions[index + 2]! - (hip.z ?? 0);
      const angle = Math.atan2(x / hip.rx, z / hip.rz);
      const front = Math.asin(clamp(x / (hip.rx + hipEase + drape.flare * 0.4), -1, 1));
      opening = Math.max(openingAt(measuredSkirt, angle), z >= 0 ? openingAt(measuredSkirt, front) : 0);
    }
    const edge = hemY + opening + 0.7;
    return Math.min(across, (model.positions[index + 1]! - edge) / d.height);
  };
  const skin: MeshField = (x, y, z, arm, vertex) => {
    const covered = Math.max(upper(x, y, z, arm), lower(x, y, z, arm, vertex));
    return pattern ? 0.004 - covered : Math.max(0.008 - covered, y - 0.795);
  };
  maskedSurface(group, body, model, baseHeight, matte(options.skin, 0.72), skin);
  addEyes(group, asset, model);
  const hair: Field = (x, y, z) => {
    const front = clamp((z + 6) / 15, 0, 1);
    const sweep = (d.soft ? 0.016 : 0.006) * front * Math.sin((x + 1.5) * 0.28);
    const line = mix(d.soft ? 0.879 : 0.886, d.soft ? 0.947 : 0.952, front) + sweep;
    return y - line;
  };
  const hairMaterial = matte('#352521', 0.5);
  maskedSurface(
    group,
    body,
    model,
    baseHeight,
    hairMaterial,
    hair,
    (x, y, z) => (d.soft ? 0.95 : 0.63) + (Math.sin(x * 1.8 + z * 0.53 - y * 25) * 0.5 + 0.5) * 0.36,
  );
  if (d.soft)
    orb(group, matte('#352521', 0.5), -1.1, d.height * 0.905, -d.height * 0.047, 4.5, 4.05, 4.1);

  const chestEase = costumeEase(top, 'chest', d.chest, 4);
  const waistEase = costumeEase(top, 'waist', d.waist, 5);
  const bodicePadding = pattern ? 0.97 : jacket ? 1.08 : 0.79;
  const topOffset: Field = (x, y, z, arm) => {
    const ease = mix(waistEase, chestEase, clamp((y - landmarks.waist) / 0.1, 0, 1));
    const cowl =
      pattern?.neck === 'cowl'
        ? Math.exp(-(((y - 0.743) / 0.035) ** 2)) *
          clamp((z - 4) / 7, 0, 1) *
          (0.28 + 0.24 * Math.sin(y * 305 + Math.abs(x) * 0.32))
        : 0;
    const sleeve =
      pattern?.sleeve === 'flutter'
        ? clamp((0.822 - y) / 0.088, 0, 1) * arm * 2.8
        : pattern?.sleeve === 'long'
          ? arm * 0.95
          : 0;
    return bodicePadding + ease * (1 - arm * 0.85) * 0.55 + cowl + sleeve;
  };
  const fabricRoughness = pattern && top ? Math.max(0.52, texture(top)) : texture(top);
  const topFabric = matte(color(top, '#ab8b80'), fabricRoughness);
  maskedSurface(group, fabric, model, baseHeight, topFabric, upper, topOffset);
  if (bodice?.strap) addDressStraps(group, fabric, model, d, baseline, bodice.strap, topFabric);
  if (jacket && !dress && !jumpsuit) {
    const insert: Field = (x, y, z, arm) =>
      Math.min(
        upper(x, y, z, arm),
        (z - 0.65) / 30,
        y - 0.685,
        (mix(0, 7.7, clamp((y - 0.685) / 0.16, 0, 1)) - Math.abs(x)) / 38,
      );
    maskedSurface(
      group,
      fabric,
      model,
      baseHeight,
      matte(shirt?.product.hex ?? '#eee2d3', 0.89),
      insert,
      (x, y, z, arm) => topOffset(x, y, z, arm) + 0.22,
    );
    for (const level of [0.632, 0.664]) {
      const ring = profile(
        model,
        asset.fabric,
        baseHeight,
        level,
        d.waistY + (level - landmarks.waist) * d.height,
      );
      if (Number.isFinite(ring.rz))
        orb(group, matte('#aa8564', 0.51, 0.2), 0, ring.y, ring.z! + ring.rz + 1.6, 0.48, 0.48, 0.25);
    }
  }

  if (measuredSkirt) {
    const join = pattern
      ? traceWaist(fabric, model.arms, measuredSkirt.waist, bodicePadding + waistEase * 0.55)
      : undefined;
    addSkirt(
      group,
      d,
      measuredSkirt,
      matte(color(dress ?? catalogSkirt, '#733949'), dress ? fabricRoughness : texture(catalogSkirt)),
      join,
    );
  } else {
    addTrousers(
      group,
      model,
      asset.fabric,
      d,
      baseHeight,
      waistCut,
      legEnd,
      matte(color(bottom, '#8f7970'), texture(bottom)),
      bottom,
    );
  }
  maskedSurface(
    group,
    body,
    model,
    baseHeight,
    matte('#5e453c', 0.54),
    (_x, y, z, arm) => Math.min(0.037 + clamp(z / 400, -0.01, 0.014) - y, 0.5 - arm),
    0.42,
  );
  for (const item of options.garments)
    if (isAccessory(item.product.cut))
      accessory(group, model, asset.skin, baseHeight, item, options.skin);
  body.dispose();
  fabric.dispose();
  return group;
}
