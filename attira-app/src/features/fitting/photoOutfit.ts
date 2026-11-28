import { isAccessory, photoLayers } from '../../domain/garments';
import type { Product } from '../../domain/types';
import type { AccessorySides } from './mannequinMesh';
import type { FrontPhoto, PhotoMarks, Point } from './photoAnalysis';
import { generateClothes } from './photoEngine';

type Portrait = NonNullable<FrontPhoto['portrait']>;
export type PhotoRenderProgress = { value: number; message: string };
export type PhotoOutfit = { image: Blob; enhanced: boolean; hidden: string[]; illustrated: boolean };
type Frame = ReturnType<typeof photoFrame>;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const paint = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function photoFrame(marks: PhotoMarks, width: number, height: number) {
  return {
    point: ({ x, y }: Point) => ({ x: x * width, y: y * height }),
    span: marks.shoulderWidth * width,
  };
}

async function loadAccessory(product: Product, signal: AbortSignal) {
  const path = product.image?.startsWith('/images/catalog/')
    ? product.image
    : /^\/images\/model-\d\d\.jpg$/.test(product.image ?? '')
      ? '/images/fitting/' + encodeURIComponent(product.id) + '-accessory.webp'
      : undefined;
  if (!path) return;
  try {
    const response = await fetch(path, { signal });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return;
    return await createImageBitmap(await response.blob());
  } catch {
    signal.throwIfAborted();
  }
}

function filterPointsBySide(
  points: Point[],
  side?: 'both' | 'left' | 'right',
  defaultPick?: 'first' | 'last',
) {
  if (points.length <= 1) return points;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (side === 'left') return sorted.slice(-1);
  if (side === 'right') return sorted.slice(0, 1);
  if (side === 'both') return sorted;
  if (defaultPick === 'first') return points.slice(0, 1);
  if (defaultPick === 'last') return points.slice(-1);
  return points;
}

function drawAccessory(
  ctx: CanvasRenderingContext2D,
  product: Product,
  bitmap: ImageBitmap | undefined,
  marks: PhotoMarks,
  frame: Frame,
  sides?: AccessorySides,
) {
  const cut = product.cut;
  if (!isAccessory(cut)) return false;
  const side = sides?.[cut];
  const placement = {
    bag: {
      points: filterPointsBySide(marks.wrists, side, 'first'),
      width: 0.58,
      offset: -0.12,
      aspect: 0.55,
    },
    jewelry: {
      points: filterPointsBySide(marks.ears, side),
      width: 0.083,
      offset: -0.1,
      aspect: 1.55,
    },
    necklace: { points: [marks.neck], width: 0.44, offset: 0.08, aspect: 0.52 },
    bracelet: {
      points: filterPointsBySide(marks.wrists, side, 'last'),
      width: 0.19,
      offset: -0.74,
      aspect: 0.47,
    },
    tie: { points: [marks.neck], width: 0.34, offset: -0.41, aspect: 0.46 },
    cufflinks: {
      points: filterPointsBySide(marks.wrists, side),
      width: 0.076,
      offset: -0.72,
      aspect: 0.65,
    },
  }[cut];
  const width = Math.max(4, frame.span * placement.width);
  const height = width * clamp(bitmap ? bitmap.height / bitmap.width : placement.aspect, 0.32, 3.3);
  for (const point of placement.points) {
    const { x, y } = frame.point(point);
    const top = y + height * placement.offset;
    if (bitmap) ctx.drawImage(bitmap, x - width / 2, top, width, height);
    else {
      ctx.fillStyle = product.hex;
      ctx.strokeStyle = product.hex;
      ctx.lineWidth = Math.max(1, width * 0.1);
      ctx.beginPath();
      if (cut === 'necklace') {
        ctx.moveTo(x - width / 2, top);
        ctx.quadraticCurveTo(x, top + height * 1.58, x + width / 2, top);
        ctx.stroke();
      } else if (cut === 'bracelet') {
        ctx.ellipse(x, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (cut === 'bag') {
        ctx.roundRect(x - width / 2, top, width, height, width * 0.08);
        ctx.fill();
      } else {
        ctx.ellipse(x, top + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  return !!placement.points.length;
}

export async function renderPhotoOutfit(
  portrait: Portrait,
  products: Product[],
  signal: AbortSignal,
  report: (progress: PhotoRenderProgress) => void,
  sides?: AccessorySides,
  allowUpload = false,
): Promise<PhotoOutfit> {
  if (!products.length) throw new Error('Elige al menos una pieza.');
  const clothes = products.filter(({ cut }) => !isAccessory(cut));
  const accessories = photoLayers(products).filter(({ area }) => area === 'accessory');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo abrir el generador de imágenes.');
  const hidden: string[] = [];
  let illustrated = false;
  report({ value: 3, message: 'Preparando la foto…' });
  const original = await createImageBitmap(portrait.image);
  try {
    signal.throwIfAborted();
    canvas.width = original.width;
    canvas.height = original.height;
    const frame = photoFrame(portrait.marks, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    report({ value: 12, message: 'Foto preparada' });
    await paint();
    if (clothes.length) {
      const result = await generateClothes(portrait, clothes, signal, report, allowUpload);
      signal.throwIfAborted();
      const image = await createImageBitmap(result);
      try {
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      } finally {
        image.close();
      }
      report({ value: 82, message: 'Prendas generadas con IA' });
    } else {
      ctx.drawImage(original, 0, 0);
    }
    const start = clothes.length ? 82 : 15;
    for (const [index, { product }] of accessories.entries()) {
      signal.throwIfAborted();
      const bitmap = await loadAccessory(product, signal);
      try {
        signal.throwIfAborted();
        const placed = drawAccessory(ctx, product, bitmap, portrait.marks, frame, sides);
        if (placed) illustrated ||= !bitmap;
        else hidden.push(product.name);
      } finally {
        bitmap?.close();
      }
      report({
        value: Math.round(start + ((94 - start) * (index + 1)) / accessories.length),
        message: `Accesorios colocados ${index + 1} de ${accessories.length}`,
      });
      await paint();
    }
    signal.throwIfAborted();
    report({ value: 96, message: 'Finalizando la imagen…' });
    await paint();
    const image = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('No se pudo crear la imagen.'))),
        'image/png',
      ),
    );
    signal.throwIfAborted();
    return { image, enhanced: !!clothes.length, hidden, illustrated };
  } finally {
    original.close();
    canvas.width = canvas.height = 0;
  }
}
