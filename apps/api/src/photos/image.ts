import sharp, { type Metadata } from 'sharp';

/**
 * Turns an uploaded image into the two web copies we keep (ADR-0013):
 * - honours the EXIF rotation, then drops ALL metadata (GPS location, camera, dates): sharp
 *   writes none unless asked, and we never ask;
 * - `full`: longest side ≤ 1600px; `thumb`: longest side ≤ 480px; both WebP.
 * The original upload is never stored.
 */
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
/** Refuse decompression bombs (≈ 50 megapixels covers every phone camera). */
const MAX_PIXELS = 50_000_000;
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'heif', 'avif', 'gif', 'tiff']);

// One image at a time, small cache: the api container has little memory to spare.
sharp.concurrency(1);
sharp.cache(false);

let queue: Promise<unknown> = Promise.resolve();
/** Run image jobs one after another (each can briefly use ~100 MB). */
function serial<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => {});
  return next;
}

export class ImageError extends Error {}

export interface Processed {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
}

export function processImage(input: Buffer): Promise<Processed> {
  return serial(async () => {
    let meta: Metadata;
    try {
      meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
    } catch {
      throw new ImageError('That file isn’t a photo we can read.');
    }
    if (!meta.format || !ACCEPTED.has(meta.format))
      throw new ImageError('Please upload a JPEG, PNG or WebP photo.');
    const base = () => sharp(input, { limitInputPixels: MAX_PIXELS, animated: false }).rotate();
    try {
      const full = await base()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      const thumb = await base()
        .resize({ width: 480, height: 480, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 74 })
        .toBuffer();
      return { full: full.data, thumb, width: full.info.width, height: full.info.height };
    } catch {
      throw new ImageError('That photo couldn’t be processed. Try another one.');
    }
  });
}
