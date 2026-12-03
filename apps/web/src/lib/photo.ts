import { MAX_LEG_PHOTO_BYTES, MAX_PHOTO_BYTES } from '@petxport/shared';

async function read(file: File): Promise<ImageBitmap> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture file.');
  return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('That file could not be read as a picture. Try a JPEG or PNG.');
  });
}

/**
 * Crops the middle square out of a picture, scales it down and re-encodes it as JPEG in the
 * browser. Re-encoding also drops hidden details a phone adds to photos, such as where it was taken.
 */
export async function preparePhoto(file: File): Promise<string> {
  const bitmap = await read(file);
  const side = Math.min(bitmap.width, bitmap.height);
  for (const [px, quality] of [
    [400, 0.85],
    [320, 0.8],
    [240, 0.75],
  ] as const) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(px, side);
    canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', quality).split(',')[1]!;
    if ((data.length * 3) / 4 <= MAX_PHOTO_BYTES) return data;
  }
  throw new Error('That picture could not be made small enough. Try a different one.');
}

/** The whole photo, uncropped, scaled to a size worth looking at. Also re-encoded, so where it was taken is not kept. */
export async function prepareSnapshot(file: File): Promise<string> {
  const bitmap = await read(file);
  const longest = Math.max(bitmap.width, bitmap.height);
  for (const [px, quality] of [
    [1600, 0.82],
    [1280, 0.8],
    [1024, 0.75],
    [800, 0.7],
  ] as const) {
    const scale = Math.min(1, px / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', quality).split(',')[1]!;
    if ((data.length * 3) / 4 <= MAX_LEG_PHOTO_BYTES) return data;
  }
  throw new Error('That photo could not be made small enough. Try a different one.');
}
