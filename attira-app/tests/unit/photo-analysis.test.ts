import { describe, expect, it } from 'vitest';
import { estimatePhotoMeasures } from '../../src/features/fitting/photoAnalysis';
import type { FrontPhoto, SidePhoto } from '../../src/features/fitting/photoAnalysis';

const front: FrontPhoto = {
  view: 'front',
  shoulderSpan: 0.225,
  armLength: 0.31,
  widths: { chest: 0.2, waist: 0.17, hip: 0.22 },
  figure: {
    head: { at: 0.13, width: 0.09 },
    shoulder: { at: 0.18, width: 0.225 },
    chest: { at: 0.28, width: 0.2 },
    waist: { at: 0.42, width: 0.17 },
    hip: { at: 0.49, width: 0.22 },
    knee: { at: 0.75, width: 0.08 },
    ankle: 0.96,
    upperArm: 0.17,
    lowerArm: 0.14,
  },
};

describe('estimación local de medidas', () => {
  it('mantiene los centímetros pendientes sin una estatura de referencia válida', () => {
    expect(estimatePhotoMeasures(front)).toEqual({});
    expect(estimatePhotoMeasures(front, undefined, 80)).toEqual({});
    expect(estimatePhotoMeasures(front, undefined, Infinity)).toEqual({});
  });

  it('escala las medidas frontales y estima únicamente los contornos respaldados por dos vistas', () => {
    const side: SidePhoto = { view: 'side', depths: { chest: 0.14, hip: 0.16 } };
    expect(estimatePhotoMeasures(front, undefined, 180)).toEqual({ height: 180, shoulder: 41, arm: 56 });
    expect(estimatePhotoMeasures(front, side, 180)).toEqual({
      height: 180,
      shoulder: 41,
      arm: 56,
      chest: 97,
      hip: 108,
    });
  });
});
