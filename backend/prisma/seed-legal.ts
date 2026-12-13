/**
 * Rédige les pages légales de la boutique (FR / EN) :  npm run db:legal
 *
 *   Mentions légales · CGV · Conditions de rendez-vous · Confidentialité · Cookies · Livraisons et retours
 *
 * Les textes sont générés à partir des réglages réels (identité, TVA, livraison, acompte, délai d'annulation…).
 * Les informations manquantes apparaissent dans la page sous la forme « [à compléter : … ] » :
 * renseignez-les dans Admin → Réglages → Boutique, puis relancez la commande.
 *
 * Sans danger : une page que vous avez modifiée à la main dans l'administration n'est jamais écrasée.
 * Pour tout régénérer malgré tout :  npm run db:legal -- --force
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { buildLegalPages } from '../src/modules/content/legal-pages';
import { RESELLER_TERMS_SLUG, RESELLER_TERMS_TITLE, resellerTermsHtml } from '../src/modules/resellers/reseller-terms';

const prisma = new PrismaClient();
const SLUG = process.env.DEFAULT_TENANT_SLUG || 'dasma';
const FORCE = process.argv.includes('--force');
const PLACEHOLDER = /À compléter|To be completed/i;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

async function main() {
  const tenant = await prisma.tenant.findUnique({ where: { slug: SLUG }, include: { settings: true } });
  if (!tenant) throw new Error(`Boutique « ${SLUG} » introuvable : lancez d’abord npm run db:seed`);
  const st = (tenant.settings ?? {}) as Obj;
  const shop: Obj = st.shop ?? {};
  const tax: Obj = st.tax ?? {};
  const booking: Obj = st.booking ?? {};
  const checkout: Obj = st.checkout ?? {};

  const [zones, carriers, services] = await Promise.all([
    prisma.shippingZone.findMany({ where: { tenantId: tenant.id, isActive: true }, orderBy: { position: 'asc' }, include: { rates: { where: { isActive: true }, orderBy: { position: 'asc' } } } }),
    prisma.carrier.findMany({ where: { tenantId: tenant.id, isActive: true }, orderBy: { position: 'asc' } }),
    prisma.service.findMany({ where: { tenantId: tenant.id, isActive: true }, select: { depositType: true, depositValue: true } }),
  ]);

  const withDeposit = services.filter((s) => s.depositType !== 'NONE' && s.depositValue > 0);
  const percents = [...new Set(withDeposit.map((s) => (s.depositType === 'PERCENT' ? s.depositValue : -1)))];
  const a: Obj = shop.address ?? {};
  const address = [a.line1, a.line2, [a.postalCode, a.city].filter(Boolean).join(' '), a.country && a.country !== 'FR' ? a.country : '']
    .filter(Boolean)
    .join(', ');

  const { pages, missing } = buildLegalPages({
    name: shop.tradeName || tenant.name,
    legalName: shop.legalName,
    legalForm: shop.legalForm,
    siret: shop.siret,
    vatNumber: shop.vatNumber,
    address,
    email: shop.email,
    phone: shop.phone,
    director: shop.responsiblePerson,
    mediatorName: shop.mediatorName,
    mediatorUrl: shop.mediatorUrl,
    returnDays: shop.returnPolicyDays ?? 14,
    vatFranchise: (tax.regime ?? 'FRANCHISE') === 'FRANCHISE',
    franchiseMention: tax.franchiseMention || 'TVA non applicable, art. 293 B du CGI',
    freeShippingCents: checkout.freeShippingThresholdCents || null,
    cancelNoticeHours: booking.cancelNoticeHours ?? 48,
    minNoticeHours: booking.minNoticeHours ?? 24,
    depositRefundable: booking.depositRefundableOnCancel ?? true,
    depositPercent: percents.length === 1 && percents[0] > 0 ? percents[0] : null,
    hasDeposit: withDeposit.length > 0,
    payOnSite: booking.payOnSite ?? true,
    minDepositCents: booking.minDepositCents ?? 500,
    requireAccount: booking.requireAccount ?? true,
    guestCheckout: !!checkout.guestCheckout,
    paymentTimeoutMinutes: checkout.orderPaymentTimeoutMinutes ?? 30,
    appointmentLocation: booking.location,
    carriers: carriers.map((c) => c.name),
    zones: zones.map((z) => ({
      name: z.name as Obj,
      rates: z.rates.map((r) => ({ name: r.name as Obj, priceCents: r.priceCents, freeAboveCents: r.freeAboveCents, estimate: r.estimate as Obj })),
    })),
  });

  const titles: Record<string, { fr: string; en: string }> = {
    'mentions-legales': { fr: 'Mentions légales', en: 'Legal notice' },
    cgv: { fr: 'Conditions générales de vente', en: 'Terms of sale' },
    'conditions-rendez-vous': { fr: 'Conditions de rendez-vous', en: 'Appointment terms' },
    confidentialite: { fr: 'Politique de confidentialité', en: 'Privacy policy' },
    cookies: { fr: 'Politique cookies', en: 'Cookie policy' },
    [RESELLER_TERMS_SLUG]: RESELLER_TERMS_TITLE,
    'livraison-retours': { fr: 'Livraisons et retours', en: 'Shipping & returns' },
  };

  pages[RESELLER_TERMS_SLUG] = resellerTermsHtml(shop.legalName || shop.tradeName || tenant.name);

  const written: string[] = [];
  const kept: string[] = [];
  for (const [slug, html] of Object.entries(pages)) {
    const existing = await prisma.page.findUnique({ where: { tenantId_slug: { tenantId: tenant.id, slug } } });
    const block = ((existing?.blocks as Obj[] | undefined) ?? [])[0];
    const untouched = !existing || block?.data?.generated === true || PLACEHOLDER.test(JSON.stringify(block?.data?.html ?? ''));
    if (!FORCE && !untouched) {
      kept.push(slug);
      continue;
    }
    const blocks = [{ id: 'content', type: 'richText', visible: true, data: { generated: true, html } }] as unknown as Prisma.InputJsonValue;
    await prisma.page.upsert({
      where: { tenantId_slug: { tenantId: tenant.id, slug } },
      update: { blocks, status: 'PUBLISHED', publishedAt: existing?.publishedAt ?? new Date() },
      create: { tenantId: tenant.id, slug, type: 'LEGAL', title: titles[slug], blocks, status: 'PUBLISHED', publishedAt: new Date() },
    });
    written.push(slug);
  }

  console.log(`\n✔ Pages légales rédigées : ${written.length ? written.join(', ') : 'aucune'}`);
  if (kept.length) console.log(`  Conservées (modifiées à la main) : ${kept.join(', ')}  — utilisez -- --force pour les régénérer.`);
  if (missing.length) {
    console.log('\n⚠ Informations à renseigner (Admin → Réglages → Boutique), puis relancez « npm run db:legal » :');
    for (const m of missing) console.log(`   • ${m}`);
  } else console.log('  Aucune information manquante.');
  console.log('');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
