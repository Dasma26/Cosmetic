/**
 * Import du catalogue réel « Les Soins Dasma » :  npm run db:catalogue
 *
 *  - envoie les photos (original + versions AVIF / WebP / JPEG) vers le stockage configuré (Cloudflare R2),
 *  - crée ou met à jour les catégories, les 9 produits (textes FR / EN, variantes, photos, produits complémentaires),
 *  - crée la prestation « Installation microlocks » avec sa photo et l'ajoute à la galerie,
 *  - retire les produits de démonstration (jamais ceux qui ont déjà été commandés : ils sont archivés).
 *
 * Relançable sans danger : les photos déjà envoyées sont réutilisées, les prix et stocks déjà modifiés
 * dans l'administration ne sont jamais écrasés (seuls les textes et les photos sont remis à jour).
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { ImageProcessorService } from '../src/modules/media/image-processor.service';
import { StorageService } from '../src/modules/media/storage.service';
import { CATEGORIES, PRECAUTIONS, PRODUCTS, SERVICE } from './catalogue/catalogue';

const prisma = new PrismaClient();
const config = new ConfigService();
const storage = new StorageService(config);
const images = new ImageProcessorService();
const SLUG = process.env.DEFAULT_TENANT_SLUG || 'dasma';
const IMAGES_DIR = join(__dirname, 'catalogue', 'images');
const FOLDER = 'catalogue';

const json = (v: unknown) => v as Prisma.InputJsonValue;

/** Envoie une photo et génère ses versions ; réutilise la photo si elle existe déjà. */
async function ensureMedia(tenantId: string, file: string, alt: { fr: string; en: string }, label: string) {
  const raw = readFileSync(join(IMAGES_DIR, file));
  const normalized = await images.normalizeOriginal(raw);
  const checksum = createHash('sha1').update(normalized.buffer).digest('hex');

  let media = await prisma.media.findFirst({ where: { tenantId, folder: FOLDER, checksum } });
  if (media?.status === 'READY' && (media.variants as unknown[]).length) {
    await prisma.media.update({ where: { id: media.id }, data: { alt: json(alt) } });
    console.log(`   ↺ photo déjà en ligne : ${label}`);
    return media;
  }

  if (!media) {
    const originalKey = `${tenantId}/originals/${randomUUID()}.${normalized.ext}`;
    await storage.put(originalKey, normalized.buffer, normalized.mimeType);
    media = await prisma.media.create({
      data: {
        tenantId,
        folder: FOLDER,
        originalKey,
        originalName: file,
        mimeType: normalized.mimeType,
        width: normalized.width,
        height: normalized.height,
        sizeBytes: normalized.buffer.length,
        checksum,
        alt: json(alt),
        frame: 'NONE',
        status: 'PROCESSING',
      },
    });
  }

  const variants = await images.renderVariants(normalized.buffer, {}, { x: 0.5, y: 0.5 }, null);
  const version = Date.now().toString(36);
  const stored = [];
  for (const v of variants) {
    const key = `${tenantId}/media/${media.id}/${version}-${v.size}.${v.format === 'jpeg' ? 'jpg' : v.format}`;
    const url = await storage.put(key, v.buffer, `image/${v.format}`);
    stored.push({ size: v.size, format: v.format, key, url, width: v.width, height: v.height });
  }
  media = await prisma.media.update({ where: { id: media.id }, data: { variants: json(stored), status: 'READY' } });
  console.log(`   ↑ photo envoyée : ${label} (${stored.length} versions)`);
  return media;
}

async function main() {
  const driver = config.get<string>('STORAGE_DRIVER', 'local');
  if (driver !== 's3' && process.env.CATALOGUE_ALLOW_LOCAL !== 'true') {
    console.error(
      '\n✖ Le stockage des photos n’est pas configuré (STORAGE_DRIVER=s3).\n' +
        '  Renseignez dans backend/.env les mêmes variables S3_* que sur Render (Cloudflare R2),\n' +
        '  sinon les photos seraient enregistrées sur votre ordinateur et n’apparaîtraient pas sur le site.\n' +
        '  (Pour un test purement local : CATALOGUE_ALLOW_LOCAL=true)\n',
    );
    process.exit(1);
  }

  const tenant = await prisma.tenant.findUnique({ where: { slug: SLUG } });
  if (!tenant) throw new Error(`Boutique « ${SLUG} » introuvable : lancez d’abord npm run db:seed`);
  const tenantId = tenant.id;

  // ── 1. Nettoyage des produits de démonstration ──────────────────────────────
  const demo = await prisma.product.findMany({
    where: { tenantId, slug: { in: ['masque-nourrissant', 'creme-hydratante', 'huile-brillance'] } },
    select: { id: true, slug: true, shortDescription: true, variants: { select: { id: true } } },
  });
  for (const d of demo) {
    const isDemo = JSON.stringify(d.shortDescription).includes('démonstration');
    if (!isDemo) continue;
    const ordered = await prisma.orderItem.count({ where: { OR: [{ productId: d.id }, { variantId: { in: d.variants.map((v) => v.id) } }] } });
    if (ordered) await prisma.product.update({ where: { id: d.id }, data: { status: 'ARCHIVED' } });
    else await prisma.product.delete({ where: { id: d.id } });
    console.log(`   ✂ produit de démonstration ${ordered ? 'archivé' : 'supprimé'} : ${d.slug}`);
  }

  // ── 2. Catégories ───────────────────────────────────────────────────────────
  const categoryIds: Record<string, string> = {};
  let cp = 0;
  for (const c of CATEGORIES) {
    const row = await prisma.category.upsert({
      where: { tenantId_slug: { tenantId, slug: c.slug } },
      update: { name: json(c.name), description: json(c.description), position: cp, isActive: true },
      create: { tenantId, slug: c.slug, name: json(c.name), description: json(c.description), position: cp, isActive: true },
    });
    categoryIds[c.slug] = row.id;
    cp++;
  }

  // ── 3. Produits ─────────────────────────────────────────────────────────────
  console.log('\nProduits');
  const productIds: Record<string, string> = {};
  const mediaByProduct: Record<string, string> = {};
  let position = 0;
  for (const p of PRODUCTS) {
    console.log(` • ${p.name.fr}`);
    const media = await ensureMedia(tenantId, p.image, p.alt, p.slug);
    mediaByProduct[p.slug] = media.id;

    const texts = {
      status: 'PUBLISHED' as const,
      name: json(p.name),
      subtitle: json(p.subtitle),
      shortDescription: json(p.shortDescription),
      description: json(p.description),
      benefits: json(p.benefits),
      usage: json(p.usage),
      precautions: json(PRECAUTIONS),
      hairTypes: p.hairTypes,
      benefitTags: p.benefitTags,
      isFeatured: p.featured,
      position: position++,
      seo: json(p.seo),
    };

    const existing = await prisma.product.findUnique({ where: { tenantId_slug: { tenantId, slug: p.slug } } });
    const product = existing
      ? await prisma.product.update({ where: { id: existing.id }, data: { ...texts, categories: { deleteMany: {}, create: { categoryId: categoryIds[p.category] } } } })
      : await prisma.product.create({
          data: { tenantId, slug: p.slug, ...texts, cosmetic: {}, labels: [], categories: { create: { categoryId: categoryIds[p.category] } } },
        });
    productIds[p.slug] = product.id;

    // Variante : prix et stock provisoires uniquement à la création (jamais écrasés ensuite)
    await prisma.productVariant.upsert({
      where: { tenantId_sku: { tenantId, sku: p.sku } },
      update: { name: json({ fr: p.volume, en: p.volume }), volume: p.volume, weightGrams: p.weightGrams },
      create: {
        tenantId,
        productId: product.id,
        sku: p.sku,
        name: json({ fr: p.volume, en: p.volume }),
        volume: p.volume,
        priceCents: p.priceCents,
        stock: 25,
        weightGrams: p.weightGrams,
        isDefault: true,
        isActive: true,
        position: 0,
      },
    });

    await prisma.productImage.deleteMany({ where: { productId: product.id } });
    await prisma.productImage.create({ data: { productId: product.id, mediaId: media.id, position: 0, frame: 'NONE' } });
  }

  // Produits complémentaires (« Complétez votre routine »)
  for (const p of PRODUCTS) {
    const data = p.complements.filter((s) => productIds[s]).map((s) => ({ productId: productIds[p.slug], relatedId: productIds[s], type: 'COMPLEMENTARY' }));
    if (data.length) await prisma.productRelation.createMany({ data, skipDuplicates: true });
  }

  // Visuel des catégories = photo d'un produit représentatif
  for (const c of CATEGORIES) {
    const mediaId = mediaByProduct[c.coverProduct];
    const media = mediaId ? await prisma.media.findUnique({ where: { id: mediaId } }) : null;
    const variants = (media?.variants ?? []) as { size: string; format: string; url: string }[];
    const url = variants.find((v) => v.format === 'webp' && v.size === 'md')?.url ?? variants.find((v) => v.format === 'webp')?.url;
    if (url) await prisma.category.update({ where: { id: categoryIds[c.slug] }, data: { imageUrl: url } });
  }

  // Catégories de démonstration devenues vides
  for (const slug of ['soins-capillaires', 'coiffage']) {
    const cat = await prisma.category.findUnique({ where: { tenantId_slug: { tenantId, slug } }, include: { _count: { select: { products: true } } } });
    if (cat && cat._count.products === 0) await prisma.category.delete({ where: { id: cat.id } });
  }

  // Page d'accueil : les 3 cartes Hydrater / Nourrir / Sublimer reçoivent leur photo d'ambiance
  // (fichiers du site : web/public/brand/benefits). Une photo déjà envoyée depuis l'administration
  // (imageUrl hors /brand/benefits) n'est jamais écrasée.
  const BENEFIT_PHOTOS = [
    { url: '/brand/benefits/hydrater.jpg', focalY: 0.5 },
    { url: '/brand/benefits/nourrir.jpg', focalY: 0.6 },
    { url: '/brand/benefits/sublimer.jpg', focalY: 0.42 },
  ];
  const home = await prisma.page.findFirst({ where: { tenantId, type: 'HOME' } });
  if (home && Array.isArray(home.blocks)) {
    let touched = false;
    const blocks = (home.blocks as unknown as { type: string; data?: { items?: Record<string, unknown>[] } }[]).map((b) => {
      if (b.type !== 'benefits' || !Array.isArray(b.data?.items)) return b;
      const items = b.data!.items!.map((it, i) => {
        const photo = BENEFIT_PHOTOS[i];
        const custom = typeof it.imageUrl === 'string' && it.imageUrl && !it.imageUrl.startsWith('/brand/benefits/');
        if (!photo || custom) return it;
        touched = true;
        const { mediaId: _old, ...rest } = it;
        void _old;
        return { ...rest, imageUrl: photo.url, focalY: photo.focalY };
      });
      return { ...b, data: { ...b.data, items } };
    });
    if (touched) await prisma.page.update({ where: { id: home.id }, data: { blocks: json(blocks) } });
  }

  // ── 4. Prestation « Installation microlocks » ───────────────────────────────
  console.log('\nPrestation');
  console.log(` • ${SERVICE.name.fr}`);
  const smedia = await ensureMedia(tenantId, SERVICE.image, SERVICE.alt, SERVICE.slug);
  const sdata = { name: json(SERVICE.name), description: json(SERVICE.description), instructions: json(SERVICE.instructions), isActive: true };
  const existingService = await prisma.service.findUnique({ where: { tenantId_slug: { tenantId, slug: SERVICE.slug } } });
  const service = existingService
    ? await prisma.service.update({ where: { id: existingService.id }, data: sdata })
    : await prisma.service.create({
        data: {
          tenantId,
          slug: SERVICE.slug,
          ...sdata,
          durationMinutes: SERVICE.durationMinutes,
          priceCents: SERVICE.priceCents,
          priceFrom: true,
          depositType: 'PERCENT',
          depositValue: 30,
          position: -1,
        },
      });
  await prisma.serviceImage.deleteMany({ where: { serviceId: service.id } });
  await prisma.serviceImage.create({ data: { serviceId: service.id, mediaId: smedia.id, position: 0, frame: 'ARCH' } });
  if (!(await prisma.galleryItem.findFirst({ where: { tenantId, mediaId: smedia.id } }))) {
    await prisma.galleryItem.create({ data: { tenantId, mediaId: smedia.id, serviceId: service.id, caption: json(SERVICE.name), frame: 'ARCH', position: 0, isActive: true } });
  }

  console.log(`\n✔ Catalogue importé : ${PRODUCTS.length} produits, ${CATEGORIES.length} catégories, 1 prestation.`);
  console.log('  Pensez à vérifier les prix, les stocks et la durée de la prestation dans l’administration (valeurs provisoires).\n');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
