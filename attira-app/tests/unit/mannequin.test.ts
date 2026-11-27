import { describe, expect, it } from 'vitest';
import { mannequinDimensions, skirtDrape } from '../../src/features/fitting/mannequinMeasurements';

describe('maniquí del probador', () => {
  it('utiliza las medidas por zona sin guardar los valores de muestra', () => {
    const base = mannequinDimensions({}, 'soft');
    const edited = mannequinDimensions({ waist: 104, shoulder: 50, thigh: 70 }, 'soft');
    expect(edited.waistRadii.rx).toBeGreaterThan(base.waistRadii.rx);
    expect(edited.waistRadii.rz).toBeGreaterThan(base.waistRadii.rz);
    expect(edited.shoulder).toBe(25);
    expect(edited.thigh.rx).toBeGreaterThan(base.thigh.rx);
    expect(edited.chest).toBe(base.chest);
    expect(mannequinDimensions({ waist: Number.NaN }, 'soft').waist).toBe(base.waist);
    expect(mannequinDimensions({}, 'straight').shoulder).toBeGreaterThan(base.shoulder);
  });

  it('sube el ruedo al tensar la cintura y atenúa el cambio con más elasticidad', () => {
    const fabric = { waist: 74, hip: 99, length: 62, stretch: 0, folds: 3, flare: 11 };
    const base = skirtDrape(mannequinDimensions({ waist: 72 }, 'soft'), fabric);
    const widened = mannequinDimensions({ waist: 104 }, 'soft');
    const tight = skirtDrape(widened, fabric);
    const stretch = skirtDrape(widened, { ...fabric, stretch: 12 });
    expect(tight.hemY).toBeGreaterThan(base.hemY);
    expect(tight.folds).toBeLessThan(base.folds);
    expect(stretch.hemY).toBeLessThan(tight.hemY);
  });
});
