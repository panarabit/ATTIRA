import { validMeasures } from '../../domain/rules';
import type { Measures, Zone } from '../../domain/types';

export type PhotoView = 'front' | 'side';
export type PhotoStage = 'read' | 'load' | 'detect' | 'trace';
const torsoZones = ['chest', 'waist', 'hip'] as const;
type TorsoZone = (typeof torsoZones)[number];
type Widths = Partial<Record<TorsoZone, number>>;

// All the figure coordinates are fractions of the visible head-to-floor height.
export type FigureBand = { at: number; width: number };
export type PhotoFigure = {
  head: FigureBand;
  shoulder: FigureBand;
  chest: FigureBand;
  waist: FigureBand;
  hip: FigureBand;
  knee: FigureBand;
  ankle: number;
  upperArm: number;
  lowerArm: number;
};
export type FrontPhoto = {
  view: 'front';
  figure: PhotoFigure;
  widths: Widths;
  shoulderSpan: number;
  armLength?: number;
};
export type SidePhoto = { view: 'side'; depths: Widths };
export type PhotoObservation = FrontPhoto | SidePhoto;
export type PhotoRequest = { view: PhotoView; file: File; frontShoulder?: number };
export type PhotoResponse =
  | { kind: 'stage'; stage: PhotoStage }
  | { kind: 'success'; observation: PhotoObservation }
  | { kind: 'error'; message?: string };

export class PhotoInputError extends Error {}

type Point = { x: number; y: number };
type Landmark = Point & { visibility: number; presence?: number };
type Mask = { pixels: Float32Array; width: number; height: number };
type PoseSide = { shoulder: Point; hip: Point; knee: Point; ankle: Point; foot: Point };
type Arm = { shoulder: Point; elbow: Point; wrist: Point };

const foreground = 0.55;
const inside = (n: number) => n > 0.012 && n < 0.988;
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const mix = (a: Point, b: Point, fraction: number): Point => ({
  x: a.x + (b.x - a.x) * fraction,
  y: a.y + (b.y - a.y) * fraction,
});
function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
function seen(landmarks: Landmark[], index: number, confidence: number) {
  const point = landmarks[index];
  if (
    point &&
    point.visibility >= confidence &&
    (point.presence ?? 1) >= confidence &&
    inside(point.x) &&
    inside(point.y)
  )
    return point;
}
function standingSide(landmarks: Landmark[], offset: number): PoseSide | undefined {
  const shoulder = seen(landmarks, 11 + offset, 0.54);
  const hip = seen(landmarks, 23 + offset, 0.52);
  const knee = seen(landmarks, 25 + offset, 0.46);
  const ankle = seen(landmarks, 27 + offset, 0.43);
  const foot = seen(landmarks, 31 + offset, 0.35) ?? seen(landmarks, 29 + offset, 0.35);
  if (shoulder && hip && knee && ankle && foot) return { shoulder, hip, knee, ankle, foot };
}
function visibleArm(landmarks: Landmark[], offset: number): Arm | undefined {
  const shoulder = seen(landmarks, 11 + offset, 0.54);
  const elbow = seen(landmarks, 13 + offset, 0.48);
  const wrist = seen(landmarks, 15 + offset, 0.48);
  if (shoulder && elbow && wrist) return { shoulder, elbow, wrist };
}
function verticalBounds({ pixels, width, height }: Mask) {
  const minimumPixels = Math.max(3, Math.round(width * 0.009));
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    let coverage = 0;
    for (let x = 0; x < width && coverage < minimumPixels; x++) {
      if (pixels[y * width + x]! >= foreground) coverage++;
    }
    if (coverage >= minimumPixels) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  return top < 0 ? undefined : { top: top / height, bottom: (bottom + 1) / height };
}
function foregroundRun({ pixels, width, height }: Mask, point: Point) {
  const row = Math.floor(point.y * height);
  const center = Math.floor(point.x * width);
  if (row < 0 || row >= height || center < 0 || center >= width) return;
  const start = row * width;
  if (pixels[start + center]! < foreground) return;
  let left = center;
  let right = center;
  while (left > 0 && pixels[start + left - 1]! >= foreground) left--;
  while (right < width - 1 && pixels[start + right + 1]! >= foreground) right++;
  if (left === 0 || right === width - 1) return;
  return { left: left / width, right: (right + 1) / width };
}
function armAt(arm: Arm, y: number) {
  for (const [a, b] of [
    [arm.shoulder, arm.elbow],
    [arm.elbow, arm.wrist],
  ] as const) {
    if (Math.abs(a.y - b.y) < 0.01) continue;
    const t = (y - a.y) / (b.y - a.y);
    if (t >= 0 && t <= 1) return mix(a, b, t).x;
  }
}
function observedWidth(
  mask: Mask,
  point: Point,
  span: number,
  minimum: number,
  maximum: number,
  arms: Arm[] = [],
  profile = false,
) {
  const units = mask.width / (span * mask.height);
  const samples = [-2, -1, 0, 1, 2].flatMap((offset) => {
    const y = point.y + offset * span * 0.009;
    const run = foregroundRun(mask, { x: point.x, y });
    if (!run) return [];
    const width = (run.right - run.left) * units;
    if (width < minimum || width > maximum) return [];
    const armObscuresEdge = arms.some((arm) => {
      const x = armAt(arm, y);
      if (x === undefined || x < run.left || x > run.right) return false;
      // In profile an arm projected well within the torso can leave both edges visible.
      const clearance = Math.min(x - run.left, run.right - x) * units;
      return !profile || clearance < 0.032;
    });
    return armObscuresEdge ? [] : [width];
  });
  if (samples.length >= 3 && Math.max(...samples) - Math.min(...samples) < 0.065) return median(samples);
}

export function analyzePhoto(
  landmarks: Landmark[],
  mask: Mask,
  view: PhotoView,
  frontShoulder?: number,
): PhotoObservation {
  const incomplete =
    'No se distingue el cuerpo completo. Deja espacio sobre la cabeza y debajo de los pies, y usa buena luz.';
  const left = standingSide(landmarks, 0);
  const right = standingSide(landmarks, 1);
  const main = left ?? right;
  const nose = seen(landmarks, 0, 0.46);
  const bounds = verticalBounds(mask);
  if (!main || !nose || !bounds || (view === 'front' && (!left || !right)))
    throw new PhotoInputError(incomplete);
  const span = bounds.bottom - bounds.top;
  const at = (y: number) => (y - bounds.top) / span;
  if (
    span < 0.42 ||
    !inside(bounds.top) ||
    !inside(bounds.bottom) ||
    at(nose.y) < 0.025 ||
    at(nose.y) > 0.18 ||
    at(main.foot.y) < 0.86 ||
    at(main.foot.y) > 1.02 ||
    (left && right && [left.foot, right.foot].some((foot) => at(foot.y) < 0.85 || at(foot.y) > 1.02))
  )
    throw new PhotoInputError(incomplete);

  const shoulder = left && right ? middle(left.shoulder, right.shoulder) : main.shoulder;
  const hip = left && right ? middle(left.hip, right.hip) : main.hip;
  const knee = left && right ? middle(left.knee, right.knee) : main.knee;
  const ankle = left && right ? middle(left.ankle, right.ankle) : main.ankle;
  const units = mask.width / (span * mask.height);
  const shoulderLeft = seen(landmarks, 11, 0.3);
  const shoulderRight = seen(landmarks, 12, 0.3);
  const shoulderSpan =
    shoulderLeft && shoulderRight ? Math.abs(shoulderLeft.x - shoulderRight.x) * units : 0;
  if (
    at(shoulder.y) < 0.125 ||
    at(shoulder.y) > 0.29 ||
    at(hip.y) < 0.39 ||
    at(hip.y) > 0.63 ||
    at(knee.y) < at(hip.y) + 0.11 ||
    at(ankle.y) < Math.max(at(knee.y) + 0.12, 0.87) ||
    Math.abs(shoulder.x - hip.x) * units > 0.13
  )
    throw new PhotoInputError('Ponte de pie y mantén la cámara recta para medir tus proporciones.');

  if (
    view === 'front' &&
    (shoulderSpan < 0.11 ||
      Math.abs(left!.shoulder.y - right!.shoulder.y) / span > 0.095 ||
      Math.abs(nose.x - shoulder.x) * units > shoulderSpan * 0.42)
  )
    throw new PhotoInputError('Mira de frente a la cámara para la foto frontal.');
  if (view === 'side' && shoulderSpan > (frontShoulder ?? 0.2) * 0.56)
    throw new PhotoInputError('Gira el cuerpo de lado para la foto lateral y deja el torso despejado.');

  const arms = [visibleArm(landmarks, 0), visibleArm(landmarks, 1)].filter((arm): arm is Arm => !!arm);
  const torso = {
    chest: mix(shoulder, hip, 0.32),
    waist: mix(shoulder, hip, 0.73),
    hip: mix(shoulder, hip, 1.035),
  };
  const widths: Widths = {};
  for (const zone of torsoZones) {
    const width = observedWidth(
      mask,
      torso[zone],
      span,
      0.065,
      view === 'front' ? 0.42 : 0.33,
      arms,
      view === 'side',
    );
    if (width !== undefined) widths[zone] = width;
  }
  if (view === 'side') {
    if (!Object.keys(widths).length)
      throw new PhotoInputError(
        'No se distingue el contorno lateral. Adelanta un poco los brazos y usa ropa ceñida.',
      );
    return { view, depths: widths };
  }

  const widthBetweenHips = Math.abs(left!.hip.x - right!.hip.x) * units;
  const headWidth = observedWidth(mask, nose, span, 0.07, 0.16);
  const kneeWidth = median(
    [left!.knee, right!.knee].flatMap((point) => {
      const width = observedWidth(mask, point, span, 0.035, 0.16);
      return width === undefined ? [] : [width];
    }),
  );
  const length = (a: Point, b: Point) => Math.hypot((b.x - a.x) * units, (b.y - a.y) / span);
  const upperArm = median(arms.map(({ shoulder, elbow }) => length(shoulder, elbow)));
  const lowerArm = median(arms.map(({ elbow, wrist }) => length(elbow, wrist)));
  return {
    view,
    widths,
    shoulderSpan,
    armLength: upperArm !== undefined && lowerArm !== undefined ? upperArm + lowerArm : undefined,
    figure: {
      head: { at: at(nose.y) * 1.6, width: headWidth ?? shoulderSpan * 0.39 },
      shoulder: { at: at(shoulder.y), width: shoulderSpan },
      chest: { at: at(torso.chest.y), width: widths.chest ?? shoulderSpan * 0.84 },
      waist: { at: at(torso.waist.y), width: widths.waist ?? widthBetweenHips * 1.07 },
      hip: { at: at(torso.hip.y), width: widths.hip ?? widthBetweenHips * 1.4 },
      knee: { at: at(knee.y), width: kneeWidth ?? widthBetweenHips * 0.45 },
      ankle: at(ankle.y),
      upperArm: upperArm ?? (at(hip.y) - at(shoulder.y)) * 0.54,
      lowerArm: lowerArm ?? (at(hip.y) - at(shoulder.y)) * 0.45,
    },
  };
}

export function estimatePhotoMeasures(front: FrontPhoto, side?: SidePhoto, height?: number): Measures {
  if (height === undefined || !validMeasures({ height })) return {};
  const measures: Measures = { height };
  function add(zone: Zone, value: number) {
    const rounded = Math.round(value);
    if (validMeasures({ [zone]: rounded })) measures[zone] = rounded;
  }
  add('shoulder', front.shoulderSpan * height);
  if (front.armLength !== undefined) add('arm', front.armLength * height);
  for (const zone of torsoZones) {
    const width = front.widths[zone];
    const depth = side?.depths[zone];
    if (width === undefined || depth === undefined) continue;
    const a = (height * width) / 2;
    const b = (height * depth) / 2;
    const circumference = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
    add(zone, circumference);
  }
  return measures;
}
