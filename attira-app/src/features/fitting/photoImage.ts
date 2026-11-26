import { imageSize } from 'image-size';
import { PhotoInputError } from './photoAnalysis';

type Canvas = HTMLCanvasElement | OffscreenCanvas;
const longestSide = 960;
const heifBrands = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1']);
const unsupported = 'Elige una foto JPG, PNG, WebP, HEIC, HEIF o AVIF.';

function scaled(width: number, height: number) {
  const factor = Math.min(1, longestSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}

async function decodeHeic(file: File, signal?: AbortSignal) {
  const [{ convertHeic, LibheifDecoder }, { default: wasm }] = await Promise.all([
    import('@keeratita/heic-converter'),
    import('@keeratita/heic-converter/wasm?url&no-inline'),
  ]);
  signal?.throwIfAborted();
  const decoder = new LibheifDecoder({ locateFile: () => new URL(wasm, globalThis.location.href).href });
  try {
    const converted = await convertHeic(file, {
      decoder,
      to: 'png',
      maxWidth: longestSide,
      maxHeight: longestSide,
      preserveExif: false,
    });
    signal?.throwIfAborted();
    return await createImageBitmap(converted);
  } finally {
    decoder.free();
  }
}

async function decodePhoto(file: File, signal?: AbortSignal) {
  if (!file.size) throw new PhotoInputError(unsupported);
  // The header is enough to size most phone photos before decoding a full-resolution bitmap.
  const bytes = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  const header = String.fromCharCode(...bytes.subarray(0, 16));
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes[0] === 0x89 && header.slice(1, 4) === 'PNG';
  const webp = header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP';
  let sizes: ReturnType<typeof imageSize> | undefined;
  try {
    sizes = imageSize(bytes);
  } catch {
    // Some valid images have their dimensions after a large metadata block.
  }
  const brand = header.slice(4, 8) === 'ftyp' ? header.slice(8, 12) : '';
  const heic = heifBrands.has(brand);
  const avif = brand === 'avif' || brand === 'avis';
  if (!jpeg && !png && !webp && !heic && !avif) throw new PhotoInputError(unsupported);
  signal?.throwIfAborted();
  const options: ImageBitmapOptions = { imageOrientation: 'from-image', resizeQuality: 'medium' };
  if (sizes && Math.max(sizes.width, sizes.height) > longestSide && !heic) {
    const rotated = (sizes.orientation ?? 1) >= 5;
    const target = scaled(rotated ? sizes.height : sizes.width, rotated ? sizes.width : sizes.height);
    options.resizeWidth = target.width;
    options.resizeHeight = target.height;
  }
  try {
    return await createImageBitmap(file, options);
  } catch {
    if (heic) {
      try {
        return await decodeHeic(file, signal);
      } catch {
        signal?.throwIfAborted();
        throw new PhotoInputError('No pudimos abrir la foto HEIC. Vuelve a elegirla desde tu galería.');
      }
    }
    throw new PhotoInputError('No pudimos abrir esta foto. Vuelve a elegirla desde tu galería.');
  }
}

export async function preparePhotoImage(
  file: File,
  createCanvas: (width: number, height: number) => Canvas,
  signal?: AbortSignal,
) {
  const bitmap = await decodePhoto(file, signal);
  let canvas: Canvas | undefined;
  try {
    signal?.throwIfAborted();
    const { width, height } = scaled(bitmap.width, bitmap.height);
    if (Math.min(width, height) < 180)
      throw new PhotoInputError('La foto tiene poca resolución para analizar el cuerpo completo.');
    canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D unavailable');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  } finally {
    bitmap.close();
    if (canvas) canvas.width = canvas.height = 0;
  }
}

export async function encodePhotoPortrait(
  image: ImageData,
  createCanvas: (width: number, height: number) => Canvas,
): Promise<Blob> {
  const canvas = createCanvas(image.width, image.height);
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D unavailable');
    context.putImageData(image, 0, 0);
    if ('convertToBlob' in canvas)
      return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('JPEG unavailable'))),
        'image/jpeg',
        0.92,
      );
    });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
