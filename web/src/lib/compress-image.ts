/**
 * Réduit les photos de téléphone AVANT l'envoi (≤ 2560 px, JPEG).
 *  - le proxy de l'hébergeur web refuse les corps de requête de plus de 4,5 Mo ;
 *  - surtout, le redimensionnement est fait ici, sur le téléphone ou l'ordinateur (rapide), et non sur le
 *    petit serveur gratuit (très lent) : une photo de 12 Mpx met ~10× plus de temps à traiter qu'une photo de 5 Mpx.
 * Les formats que le navigateur ne sait pas décoder (HEIC…) sont envoyés tels quels.
 */
const THRESHOLD = 2.5 * 1024 * 1024;
/** Seuil de poids au-delà duquel une photo JPEG est ré-encodée même si ses dimensions sont raisonnables */
const JPEG_THRESHOLD = 1.5 * 1024 * 1024;
const MAX_SIDE = 2560;
/** Taille maximale d'une requête d'envoi : sous la limite de 4,5 Mo du proxy */
export const REQUEST_MAX_BYTES = 3.8 * 1024 * 1024;

async function shrink(bitmap: ImageBitmap, file: File, maxSide: number, quality: number): Promise<File | null> {
  try {
    const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * ratio);
    canvas.height = Math.round(bitmap.height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return null;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return null;
  }
}

export async function compressImage(file: File): Promise<File> {
  if (typeof document === 'undefined' || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const isJpeg = file.type === 'image/jpeg';
  // Petit fichier : rien à gagner. PNG / WebP (possible transparence) : seulement s'ils sont lourds.
  if (file.size <= 400 * 1024 || (!isJpeg && file.size <= THRESHOLD)) return file;
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    // JPEG de taille correcte mais de dimensions excessives (12 Mpx) : on réduit quand même
    const tooBig = Math.max(bitmap.width, bitmap.height) > MAX_SIDE;
    if (!tooBig && file.size <= (isJpeg ? JPEG_THRESHOLD : THRESHOLD)) return file;
    let out = await shrink(bitmap, file, MAX_SIDE, 0.86);
    if (out && out.size > 4 * 1024 * 1024) out = await shrink(bitmap, file, 1920, 0.78);
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

/** Applique la compression à toutes les photos d'un formulaire multipart (plusieurs photos en parallèle) */
export async function compressFormImages(form: FormData): Promise<FormData> {
  const entries = [...form.entries()];
  const values = await Promise.all(entries.map(([, value]) => (value instanceof File ? compressImage(value) : Promise.resolve(value))));
  const next = new FormData();
  entries.forEach(([key], i) => next.append(key, values[i]));
  return next;
}

/**
 * Répartit les fichiers d'un formulaire en plusieurs requêtes de moins de 3,8 Mo chacune : envoyer 5 photos
 * d'un coup dépassait la limite du proxy (4,5 Mo) et l'envoi échouait. Les champs simples (dossier…) sont répétés.
 */
export function splitFormByWeight(form: FormData, maxBytes = REQUEST_MAX_BYTES): FormData[] {
  const fields: [string, FormDataEntryValue][] = [];
  const files: [string, File][] = [];
  for (const [key, value] of form.entries()) {
    if (value instanceof File) files.push([key, value]);
    else fields.push([key, value]);
  }
  if (files.length <= 1) return [form];
  const groups: [string, File][][] = [[]];
  let weight = 0;
  for (const item of files) {
    const current = groups[groups.length - 1];
    if (current.length && weight + item[1].size > maxBytes) {
      groups.push([]);
      weight = 0;
    }
    groups[groups.length - 1].push(item);
    weight += item[1].size;
  }
  if (groups.length === 1) return [form];
  return groups.map((group) => {
    const next = new FormData();
    fields.forEach(([k, v]) => next.append(k, v));
    group.forEach(([k, f]) => next.append(k, f));
    return next;
  });
}
