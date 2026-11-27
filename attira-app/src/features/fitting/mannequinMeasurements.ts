import { zoneLimits } from '../../domain/rules';
import type { Measures, Zone } from '../../domain/types';

export type MannequinShape = 'soft' | 'straight';
export type Ring = { y: number; rx: number; rz: number; x?: number; z?: number };

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const defaults: Record<MannequinShape, Measures> = {
  soft: { height: 166, chest: 89, waist: 71, hip: 97, shoulder: 38, neck: 33, thigh: 54, bicep: 26 },
  straight: {
    height: 178,
    chest: 101,
    waist: 83,
    hip: 98,
    shoulder: 45,
    neck: 38,
    thigh: 56,
    bicep: 31,
  },
};

export function radii(circumference: number, widthToDepth: number) {
  const a = widthToDepth;
  const h = ((a - 1) / (a + 1)) ** 2;
  const rz = circumference / (Math.PI * (a + 1) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h))));
  return { rx: a * rz, rz };
}

export function mannequinDimensions(measures: Measures = {}, shape: MannequinShape) {
  const soft = shape === 'soft';
  const preset = defaults[shape];
  const read = (zone: Zone, fallback: number) => {
    const value = measures[zone];
    const [low, high] = zoneLimits[zone];
    return value !== undefined && Number.isFinite(value) && value >= low && value <= high
      ? value
      : fallback;
  };
  const height = read('height', preset.height!);
  const scaledDefault = (zone: Zone) => preset[zone]! * (height / preset.height!) ** 0.45;
  const chest = read('chest', scaledDefault('chest'));
  const waist = read('waist', scaledDefault('waist'));
  const hip = read('hip', scaledDefault('hip'));
  const shoulder = read('shoulder', scaledDefault('shoulder')) / 2;
  const shoulderY = height * 0.823;
  const chestY = shoulderY - height * 0.073;
  const waistY = clamp(shoulderY - read('torso', height * 0.244), height * 0.46, height * 0.68);
  const hipY = waistY - height * 0.086;
  const outsideLeg = read('leg', waistY);
  const crotchY = clamp(
    read('inseam', outsideLeg - height * 0.15),
    height * 0.25,
    hipY - height * 0.043,
  );
  const kneeY = crotchY * 0.52 + clamp((outsideLeg - waistY) * 0.17, -crotchY * 0.13, crotchY * 0.13);
  const armLength = clamp(read('arm', read('sleeve', height * 0.326)), height * 0.21, height * 0.47);
  const hipRadii = radii(hip, soft ? 1.52 : 1.44);
  const chestRadii = radii(chest, soft ? 1.37 : 1.6);
  const waistRadii = radii(waist, soft ? 1.36 : 1.43);
  const neckCircumference = read('neck', scaledDefault('neck'));
  const neck = radii(neckCircumference, 1.13);
  const thighCircumference = read('thigh', scaledDefault('thigh'));
  const thigh = radii(thighCircumference, 0.96);
  const bicepCircumference = read('bicep', scaledDefault('bicep'));
  const bicep = radii(bicepCircumference, 0.91);
  return {
    soft,
    height,
    chest,
    waist,
    hip,
    shoulder,
    shoulderY,
    chestY,
    waistY,
    hipY,
    crotchY,
    kneeY,
    armLength,
    sleeve: read('sleeve', armLength),
    outsideLeg,
    hipRadii,
    chestRadii,
    waistRadii,
    neck,
    neckCircumference,
    thigh,
    thighCircumference,
    bicep,
    bicepCircumference,
  };
}
export type MannequinDimensions = ReturnType<typeof mannequinDimensions>;

export function mannequinDefaults(
  body: Measures | undefined,
  shape: MannequinShape,
): Record<Zone, number> {
  const d = mannequinDimensions(body, shape);
  return {
    height: d.height,
    chest: d.chest,
    waist: d.waist,
    hip: d.hip,
    shoulder: d.shoulder * 2,
    torso: d.shoulderY - d.waistY,
    arm: d.armLength,
    sleeve: d.sleeve,
    neck: d.neckCircumference,
    inseam: d.crotchY,
    leg: d.outsideLeg,
    thigh: d.thighCircumference,
    bicep: d.bicepCircumference,
  };
}

export function skirtDrape(
  body: MannequinDimensions,
  fabric: { waist: number; hip: number; length: number; stretch: number; folds: number; flare: number },
) {
  // Greater circumferential strain pulls fabric upwards and flattens folds.
  const strain =
    Math.max(0, body.waist - fabric.waist - fabric.stretch) +
    Math.max(0, body.hip - fabric.hip - fabric.stretch) * 0.55;
  const lift = Math.min(fabric.length * 0.32, strain * 0.39);
  const ease = clamp((fabric.hip - body.hip) / (2 * Math.PI), -0.5, 5);
  return {
    hemY: Math.max(body.height * 0.014, body.waistY - fabric.length + lift),
    flare: Math.max(2, fabric.flare + ease - lift * 0.17),
    folds: fabric.folds * (1 - Math.min(0.72, strain * 0.019)),
  };
}
