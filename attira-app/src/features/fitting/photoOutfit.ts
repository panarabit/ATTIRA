import { isAccessory, photoLayers, type PhotoLayer } from '../../domain/garments';
import type { Product } from '../../domain/types';
import { dressPattern } from './dressPatterns';
import type { AccessorySides } from './mannequinMesh';
import type { FrontPhoto, PhotoMarks, Point } from './photoAnalysis';
import { generateLocalClothes } from './photoEngine';

type Portrait = NonNullable<FrontPhoto['portrait']>;
export type PhotoRenderProgress = { value: number; message: string };
export type PhotoOutfit = { image: Blob; enhanced: boolean; hidden: string[]; illustrated: boolean };
type Frame = ReturnType<typeof photoFrame>;
type LayerFrame = {
  y: number;
  end: number;
  startX: number;
  endX: number;
  width: number;
  hemWidth: number;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const paint = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function photoFrame(marks: PhotoMarks, width: number, height: number) {
  const point = ({ x, y }: Point) => ({ x: x * width, y: y * height });
  const [a, b] = marks.frame.sides;
  const shoulder = point(midpoint(a.shoulder, b.shoulder));
  const hip = point(midpoint(a.hip, b.hip));
  const knee = point(midpoint(a.knee, b.knee));
  const ankle = point(midpoint(a.ankle, b.ankle));
  const span = marks.shoulderWidth * width;
  return {
    point,
    shoulder,
    hip,
    knee,
    ankle,
    span,
    waist: point(marks.frame.waist),
    waistWidth: clamp(marks.frame.waistWidth * width, span * 0.65, span * 1.42),
    hipWidth: clamp(marks.frame.hipWidth * width, span * 0.8, span * 1.62),
    ankleSpread: Math.abs(a.ankle.x - b.ankle.x) * width,
    preserveAbove: marks.preserveAbove * height,
  };
}

function layerAsset({ product, area }: PhotoLayer): { path: string; tint?: string } | undefined {
  if (product.image?.startsWith('/images/catalog/')) return { path: product.image };
  if (!/^\/images\/model-\d\d\.jpg$/.test(product.image ?? '')) return;
  if (area === 'lower') {
    // The original tailoring photos show waist and pockets only. Use a full-length trouser
    // silhouette in the selected suit's or trousers' catalogue colour.
    return {
      path: '/images/catalog/pantalon-' + (product.category === 'Mujer' ? 'marfil' : 'arena') + '.webp',
      tint: product.hex,
    };
  }
  return { path: '/images/fitting/' + encodeURIComponent(product.id) + '-' + area + '.webp' };
}

async function loadLayer(layer: PhotoLayer, signal: AbortSignal) {
  const asset = layerAsset(layer);
  if (!asset) return;
  try {
    const response = await fetch(asset.path, { signal });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return;
    return { bitmap: await createImageBitmap(await response.blob()), tint: asset.tint };
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof Error)) throw error;
    return undefined;
  }
}

function tintFabric(pixels: ImageData, hex: string) {
  const color = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  const data = pixels.data;
  const light = (i: number) => data[i]! * 0.2126 + data[i + 1]! * 0.7152 + data[i + 2]! * 0.0722;
  let total = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 224) continue;
    total += light(i);
    count++;
  }
  if (!count) return;
  const average = total / count;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const tone = light(i) - average;
    for (const [channel, base] of color.entries()) data[i + channel] = base + tone * (0.34 + base / 340);
  }
}

function garmentFrame({ area, product }: PhotoLayer, frame: Frame): LayerFrame {
  const { shoulder, waist, hip, knee, ankle, span, waistWidth, hipWidth, preserveAbove } = frame;
  const torso = hip.y - shoulder.y;
  const shoulderTop = Math.max(preserveAbove, shoulder.y - torso * 0.11);
  if (area === 'lower') {
    const skirt = product.cut === 'skirt';
    return {
      y: waist.y - torso * 0.02,
      end: skirt ? mix(knee.y, ankle.y, 0.47) : ankle.y + torso * 0.025,
      startX: waist.x,
      endX: skirt ? mix(hip.x, ankle.x, 0.6) : ankle.x,
      width: hipWidth * (skirt ? 1.13 : 1.06),
      hemWidth: skirt ? hipWidth * 1.25 : Math.max(hipWidth * 0.9, frame.ankleSpread + span * 0.36),
    };
  }
  if (area === 'full') {
    const dress = product.cut === 'dress' ? dressPattern(product).skirt : undefined;
    const end =
      dress?.length && dress.length < 79 ? mix(knee.y, ankle.y, 0.52) : ankle.y + torso * 0.045;
    return {
      y: shoulderTop,
      end,
      startX: shoulder.x,
      endX: mix(hip.x, ankle.x, 0.76),
      width: Math.max(span * 1.08, waistWidth * 1.1),
      hemWidth: dress ? hipWidth + span * clamp(dress.flare / 25, 0.17, 0.86) : hipWidth,
    };
  }
  const outer = area === 'outer';
  return {
    y: shoulderTop,
    end: outer ? hip.y + torso * 0.15 : mix(waist.y, hip.y, 0.4),
    startX: shoulder.x,
    endX: waist.x,
    width: Math.max(span * (outer ? 1.31 : 1.17), waistWidth * 1.13),
    hemWidth: Math.max(waistWidth * 1.1, span * (outer ? 1.22 : 1.06)),
  };
}

function drawGarment(
  ctx: CanvasRenderingContext2D,
  { bitmap, tint }: NonNullable<Awaited<ReturnType<typeof loadLayer>>>,
  layer: PhotoLayer,
  frame: Frame,
  openJacket: boolean,
) {
  const fit = garmentFrame(layer, frame);
  const fitted = fit.end - fit.y;
  const mask = document.createElement('canvas');
  mask.width = bitmap.width;
  mask.height = bitmap.height;
  const source = mask.getContext('2d', { willReadFrequently: true });
  if (!source) throw new Error('Canvas 2D unavailable');
  source.drawImage(bitmap, 0, 0);
  const pixels = source.getImageData(0, 0, bitmap.width, bitmap.height);
  if (tint) {
    tintFabric(pixels, tint);
    source.putImageData(pixels, 0, 0);
  }
  const alpha = pixels.data;
  function widthAt(from: number, to: number) {
    let left = bitmap.width;
    let right = 0;
    for (let y = Math.floor(bitmap.height * from); y < bitmap.height * to; y++) {
      for (let x = 0; x < bitmap.width; x++) {
        if (alpha[(y * bitmap.width + x) * 4 + 3]! > 128) {
          left = Math.min(left, x);
          right = Math.max(right, x);
        }
      }
    }
    return Math.max(bitmap.width * 0.4, right - left + 1);
  }
  const upperWidth = widthAt(0.075, layer.area === 'full' ? 0.27 : 0.54);
  const hemWidth = widthAt(0.77, 0.965);
  ctx.save();
  if (openJacket && layer.area === 'outer') {
    // Keep the shirt visible between the lapels of an independent jacket.
    const gap = frame.span * 0.175;
    ctx.beginPath();
    ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.moveTo(fit.startX - gap, fit.y);
    ctx.lineTo(fit.startX + gap, fit.y);
    ctx.lineTo(fit.endX + gap * 0.36, fit.end);
    ctx.lineTo(fit.endX - gap * 0.36, fit.end);
    ctx.closePath();
    ctx.clip('evenodd');
  }
  const strips = Math.min(bitmap.height, Math.ceil(fitted / 2));
  for (let i = 0; i < strips; i++) {
    const t = i / strips;
    const lowerWeight = clamp((t - 0.39) / 0.61, 0, 1);
    const ratio = mix(fit.width / upperWidth, fit.hemWidth / hemWidth, lowerWeight * lowerWeight);
    const width =
      bitmap.width * clamp(ratio, (fit.width * 0.7) / bitmap.width, (fit.width * 1.74) / bitmap.width);
    const x = mix(fit.startX, fit.endX, t) - width / 2;
    ctx.drawImage(
      tint ? mask : bitmap,
      0,
      t * bitmap.height,
      bitmap.width,
      bitmap.height / strips + 0.12,
      x,
      fit.y + t * fitted,
      width,
      fitted / strips + 0.2,
    );
  }
  ctx.restore();
  mask.width = mask.height = 0;
}

function drawIllustration(ctx: CanvasRenderingContext2D, layer: PhotoLayer, frame: Frame) {
  const fit = garmentFrame(layer, frame);
  const width = fit.width / 2;
  const hem = fit.hemWidth / 2;
  const depth = fit.end - fit.y;
  const gradient = ctx.createLinearGradient(fit.startX - width, 0, fit.startX + width, 0);
  gradient.addColorStop(0, layer.product.hex);
  gradient.addColorStop(0.45, layer.product.hex + 'ed');
  gradient.addColorStop(1, layer.product.hex);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(fit.startX - width * 0.74, fit.y);
  if (layer.area !== 'lower') {
    ctx.quadraticCurveTo(fit.startX, fit.y + depth * 0.28, fit.startX + width * 0.74, fit.y);
  } else ctx.lineTo(fit.startX + width * 0.74, fit.y);
  ctx.quadraticCurveTo(fit.startX + width, fit.y + depth * 0.28, fit.endX + hem, fit.end);
  if (layer.product.cut === 'trousers' || (layer.product.cut === 'suit' && layer.area === 'lower')) {
    ctx.lineTo(fit.endX + hem * 0.14, fit.end);
    ctx.lineTo(fit.endX, mix(fit.y, fit.end, 0.27));
    ctx.lineTo(fit.endX - hem * 0.14, fit.end);
  }
  ctx.lineTo(fit.endX - hem, fit.end);
  ctx.quadraticCurveTo(fit.startX - width, fit.y + depth * 0.28, fit.startX - width * 0.74, fit.y);
  ctx.closePath();
  ctx.fill();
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
): Promise<PhotoOutfit> {
  const layers = photoLayers(products);
  if (!layers.length) throw new Error('Elige al menos una pieza.');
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
    ctx.drawImage(original, 0, 0);
    report({ value: 12, message: 'Foto preparada' });
    await paint();
    const clothes = products.filter(({ cut }) => !isAccessory(cut));
    const shirt = clothes.some(({ cut }) => cut === 'shirt');
    const jacket = clothes.some(({ cut }) => cut === 'suit' || cut === 'blazer');
    // The browser keeps both independent upper layers visible when a jacket is worn over a shirt.
    const enhanced =
      !shirt || !jacket ? await generateLocalClothes(portrait, clothes, signal, report) : undefined;
    signal.throwIfAborted();
    if (enhanced) {
      const image = await createImageBitmap(enhanced);
      try {
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      } finally {
        image.close();
      }
      report({ value: 82, message: 'Prendas aplicadas' });
    }
    const visible = enhanced ? layers.filter(({ area }) => area === 'accessory') : layers;
    const start = enhanced ? 82 : 15;
    for (const [index, layer] of visible.entries()) {
      signal.throwIfAborted();
      const asset = await loadLayer(layer, signal);
      try {
        signal.throwIfAborted();
        illustrated ||= !asset;
        if (layer.area === 'accessory') {
          if (!drawAccessory(ctx, layer.product, asset?.bitmap, portrait.marks, frame, sides))
            hidden.push(layer.product.name);
        } else if (asset) {
          drawGarment(ctx, asset, layer, frame, shirt && jacket);
        } else {
          drawIllustration(ctx, layer, frame);
        }
      } finally {
        asset?.bitmap.close();
      }
      report({
        value: Math.round(mix(start, 94, (index + 1) / visible.length)),
        message: `Piezas colocadas ${index + 1} de ${visible.length}`,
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
    report({ value: 100, message: 'Foto lista' });
    return { image, enhanced: !!enhanced, hidden, illustrated };
  } finally {
    original.close();
    canvas.width = canvas.height = 0;
  }
}
