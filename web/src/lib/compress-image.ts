/**
 * Réduit les photos de téléphone avant l'envoi (≤ 2560 px, JPEG) : le proxy de l'hébergeur web refuse
 * les corps de requête de plus de 4,5 Mo, ce qui faisait échouer l'envoi des photos prises au smartphone.
 * Les formats que le navigateur ne sait pas décoder (HEIC…) sont envoyés tels quels.
 */
const THRESHOLD = 2.5 * 1024 * 1024;
const MAX_SIDE = 2560;

async function shrink(file: File, maxSide: number, quality: number): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * ratio);
    canvas.height = Math.round(bitmap.height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return null;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return null;
  }
}

export async function compressImage(file: File): Promise<File> {
  if (typeof document === 'undefined' || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= THRESHOLD) return file;
  let out = await shrink(file, MAX_SIDE, 0.86);
  if (out && out.size > 4 * 1024 * 1024) out = await shrink(file, 1920, 0.78);
  return out && out.size < file.size ? out : file;
}

/** Applique la compression à toutes les photos d'un formulaire multipart */
export async function compressFormImages(form: FormData): Promise<FormData> {
  const next = new FormData();
  for (const [key, value] of form.entries()) {
    next.append(key, value instanceof File ? await compressImage(value) : value);
  }
  return next;
}
