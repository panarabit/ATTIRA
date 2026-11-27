import type { Product } from '../../domain/types';
import { clamp, mix } from './mannequinMeasurements';

export type SkirtPattern = {
  length: number;
  flare: number;
  taper?: number;
  folds: number;
  pleats: number;
  opening?: { angle: number; width: number; rise: number };
  tiers?: number[];
};

export type DressPattern = {
  neck: 'cowl' | 'square' | 'sweetheart' | 'one-shoulder' | 'v';
  strap?: number;
  sleeve?: 'flutter' | 'long';
  skirt: SkirtPattern;
};

export const sampleSkirtPattern: SkirtPattern = { length: 62, flare: 10.8, folds: 2.9, pleats: 10 };

// Cuts and proportions are based on the catalog photos.
const catalogPatterns: Record<string, DressPattern> = {
  'vestido-amatista': {
    neck: 'cowl',
    strap: 0.21,
    skirt: { length: 98, flare: 10, taper: 2.5, folds: 2.3, pleats: 9 },
  },
  'vestido-esmeralda': {
    neck: 'cowl',
    strap: 0.06,
    skirt: { length: 98, flare: 6, taper: 3.2, folds: 1.45, pleats: 7 },
  },
  'vestido-nocturno': {
    neck: 'sweetheart',
    strap: 0.105,
    skirt: { length: 99, flare: 19, folds: 2.6, pleats: 16 },
  },
  'midi-perla': {
    neck: 'cowl',
    strap: 0.058,
    skirt: { length: 69, flare: 5.5, taper: 2.8, folds: 1.25, pleats: 7 },
  },
  'midi-rosa': {
    neck: 'square',
    strap: 0.12,
    skirt: { length: 58, flare: 15, folds: 2.65, pleats: 12 },
  },
  'vestido-iris': {
    neck: 'one-shoulder',
    skirt: {
      length: 98,
      flare: 6.5,
      taper: 2.9,
      folds: 1.55,
      pleats: 8,
      opening: { angle: -0.42, width: 0.28, rise: 51 },
    },
  },
  'vestido-alba': {
    neck: 'v',
    sleeve: 'flutter',
    skirt: { length: 68, flare: 14, folds: 2.75, pleats: 12, tiers: [0.54, 0.76] },
  },
  'midi-azul': {
    neck: 'square',
    strap: 0.155,
    skirt: { length: 65, flare: 16, folds: 2.15, pleats: 10 },
  },
  'vestido-ciruela': {
    neck: 'cowl',
    strap: 0.052,
    skirt: {
      length: 98,
      flare: 7,
      taper: 2.9,
      folds: 2.1,
      pleats: 9,
      opening: { angle: 0.38, width: 0.25, rise: 49 },
    },
  },
  'vestido-olivo': {
    neck: 'v',
    sleeve: 'long',
    skirt: {
      length: 74,
      flare: 9.5,
      taper: 1.3,
      folds: 1.95,
      pleats: 9,
      opening: { angle: 0.19, width: 1.05, rise: 26 },
    },
  },
};

export function dressPattern(product: Product): DressPattern {
  if (Object.hasOwn(catalogPatterns, product.id)) return catalogPatterns[product.id]!;
  const midi = /\bmidi\b/i.test(product.name);
  return {
    neck: 'v',
    skirt: { length: midi ? 64 : 95, flare: midi ? 12 : 15, folds: 2.3, pleats: 9 },
  };
}

export function dressBodice(
  pattern: DressPattern,
  shoulder: number,
  bottom: number,
  x: number,
  y: number,
  z: number,
  arm: number,
) {
  const across = x / shoulder;
  const side = Math.abs(across);
  const front = clamp((z + 5) / 12, 0, 1);
  let neckline: number;
  switch (pattern.neck) {
    case 'cowl':
      neckline = mix(0.768, 0.747 + Math.min(1, side / 0.9) ** 1.55 * 0.045, front);
      break;
    case 'square':
      neckline = mix(0.774, 0.782, front);
      break;
    case 'sweetheart':
      neckline = mix(0.767, 0.756 + Math.max(0, 1 - ((side - 0.43) / 0.52) ** 2) * 0.034, front);
      break;
    case 'one-shoulder':
      neckline = mix(0.767, 0.847, clamp((across + 0.61) / 1.35, 0, 1));
      break;
    case 'v':
      neckline = mix(
        0.841,
        0.742 + Math.min(1, side / (pattern.sleeve === 'long' ? 0.64 : 0.76)) * 0.103,
        front,
      );
      break;
  }
  const torso = Math.min(neckline - y, y - bottom, (0.315 - arm) * 0.28);
  if (pattern.sleeve) {
    const cuff = pattern.sleeve === 'long' ? 0.529 : 0.724 + 0.012 * front;
    return Math.max(torso, Math.min((arm - 0.18) * 0.23, y - cuff, 0.826 - y));
  }
  return torso;
}
