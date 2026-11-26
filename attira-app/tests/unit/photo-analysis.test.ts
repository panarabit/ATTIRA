import { describe, expect, it } from 'vitest';
import { estimatePhotoMeasures } from '../../src/features/fitting/photoAnalysis';
import type { FrontPhoto, SidePhoto } from '../../src/features/fitting/photoAnalysis';

const front: FrontPhoto = {
  view: 'front',
  shoulderSpan: 0.225,
  armLength: 0.31,
  widths: { chest: 0.2, waist: 0.17, hip: 0.22 },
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
