/**
 * Initialisation de la base :  npm run db:seed
 *  - boutique « dasma » (réglages, pages, menus, e-mails, transporteurs, zones de livraison, horaires…)
 *  - compte super-administrateur de la plateforme (SEED_SUPERADMIN_*)
 *  - compte administratrice de la boutique (SEED_ADMIN_*)
 *  - données de démonstration (catégories, produits, prestations) si SEED_DEMO=true (par défaut hors production)
 * Peut être relancé sans danger : rien n'est dupliqué ni écrasé.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import { bootstrapTenant } from '../src/modules/tenants/tenant-defaults';

const prisma = new PrismaClient();

const SLUG = process.env.DEFAULT_TENANT_SLUG || 'dasma';
const TENANT_NAME = 'Les Soins Dasma';
const isProd = process.env.NODE_ENV === 'production';
const withDemo = (process.env.SEED_DEMO ?? (isProd ? 'false' : 'true')) === 'true';

const created: string[] = [];

async function ensureUser(opts: { tenantId: string | null; email?: string; password?: string; role: 'SUPER_ADMIN' | 'ADMIN'; firstName: string; label: string }) {
  if (!opts.email) return;
  const email = opts.email.toLowerCase();
  const existing = await prisma.user.findFirst({ where: { tenantId: opts.tenantId, email } });
  if (existing) return;
  const password = opts.password || randomBytes(9).toString('base64url');
  await prisma.user.create({
    data: {
      tenantId: opts.tenantId,
      email,
      role: opts.role,
      firstName: opts.firstName,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      emailVerifiedAt: new Date(),
    },
  });
  created.push(`${opts.label} : ${email}${opts.password ? '' : `  (mot de passe généré : ${password})`}`);
}

async function main() {
  let tenant = await prisma.tenant.findUnique({ where: { slug: SLUG } });
  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: {
        slug: SLUG,
        name: TENANT_NAME,
        domains: process.env.WEB_URL ? { create: { domain: new URL(process.env.WEB_URL).host, isPrimary: true } } : undefined,
      },
    });
    created.push(`Boutique « ${TENANT_NAME} » (${SLUG})`);
  }
  if (!(await prisma.tenantSettings.findUnique({ where: { tenantId: tenant.id } }))) {
    await prisma.$transaction((tx) => bootstrapTenant(tx, tenant!.id, { name: TENANT_NAME, email: process.env.SEED_ADMIN_EMAIL }), { timeout: 120_000, maxWait: 30_000 });
    created.push('Configuration complète de la boutique (pages, menus, e-mails, livraison, horaires)');
  }

  await ensureUser({ tenantId: null, email: process.env.SEED_SUPERADMIN_EMAIL, password: process.env.SEED_SUPERADMIN_PASSWORD, role: 'SUPER_ADMIN', firstName: 'Super', label: 'Super-administrateur' });
  await ensureUser({ tenantId: tenant.id, email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD, role: 'ADMIN', firstName: 'Dasma', label: 'Administratrice' });

  if (withDemo && (await prisma.product.count({ where: { tenantId: tenant.id } })) === 0) {
    await seedDemo(tenant.id);
    created.push('Données de démonstration (catégories, produits, prestations) — à remplacer par vos vrais contenus');
  }

  console.log(created.length ? `\n✔ Initialisation terminée :\n  - ${created.join('\n  - ')}\n` : '\n✔ Base déjà initialisée, rien à faire.\n');
}

async function seedDemo(tenantId: string) {
  const care = await prisma.category.create({ data: { tenantId, slug: 'soins-capillaires', name: { fr: 'Soins capillaires', en: 'Hair care' }, position: 0 } });
  const styling = await prisma.category.create({ data: { tenantId, slug: 'coiffage', name: { fr: 'Coiffage & finition', en: 'Styling & finish' }, position: 1 } });

  const products = [
    { slug: 'masque-nourrissant', cat: care.id, name: { fr: 'Masque nourrissant', en: 'Nourishing mask' }, sub: { fr: 'Nutrition intense', en: 'Intense nutrition' }, tags: ['nourrir'], hair: ['secs', 'crépus'], price: 2490, volumes: [['250 ml', 2490], ['500 ml', 3990]] as [string, number][], featured: true },
    { slug: 'creme-hydratante', cat: care.id, name: { fr: 'Crème hydratante', en: 'Moisturizing cream' }, sub: { fr: 'Hydratation longue durée', en: 'Long-lasting hydration' }, tags: ['hydrater'], hair: ['bouclés', 'crépus'], price: 1890, volumes: [['200 ml', 1890]] as [string, number][], featured: true },
    { slug: 'huile-brillance', cat: styling.id, name: { fr: 'Huile de brillance', en: 'Shine oil' }, sub: { fr: 'Éclat et douceur', en: 'Shine and softness' }, tags: ['sublimer'], hair: ['tous'], price: 1590, volumes: [['100 ml', 1590]] as [string, number][], featured: true },
  ];
  let position = 0;
  for (const p of products) {
    const product = await prisma.product.create({
      data: {
        tenantId,
        slug: p.slug,
        status: 'PUBLISHED',
        name: p.name,
        subtitle: p.sub,
        shortDescription: { fr: 'Produit de démonstration : remplacez ce texte depuis l’administration.', en: 'Demo product: replace this text from the admin.' },
        benefitTags: p.tags,
        hairTypes: p.hair,
        labels: ['fabrication-artisanale'],
        isFeatured: p.featured,
        position: position++,
        cosmetic: { paoMonths: 12 },
        categories: { create: { categoryId: p.cat } },
      },
    });
    let i = 0;
    for (const [volume, price] of p.volumes) {
      await prisma.productVariant.create({
        data: { tenantId, productId: product.id, sku: `${p.slug.toUpperCase().slice(0, 6)}-${volume.replace(/\W/g, '')}`, volume, name: { fr: volume, en: volume }, priceCents: price, stock: 25, weightGrams: parseInt(volume, 10) + 80, isDefault: i === 0, position: i++ },
      });
    }
  }

  const services = [
    { slug: 'box-braids', name: { fr: 'Box braids', en: 'Box braids' }, minutes: 300, price: 12000, options: [{ group: 'length', name: { fr: 'Longueur dos', en: 'Back length' }, price: 2000, minutes: 45 }, { group: 'extra', name: { fr: 'Lavage & soin', en: 'Wash & treatment' }, price: 1500, minutes: 30 }] },
    { slug: 'tresses-collees', name: { fr: 'Tresses collées', en: 'Cornrows' }, minutes: 150, price: 6000, options: [{ group: 'extra', name: { fr: 'Motifs sur mesure', en: 'Custom patterns' }, price: 1000, minutes: 20 }] },
    { slug: 'vanilles', name: { fr: 'Vanilles (twists)', en: 'Twists' }, minutes: 210, price: 8500, options: [] as { group: string; name: { fr: string; en: string }; price: number; minutes: number }[] },
  ];
  let sp = 0;
  for (const s of services) {
    await prisma.service.create({
      data: {
        tenantId,
        slug: s.slug,
        name: s.name,
        description: { fr: 'Prestation de démonstration : adaptez durée, prix et description depuis l’administration.', en: 'Demo service: adjust duration, price and description from the admin.' },
        instructions: { fr: 'Venez avec les cheveux propres, démêlés et séchés.', en: 'Please come with clean, detangled, dry hair.' },
        durationMinutes: s.minutes,
        priceCents: s.price,
        priceFrom: true,
        depositType: 'PERCENT',
        depositValue: 30,
        position: sp++,
        options: { create: s.options.map((o, i) => ({ group: o.group, name: o.name, priceCents: o.price, extraMinutes: o.minutes, position: i })) },
      },
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
