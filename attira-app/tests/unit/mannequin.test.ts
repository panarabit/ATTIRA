import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Box3, BufferGeometry, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { demoProducts } from '../../src/data/demo';
import { zoneLimits } from '../../src/domain/rules';
import { decodeMannequinBuffer } from '../../src/features/fitting/mannequinAsset';
import { mannequinDimensions, skirtDrape } from '../../src/features/fitting/mannequinMeasurements';
import { buildMannequin, countGroupTriangles } from '../../src/features/fitting/mannequinMesh';

const binPath = resolve(process.cwd(), 'src/features/fitting/mannequin-cc0.bin');
const raw = readFileSync(binPath);
const asset = decodeMannequinBuffer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));

function pick(id: string, size = 'M') {
  const product = demoProducts.find((item) => item.id === id)!;
  const variant = product.variants.find((item) => item.size === size) ?? product.variants[0]!;
  return { product, variant };
}

describe('maniquí del probador y ropa 3D', () => {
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

  it('incrementa de forma medible la densidad de malla del cuerpo y las prendas e incluye LOD', () => {
    const highAssetTris =
      (asset.lods.high.skin.length +
        asset.lods.high.fabric.length +
        asset.lods.high.eyes[0].length +
        asset.lods.high.eyes[1].length) /
      3;
    const mediumAssetTris =
      (asset.lods.medium.skin.length +
        asset.lods.medium.fabric.length +
        asset.lods.medium.eyes[0].length +
        asset.lods.medium.eyes[1].length) /
      3;

    // La malla original tenía 129,344 triángulos; LOD alto supera ampliamente esa densidad y LOD medio la conserva
    expect(highAssetTris).toBeGreaterThan(300_000);
    expect(mediumAssetTris).toBe(129_344);
    expect(asset.lods.high.fabric.length / 3).toBe(84_800);

    const outfit = {
      shape: 'soft' as const,
      garments: [pick('vestido-amatista'), pick('aretes-aro'), pick('collar-perla'), pick('clutch-luz')],
      sampleSkirt: false,
      skin: '#a46c4f',
      tint: '',
    };
    // Calentamiento inicial de JIT y buffers reutilizables antes de medir latencia interactiva real
    buildMannequin(asset, outfit, 'medium');
    const t0 = performance.now();
    const mediumGroup = buildMannequin(asset, outfit, 'medium');
    const mediumMs = performance.now() - t0;
    const highGroup = buildMannequin(asset, outfit, 'high');
    expect(countGroupTriangles(highGroup)).toBeGreaterThan(280_000);
    expect(countGroupTriangles(highGroup)).toBeGreaterThan(countGroupTriangles(mediumGroup) * 2);
    expect(mediumMs).toBeLessThan(120);
  });

  it('diferencia visualmente Entallado, Regular y Holgado en 3D y respeta el lado de los accesorios', () => {
    const widthFor = (preference: 'Entallado' | 'Regular' | 'Holgado') => {
      const group = buildMannequin(
        asset,
        {
          body: { measures: {}, preference, updated: '' },
          shape: 'soft',
          garments: [pick('falda-terracota', 'M')],
          sampleSkirt: false,
          skin: '#a46c4f',
          tint: '',
        },
        'medium',
      );
      const box = new Box3().setFromObject(group);
      return box.max.x - box.min.x;
    };
    const slim = widthFor('Entallado');
    const regular = widthFor('Regular');
    const loose = widthFor('Holgado');
    expect(slim).toBeLessThan(regular);
    expect(regular).toBeLessThan(loose);

    const bothEars = buildMannequin(
      asset,
      {
        shape: 'soft',
        garments: [pick('aretes-aro')],
        sampleSkirt: false,
        skin: '#a46c4f',
        tint: '',
        accessorySides: { jewelry: 'both' },
      },
      'medium',
    );
    const leftEar = buildMannequin(
      asset,
      {
        shape: 'soft',
        garments: [pick('aretes-aro')],
        sampleSkirt: false,
        skin: '#a46c4f',
        tint: '',
        accessorySides: { jewelry: 'left' },
      },
      'medium',
    );
    expect(countGroupTriangles(bothEars)).toBeGreaterThan(countGroupTriangles(leftEar));
  });

  it('actualiza la geometría al cambiar de vestido con la misma talla y ajusta extremos sin valores inválidos', () => {
    const dressA = buildMannequin(
      asset,
      {
        shape: 'soft',
        garments: [pick('vestido-amatista', 'S')],
        sampleSkirt: false,
        skin: '#a46c4f',
        tint: '',
      },
      'medium',
    );
    const dressB = buildMannequin(
      asset,
      {
        shape: 'soft',
        garments: [pick('midi-azul', 'S')],
        sampleSkirt: false,
        skin: '#a46c4f',
        tint: '',
      },
      'medium',
    );
    const boundsA = new Box3().setFromObject(dressA);
    const boundsB = new Box3().setFromObject(dressB);
    expect(countGroupTriangles(dressA)).not.toBe(countGroupTriangles(dressB));
    expect(boundsA.min.x).not.toBeCloseTo(boundsB.min.x, 1);

    const minMeasures = Object.fromEntries(
      Object.entries(zoneLimits).map(([zone, [low]]) => [zone, low]),
    );
    const maxMeasures = Object.fromEntries(
      Object.entries(zoneLimits).map(([zone, [, high]]) => [zone, high]),
    );

    for (const [shape, item] of [
      ['soft', pick('vestido-iris', 'S')],
      ['soft', pick('falda-perla', 'L')],
      ['straight', pick('esmoquin-medianoche', 'XL')],
    ] as const) {
      for (const measures of [minMeasures, maxMeasures]) {
        const group = buildMannequin(
          asset,
          {
            body: { measures, preference: 'Regular', updated: '' },
            shape,
            garments: [item],
            sampleSkirt: false,
            skin: '#a46c4f',
            tint: '',
          },
          'medium',
        );
        let meshCount = 0;
        group.traverse((obj) => {
          if (obj instanceof Mesh) {
            meshCount++;
            const pos = (obj.geometry as BufferGeometry).getAttribute('position');
            const norm = (obj.geometry as BufferGeometry).getAttribute('normal');
            expect(pos.count).toBeGreaterThan(0);
            for (let i = 0; i < Math.min(pos.count, 500); i++) {
              expect(Number.isFinite(pos.getX(i))).toBe(true);
              expect(Number.isFinite(pos.getY(i))).toBe(true);
              expect(Number.isFinite(pos.getZ(i))).toBe(true);
              expect(Number.isFinite(norm.getX(i))).toBe(true);
            }
          }
        });
        expect(meshCount).toBeGreaterThan(3);
      }
    }
  });
});
