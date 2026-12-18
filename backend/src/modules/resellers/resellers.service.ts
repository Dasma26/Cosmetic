import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ResellerProfile, Tenant, User } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../prisma/prisma.service';
import { formatMoneyPdf, paged, paginate, slugify, t } from '../../common/utils';
import type { AuthUser } from '../../common/types';
import { AuthService } from '../auth/auth.service';
import { CartService } from '../cart/cart.service';
import { availableStock, VARIANT_WITH_PRODUCT } from '../cart/stock.util';
import { presentMedia, StoredVariant } from '../media/media.presenter';
import { StorageService } from '../media/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TenantsService } from '../tenants/tenants.service';
import type { AdminCreateDto, AdminUpdateDto, ApplyDto, BulkCartDto, CompanyDto, LocatorDto, MarginsUpdateDto, ResellerQuery } from './reseller.dto';
import { ResellerPricingService } from './reseller-pricing';
import { RESELLER_TERMS_SLUG } from './reseller-terms';
import { ResellerSettings, sortedTiers } from './reseller.rules';

const PAID = ['PAID', 'PARTIALLY_REFUNDED'] as const;

/** Champs société, nettoyés (chaîne vide = non renseigné) */
function company(dto: CompanyDto) {
  return {
    companyName: dto.companyName,
    siret: dto.siret || null,
    vatNumber: dto.vatNumber || null,
    line1: dto.line1 || null,
    postalCode: dto.postalCode || null,
    city: dto.city,
    country: (dto.country || 'FR').toUpperCase(),
    phone: dto.phone,
  };
}

function checkSiret(country: string, siret: string | null) {
  if (country === 'FR' && !/^\d{14}$/.test((siret ?? '').replace(/\s/g, ''))) {
    throw new BadRequestException('Indiquez votre numéro SIRET (14 chiffres)');
  }
}

const plainText = (html: string) =>
  html
    .replace(/<\/(p|li|h[1-6]|div)>|<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** État de la mise en file d'un e-mail (la livraison réelle apparaît dans `emails` de la fiche) */
export interface MailStatus {
  queued: boolean;
  sent?: boolean;
  error?: string;
}

@Injectable()
export class ResellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
    private readonly notifications: NotificationsService,
    private readonly auth: AuthService,
    private readonly cart: CartService,
    private readonly pricing: ResellerPricingService,
    private readonly storage: StorageService,
  ) {}

  private async settings(tenantId: string): Promise<ResellerSettings> {
    return (await this.tenants.getSettings(tenantId)).reseller;
  }

  private visibleProducts(tenantId: string): Prisma.ProductWhereInput {
    return { tenantId, OR: [{ status: 'PUBLISHED' }, { status: 'SCHEDULED', publishAt: { lte: new Date() } }] };
  }

  // ─── Public ────────────────────────────────────────────────────────────────

  /** Règles affichées sur « Devenir revendeur » (aucune donnée confidentielle : ni coût ni marge) */
  async program(tenantId: string) {
    const s = await this.settings(tenantId);
    if (!s.enabled) return { enabled: false as const };
    const average = await this.prisma.productVariant.aggregate({ where: { tenantId, isActive: true, product: this.visibleProducts(tenantId) }, _avg: { priceCents: true } });
    return {
      enabled: true as const,
      firstOrderMinQty: s.firstOrderMinQty,
      reorderMinQty: s.reorderMinQty,
      tiers: sortedTiers(s.tiers),
      allowPromoCodes: s.allowPromoCodes,
      shippingMode: s.shippingMode,
      freeShippingFromCents: s.freeShippingFromCents,
      locatorEnabled: s.locatorEnabled,
      previewDays: s.previewDays,
      intro: s.intro,
      advantages: s.advantages,
      termsSlug: RESELLER_TERMS_SLUG,
      /** Économie moyenne du prix vendeur par rapport au prix client, en % (null : aucun prix vendeur renseigné) */
      savingPercent: await this.averageSavingPercent(tenantId),
      /** Prix public moyen d'un article */
      averagePriceCents: Math.round(average._avg.priceCents ?? 0),
    };
  }

  private async averageSavingPercent(tenantId: string): Promise<number | null> {
    const rows = await this.prisma.productVariant.findMany({
      where: { tenantId, isActive: true, resellerPriceCents: { not: null }, product: this.visibleProducts(tenantId) },
      select: { priceCents: true, resellerPriceCents: true },
    });
    const valid = rows.filter((r) => r.resellerPriceCents != null && r.resellerPriceCents < r.priceCents);
    if (!valid.length) return null;
    return Math.round(valid.reduce((s, r) => s + (1 - (r.resellerPriceCents as number) / r.priceCents) * 100, 0) / valid.length);
  }

  async apply(tenant: Tenant, auth: AuthUser | undefined, dto: ApplyDto) {
    const done = { sent: true };
    if (dto.faxNumber) return done; // robot
    const settings = await this.settings(tenant.id);
    if (!settings.enabled) throw new NotFoundException('Le programme revendeurs n’est pas ouvert');
    if (!dto.acceptTerms) throw new BadRequestException('Vous devez accepter les conditions de vente revendeurs');

    const user = auth ? await this.prisma.user.findFirst({ where: { id: auth.id, tenantId: tenant.id, deletedAt: null } }) : null;
    if (user && user.role !== 'CUSTOMER') throw new ForbiddenException('Un compte de l’équipe ne peut pas devenir revendeur : utilisez un compte client.');
    const email = user?.email ?? dto.email;
    if (!email) throw new BadRequestException('Indiquez votre adresse e-mail');

    const fields = company(dto);
    checkSiret(fields.country, fields.siret);

    const mine = user ? await this.prisma.resellerProfile.findUnique({ where: { userId: user.id } }) : null;
    const existing = mine ?? (await this.prisma.resellerProfile.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } } }));

    if (existing) {
      // Réponse identique pour un visiteur anonyme : on ne révèle pas qu'une adresse est déjà revendeuse
      if (existing.status === 'APPROVED' || existing.status === 'SUSPENDED') return done;
      // Une demande faite depuis un compte ne peut pas être réécrite par un visiteur qui connaît l'adresse
      if (!user && existing.submittedByAccount) return done;
      if (user && existing.userId !== user.id && !user.emailVerifiedAt) return done;
    } else if (!user) {
      const account = await this.prisma.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } } });
      if (account && account.role !== 'CUSTOMER') return done;
    }

    const data = {
      ...fields,
      email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      salesChannel: dto.salesChannel,
      volumeEstimate: dto.volumeEstimate || null,
      message: dto.message || null,
      locale: dto.locale ?? user?.locale ?? tenant.defaultLocale,
      status: 'PENDING' as const,
      decisionReason: null,
      termsAcceptedAt: new Date(),
      ...(user ? { userId: user.id, submittedByAccount: true } : {}),
    };
    const profile = existing
      ? await this.prisma.resellerProfile.update({ where: { id: existing.id }, data })
      : await this.prisma.resellerProfile.create({ data: { tenantId: tenant.id, ...data } });

    // Pas de nouveaux e-mails quand une demande en attente est simplement corrigée
    if (!existing || existing.status === 'REJECTED') {
      await this.mail(profile, 'reseller.received', {});
      await this.notifications.notifyAdmins(
        tenant.id,
        'admin.reseller.new',
        { reseller: profile, name: `${profile.firstName} ${profile.lastName}` },
        { url: `/admin/revendeurs/${profile.id}` },
      );
    }
    return done;
  }

  async locator(tenantId: string) {
    const s = await this.settings(tenantId);
    if (!s.enabled || !s.locatorEnabled) return [];
    const rows = await this.prisma.resellerProfile.findMany({
      where: { tenantId, status: 'APPROVED', showInLocator: true, publicCity: { not: null } },
      orderBy: [{ publicPostalCode: 'asc' }, { publicName: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.publicName || r.companyName,
      address: r.publicAddress,
      postalCode: r.publicPostalCode,
      city: r.publicCity,
      country: r.country,
      phone: r.publicPhone,
      website: r.website,
      instagram: r.instagram,
      channel: r.salesChannel,
    }));
  }

  // ─── Espace revendeur ──────────────────────────────────────────────────────

  private async myProfile(tenantId: string, userId: string): Promise<ResellerProfile | null> {
    const linked = await this.prisma.resellerProfile.findUnique({ where: { userId } });
    if (linked) return linked.tenantId === tenantId ? linked : null;
    // Demande envoyée avant la création du compte : visible seulement si l'adresse est confirmée
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.emailVerifiedAt) return null;
    return this.prisma.resellerProfile.findFirst({ where: { tenantId, userId: null, email: user.email } });
  }

  /** Profil autorisé à utiliser l'espace (validé, conditions acceptées) */
  private async requireActive(tenantId: string, userId: string) {
    const active = await this.pricing.activeProfile(tenantId, userId);
    if (!active) throw new ForbiddenException('Espace réservé aux revendeurs validés');
    return active;
  }

  async me(tenantId: string, userId: string) {
    const profile = await this.myProfile(tenantId, userId);
    if (!profile) return { profile: null };
    const s = await this.settings(tenantId);
    const [paidOrders, totals] = await Promise.all([
      this.pricing.paidOrders(tenantId, profile.id),
      this.prisma.order.aggregate({ where: { tenantId, resellerId: profile.id, paymentStatus: { in: [...PAID] }, status: { not: 'CANCELLED' } }, _sum: { totalCents: true, discountCents: true } }),
    ]);
    const { adminNotes: _notes, submittedByAccount: _by, ...visible } = profile;
    return {
      profile: visible,
      programEnabled: s.enabled,
      needsTerms: profile.status === 'APPROVED' && !profile.termsAcceptedAt,
      rules: {
        minQty: paidOrders === 0 ? s.firstOrderMinQty : s.reorderMinQty,
        firstOrder: paidOrders === 0,
        firstOrderMinQty: s.firstOrderMinQty,
        reorderMinQty: s.reorderMinQty,
        tiers: sortedTiers(s.tiers),
        allowPromoCodes: s.allowPromoCodes,
        shippingMode: s.shippingMode,
        freeShippingFromCents: s.freeShippingFromCents,
        maxPerLine: s.maxPerLine,
        locatorEnabled: s.locatorEnabled,
        termsSlug: RESELLER_TERMS_SLUG,
      },
      stats: { paidOrders, totalCents: totals._sum.totalCents ?? 0, savedCents: totals._sum.discountCents ?? 0 },
    };
  }

  async acceptTerms(tenantId: string, userId: string) {
    const profile = await this.myProfile(tenantId, userId);
    if (!profile || profile.status !== 'APPROVED') throw new ForbiddenException('Espace réservé aux revendeurs validés');
    await this.prisma.resellerProfile.update({ where: { id: profile.id }, data: { termsAcceptedAt: new Date(), userId } });
    return this.me(tenantId, userId);
  }

  async updateCompany(tenantId: string, userId: string, dto: CompanyDto) {
    const { profile } = await this.requireActive(tenantId, userId);
    const fields = company(dto);
    checkSiret(fields.country, fields.siret);
    await this.prisma.resellerProfile.update({ where: { id: profile.id }, data: fields });
    return this.me(tenantId, userId);
  }

  async updateLocator(tenantId: string, userId: string, dto: LocatorDto) {
    const { profile } = await this.requireActive(tenantId, userId);
    if (dto.showInLocator && !dto.publicCity) throw new BadRequestException('Indiquez au moins la ville affichée au public');
    await this.prisma.resellerProfile.update({
      where: { id: profile.id },
      data: {
        showInLocator: dto.showInLocator,
        publicName: dto.publicName || null,
        publicAddress: dto.publicAddress || null,
        publicPostalCode: dto.publicPostalCode || null,
        publicCity: dto.publicCity || null,
        publicPhone: dto.publicPhone || null,
        website: dto.website || null,
        instagram: dto.instagram?.replace(/^@/, '') || null,
      },
    });
    return this.me(tenantId, userId);
  }

  /** Prix vendeur de chaque déclinaison (variantId → centimes) : uniquement pour un revendeur validé, jamais dans l'API publique */
  async prices(tenantId: string, userId: string) {
    await this.requireActive(tenantId, userId);
    const rows = await this.prisma.productVariant.findMany({
      where: { tenantId, isActive: true, resellerPriceCents: { not: null } },
      select: { id: true, priceCents: true, resellerPriceCents: true },
    });
    const prices: Record<string, number> = {};
    for (const r of rows) if (r.resellerPriceCents != null && r.resellerPriceCents < r.priceCents) prices[r.id] = r.resellerPriceCents;
    return { prices };
  }

  /** Catalogue de commande rapide : prix client, prix vendeur et stock */
  async catalogue(tenantId: string, userId: string) {
    await this.requireActive(tenantId, userId);
    const products = await this.prisma.product.findMany({
      where: this.visibleProducts(tenantId),
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
      include: { images: { orderBy: { position: 'asc' }, include: { media: true } } },
    });
    const variants = await this.prisma.productVariant.findMany({
      where: { tenantId, isActive: true, productId: { in: products.map((p) => p.id) } },
      orderBy: { position: 'asc' },
      include: VARIANT_WITH_PRODUCT,
    });
    return products
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        subtitle: p.subtitle,
        badges: p.badges,
        image: presentMedia(p.images[0]?.media),
        photos: p.images.map((i) => ({ id: i.media.id, thumbUrl: presentMedia(i.media)?.thumbUrl ?? presentMedia(i.media)?.url ?? null })),
        variants: variants
          .filter((v) => v.productId === p.id)
          .map((v) => ({ id: v.id, sku: v.sku, name: v.name, volume: v.volume, priceCents: v.priceCents, resellerPriceCents: v.resellerPriceCents, available: availableStock(v) })),
      }))
      .filter((p) => p.variants.length);
  }

  /** Nouveautés programmées, visibles avant leur sortie (non commandables) */
  async preview(tenantId: string, userId: string) {
    const { settings } = await this.requireActive(tenantId, userId);
    if (!settings.previewDays) return [];
    const now = new Date();
    const products = await this.prisma.product.findMany({
      where: { tenantId, status: 'SCHEDULED', publishAt: { gt: now, lte: new Date(now.getTime() + settings.previewDays * 86_400_000) } },
      orderBy: { publishAt: 'asc' },
      include: { images: { orderBy: { position: 'asc' }, take: 1, include: { media: true } }, variants: { where: { isActive: true }, orderBy: { position: 'asc' } } },
    });
    return products.map((p) => ({
      id: p.id,
      name: p.name,
      shortDescription: p.shortDescription,
      publishAt: p.publishAt,
      image: presentMedia(p.images[0]?.media),
      priceFromCents: p.variants.length ? Math.min(...p.variants.map((v) => v.priceCents)) : null,
    }));
  }

  /** Ajoute une sélection complète au panier ; les articles indisponibles sont signalés sans bloquer le reste */
  async addToCart(tenantId: string, userId: string, dto: BulkCartDto) {
    await this.requireActive(tenantId, userId);
    const cart = await this.cart.resolve(tenantId, { userId });
    if (dto.replace) await this.cart.clear(cart.id);
    let added = 0;
    const problems: string[] = [];
    const variants = await this.prisma.productVariant.findMany({ where: { tenantId, id: { in: dto.items.map((i) => i.variantId) } }, include: { product: { select: { name: true } } } });
    for (const item of dto.items) {
      const variant = variants.find((v) => v.id === item.variantId);
      const label = variant ? `${t(variant.product.name)}${variant.volume ? ` ${variant.volume}` : ''}` : 'Article retiré du catalogue';
      try {
        const result = await this.cart.addItem(tenantId, cart, item.variantId, item.quantity);
        added++;
        if (result.capped) problems.push(`${label} : quantité limitée à ${result.quantity}`);
      } catch (e) {
        problems.push(`${label} : ${(e as Error).message}`);
      }
    }
    return { added, problems };
  }

  async orders(tenantId: string, userId: string) {
    const { profile } = await this.requireActive(tenantId, userId);
    const orders = await this.prisma.order.findMany({ where: { tenantId, userId, resellerId: profile.id }, orderBy: { createdAt: 'desc' }, take: 30, include: { items: true } });
    return orders.map((o) => ({
      id: o.id,
      number: o.number,
      status: o.status,
      paymentStatus: o.paymentStatus,
      createdAt: o.createdAt,
      totalCents: o.totalCents,
      discountCents: o.discountCents,
      itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
      lines: o.items.map((i) => ({ variantId: i.variantId, name: i.name, variantName: i.variantName, quantity: i.quantity })),
    }));
  }

  async reorder(tenantId: string, userId: string, orderId: string) {
    const { profile } = await this.requireActive(tenantId, userId);
    const order = await this.prisma.order.findFirst({ where: { id: orderId, tenantId, userId, resellerId: profile.id }, include: { items: true } });
    if (!order) throw new NotFoundException('Commande introuvable');
    const items = order.items.filter((i) => i.variantId).map((i) => ({ variantId: i.variantId as string, quantity: Math.min(i.quantity, 999) }));
    if (!items.length) throw new BadRequestException('Les articles de cette commande ne sont plus au catalogue');
    return this.addToCart(tenantId, userId, { items, replace: true });
  }

  // ─── Kit de vente ──────────────────────────────────────────────────────────

  private bestJpeg(variants: unknown, maxWidth = Infinity): StoredVariant | undefined {
    const all = (variants as StoredVariant[]) ?? [];
    const sorted = [...all].sort((a, b) => b.width - a.width);
    const jpegs = sorted.filter((v) => v.format === 'jpeg');
    const pool = jpegs.length ? jpegs : sorted;
    return pool.find((v) => v.width <= maxWidth) ?? pool[pool.length - 1];
  }

  /** Photo officielle d'un produit en ligne, en téléchargement */
  async photo(tenantId: string, userId: string, mediaId: string) {
    await this.requireActive(tenantId, userId);
    const image = await this.prisma.productImage.findFirst({
      where: { mediaId, product: this.visibleProducts(tenantId) },
      include: { media: true, product: { select: { slug: true } } },
    });
    const file = image && this.bestJpeg(image.media.variants);
    if (!image || !file) throw new NotFoundException('Photo introuvable');
    const ext = file.format === 'jpeg' ? 'jpg' : file.format;
    return { body: await this.storage.get(file.key), type: `image/${file.format}`, filename: `${image.product.slug}-${image.position + 1}.${ext}` };
  }

  /** Fiche produit PDF à remettre aux clients du revendeur (prix public conseillé) */
  async sheet(tenant: Tenant, userId: string, productId: string, locale: string) {
    await this.requireActive(tenant.id, userId);
    const product = await this.prisma.product.findFirst({
      where: { id: productId, ...this.visibleProducts(tenant.id) },
      include: { variants: { where: { isActive: true }, orderBy: { position: 'asc' } }, images: { orderBy: { position: 'asc' }, take: 1, include: { media: true } } },
    });
    if (!product) throw new NotFoundException('Produit introuvable');
    const settings = await this.tenants.getSettings(tenant.id);
    const en = locale === 'en';
    const tr = (v: unknown) => plainText(t(v as never, en ? 'en' : 'fr') ?? '');

    let picture: Buffer | null = null;
    const file = this.bestJpeg(product.images[0]?.media.variants, 900);
    if (file?.format === 'jpeg') picture = await this.storage.get(file.key).catch(() => null);

    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: tr(product.name), Author: String(settings.shop.tradeName ?? tenant.name) } });
    const chunks: Buffer[] = [];
    const finished = new Promise<Buffer>((resolve, reject) => {
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
    const primary = String(settings.theme.primary ?? '#7A1F2B');
    doc.font('Times-Roman').fontSize(14).fillColor(primary).text(String(settings.shop.tradeName ?? tenant.name).toUpperCase(), 50, 46, { characterSpacing: 3 });
    doc.font('Times-Bold').fontSize(24).fillColor('#2B1E1F').text(tr(product.name), 50, 82, { width: 495 });
    if (tr(product.subtitle)) doc.font('Helvetica').fontSize(11).fillColor('#6F5B5C').text(tr(product.subtitle), { width: 495 });
    let y = doc.y + 16;
    if (picture) {
      try {
        doc.image(picture, 50, y, { fit: [495, 250], align: 'center' });
        y += 268;
      } catch {
        // image illisible : la fiche reste utilisable sans elle
      }
    }
    doc.y = y;
    doc.x = 50;
    const block = (title: string, body: string) => {
      if (!body) return;
      doc.moveDown(0.8).font('Helvetica-Bold').fontSize(10).fillColor(primary).text(title.toUpperCase(), 50, doc.y, { width: 495 });
      doc.moveDown(0.2).font('Helvetica').fontSize(10).fillColor('#2B1E1F').text(body, { width: 495, lineGap: 2 });
    };
    block(en ? 'Description' : 'Description', tr(product.description) || tr(product.shortDescription));
    block(en ? 'Benefits' : 'Bienfaits', tr(product.benefits));
    block(en ? 'How to use' : 'Conseils d’utilisation', tr(product.usage));
    block(en ? 'Precautions' : 'Précautions', tr(product.precautions));
    block('INCI', product.inci ?? '');
    block(
      en ? 'Recommended retail price' : 'Prix public conseillé',
      product.variants.map((v) => `${[...new Set([tr(v.name), v.volume].filter(Boolean))].join(' · ') || v.sku} : ${formatMoneyPdf(v.priceCents, tenant.currency, en ? 'en' : 'fr')}`).join('\n'),
    );
    doc.end();
    return { body: await finished, type: 'application/pdf', filename: `fiche-${slugify(tr(product.name)) || product.slug}.pdf` };
  }

  // ─── Administration ────────────────────────────────────────────────────────

  async summary(tenantId: string) {
    const [groups, sales] = await Promise.all([
      this.prisma.resellerProfile.groupBy({ by: ['status'], where: { tenantId }, _count: true }),
      this.prisma.order.aggregate({ where: { tenantId, resellerId: { not: null }, paymentStatus: { in: [...PAID] }, status: { not: 'CANCELLED' } }, _sum: { totalCents: true }, _count: true }),
    ]);
    const counts = { PENDING: 0, APPROVED: 0, SUSPENDED: 0, REJECTED: 0 };
    for (const g of groups) counts[g.status] = g._count;
    return { counts, orders: sales._count, revenueCents: sales._sum.totalCents ?? 0 };
  }

  /** Données du simulateur de marge (prix de vente et coût de revient de chaque variante) */
  async margins(tenantId: string) {
    const variants = await this.prisma.productVariant.findMany({
      where: { tenantId, isActive: true, product: { status: { not: 'ARCHIVED' } } },
      orderBy: [{ product: { position: 'asc' } }, { position: 'asc' }],
      include: { product: { select: { id: true, name: true } } },
    });
    return variants.map((v) => ({ id: v.id, productId: v.product.id, productName: v.product.name, variantName: v.name, volume: v.volume, sku: v.sku, priceCents: v.priceCents, resellerPriceCents: v.resellerPriceCents, costCents: v.costCents }));
  }

  /** Enregistre les prix vendeur et coûts de revient modifiés depuis la vue d'ensemble (tout ou rien) */
  async updateMargins(tenantId: string, dto: MarginsUpdateDto) {
    const ids = [...new Set(dto.items.map((i) => i.id))];
    const variants = await this.prisma.productVariant.findMany({ where: { tenantId, id: { in: ids } } });
    const byId = new Map(variants.map((v) => [v.id, v]));
    const changes: { id: string; data: Prisma.ProductVariantUpdateInput }[] = [];
    for (const item of dto.items) {
      const v = byId.get(item.id);
      if (!v) throw new NotFoundException('Référence introuvable : rechargez la page');
      const data: Prisma.ProductVariantUpdateInput = {};
      if (item.resellerPriceCents !== undefined && item.resellerPriceCents !== v.resellerPriceCents) {
        if (item.resellerPriceCents != null && item.resellerPriceCents >= v.priceCents) {
          throw new BadRequestException(`Prix vendeur de « ${v.volume || v.sku} » : il doit être inférieur au prix client (${(v.priceCents / 100).toFixed(2).replace('.', ',')} €)`);
        }
        data.resellerPriceCents = item.resellerPriceCents;
      }
      if (item.costCents !== undefined && item.costCents !== v.costCents) data.costCents = item.costCents;
      if (Object.keys(data).length) changes.push({ id: v.id, data });
    }
    if (changes.length) await this.prisma.$transaction(changes.map((c) => this.prisma.productVariant.update({ where: { id: c.id }, data: c.data })));
    return { updated: changes.length };
  }

  async list(tenantId: string, q: ResellerQuery) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const search = q.q?.trim();
    const where: Prisma.ResellerProfileWhereInput = {
      tenantId,
      ...(q.status ? { status: q.status } : {}),
      ...(search
        ? { OR: (['companyName', 'email', 'firstName', 'lastName', 'city', 'siret'] as const).map((field) => ({ [field]: { contains: search, mode: 'insensitive' } })) }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.resellerProfile.findMany({ where, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], skip, take }),
      this.prisma.resellerProfile.count({ where }),
    ]);
    const sales = await this.prisma.order.groupBy({
      by: ['resellerId'],
      where: { tenantId, resellerId: { in: rows.map((r) => r.id) }, paymentStatus: { in: [...PAID] }, status: { not: 'CANCELLED' } },
      _sum: { totalCents: true },
      _count: true,
    });
    return paged(
      rows.map((r) => {
        const s = sales.find((x) => x.resellerId === r.id);
        return { ...r, orderCount: s?._count ?? 0, revenueCents: s?._sum.totalCents ?? 0 };
      }),
      total,
      page,
      pageSize,
    );
  }

  private async find(tenantId: string, id: string) {
    const profile = await this.prisma.resellerProfile.findFirst({ where: { id, tenantId } });
    if (!profile) throw new NotFoundException('Revendeur introuvable');
    return profile;
  }

  async detail(tenantId: string, id: string) {
    const profile = await this.find(tenantId, id);
    const [account, orders, totals, emails] = await Promise.all([
      this.prisma.user.findFirst({ where: profile.userId ? { id: profile.userId } : { tenantId, email: profile.email, deletedAt: null } }),
      this.prisma.order.findMany({ where: { tenantId, resellerId: id }, orderBy: { createdAt: 'desc' }, take: 10 }),
      this.prisma.order.aggregate({ where: { tenantId, resellerId: id, paymentStatus: { in: [...PAID] }, status: { not: 'CANCELLED' } }, _sum: { totalCents: true }, _count: true }),
      this.prisma.emailLog.findMany({ where: { tenantId, to: { equals: profile.email, mode: 'insensitive' }, templateKey: { startsWith: 'reseller.' } }, orderBy: { createdAt: 'desc' }, take: 8 }),
    ]);
    return {
      ...profile,
      emails: emails.map((e) => ({ id: e.id, templateKey: e.templateKey, subject: e.subject, status: e.status, error: e.error, createdAt: e.createdAt })),
      account: account
        ? { id: account.id, email: account.email, role: account.role, hasPassword: !!(account.passwordHash || account.googleId || account.appleId), emailVerified: !!account.emailVerifiedAt, createdAt: account.createdAt, linked: account.id === profile.userId }
        : null,
      orderCount: totals._count,
      revenueCents: totals._sum.totalCents ?? 0,
      orders: orders.map((o) => ({ id: o.id, number: o.number, status: o.status, paymentStatus: o.paymentStatus, totalCents: o.totalCents, createdAt: o.createdAt })),
    };
  }

  async create(tenant: Tenant, dto: AdminCreateDto) {
    const exists = await this.prisma.resellerProfile.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email: dto.email } } });
    if (exists) throw new ConflictException('Une fiche revendeur existe déjà avec cette adresse e-mail');
    const account = await this.prisma.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email: dto.email } } });
    if (account && account.role !== 'CUSTOMER') throw new ConflictException('Cette adresse appartient à un membre de l’équipe');
    const profile = await this.prisma.resellerProfile.create({
      data: {
        tenantId: tenant.id,
        ...company(dto),
        email: dto.email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        salesChannel: dto.salesChannel ?? 'OTHER',
        locale: dto.locale ?? tenant.defaultLocale,
        adminNotes: dto.adminNotes || null,
      },
    });
    if (dto.approve) await this.approve(tenant.id, profile.id);
    return this.detail(tenant.id, profile.id);
  }

  async update(tenantId: string, id: string, dto: AdminUpdateDto) {
    await this.find(tenantId, id);
    await this.prisma.resellerProfile.update({
      where: { id },
      data: {
        ...company(dto),
        firstName: dto.firstName,
        lastName: dto.lastName,
        ...(dto.salesChannel ? { salesChannel: dto.salesChannel } : {}),
        volumeEstimate: dto.volumeEstimate || null,
        adminNotes: dto.adminNotes || null,
        ...(dto.showInLocator === undefined ? {} : { showInLocator: dto.showInLocator }),
      },
    });
    return this.detail(tenantId, id);
  }

  async approve(tenantId: string, id: string) {
    const profile = await this.find(tenantId, id);
    if (profile.status === 'APPROVED') throw new ConflictException('Ce revendeur est déjà validé');

    let user = profile.userId
      ? await this.prisma.user.findUnique({ where: { id: profile.userId } })
      : await this.prisma.user.findUnique({ where: { tenantId_email: { tenantId, email: profile.email } } });
    if (user && user.role !== 'CUSTOMER') throw new ConflictException('Cette adresse appartient à un membre de l’équipe');
    if (user?.deletedAt) throw new ConflictException('Ce compte client a été supprimé : demandez une nouvelle demande avec une autre adresse');
    user ??= await this.prisma.user.create({
      data: { tenantId, email: profile.email, role: 'CUSTOMER', firstName: profile.firstName, lastName: profile.lastName, phone: profile.phone, locale: profile.locale },
    });

    // Compte à l'adresse non confirmée et demande faite sans être connecté : quelqu'un d'autre a pu créer ce compte.
    // Seule la personne qui reçoit les e-mails de cette adresse doit pouvoir l'utiliser.
    const untrusted = !user.emailVerifiedAt && !profile.submittedByAccount;
    if (untrusted && (user.passwordHash || user.googleId || user.appleId)) {
      await this.prisma.$transaction([
        this.prisma.session.deleteMany({ where: { userId: user.id } }),
        this.prisma.passkey.deleteMany({ where: { userId: user.id } }),
        this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: null } }),
      ]);
      user = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    }

    const approved = await this.prisma.resellerProfile.update({
      where: { id },
      data: { status: 'APPROVED', approvedAt: new Date(), userId: user.id, decisionReason: null },
    });
    const mail = await this.sendAccess(approved, user);
    return { ...(await this.detail(tenantId, id)), mail };
  }

  /** E-mail de validation : lien pour choisir son mot de passe si le compte n'en a pas, sinon lien vers l'espace */
  private async sendAccess(profile: ResellerProfile, user: User): Promise<MailStatus> {
    try {
      const { link, needsPassword } = await this.accessLink(profile, user);
      return await this.mail(profile, 'reseller.approved', { link, needsPassword });
    } catch (e) {
      // La validation reste enregistrée : on remonte l'échec à l'administratrice plutôt que d'annuler
      return { queued: false, sent: false, error: (e as Error).message };
    }
  }

  private async accessLink(profile: ResellerProfile, user: User) {
    const needsPassword = !user.passwordHash && !user.googleId && !user.appleId;
    const link = needsPassword
      ? await this.auth.passwordLink(user, '/compte/reinitialiser', 72, '&invite=1&reseller=1')
      : await this.tenants.webUrl(profile.tenantId, '/compte/revendeur');
    return { link, needsPassword };
  }

  /** Lien d'accès à copier et transmettre soi-même (WhatsApp, SMS…) si l'e-mail n'arrive pas */
  async accessLinkFor(tenantId: string, id: string) {
    const profile = await this.find(tenantId, id);
    const user = profile.userId ? await this.prisma.user.findUnique({ where: { id: profile.userId } }) : null;
    if (profile.status !== 'APPROVED' || !user) throw new BadRequestException('Validez d’abord ce revendeur');
    const { link, needsPassword } = await this.accessLink(profile, user);
    return { link, needsPassword, validHours: needsPassword ? 72 : null };
  }

  async resendAccess(tenantId: string, id: string) {
    const profile = await this.find(tenantId, id);
    const user = profile.userId ? await this.prisma.user.findUnique({ where: { id: profile.userId } }) : null;
    if (profile.status !== 'APPROVED' || !user) throw new BadRequestException('Validez d’abord ce revendeur');
    const mail = await this.sendAccess(profile, user);
    return { sent: mail.queued || !!mail.sent, mail };
  }

  async reject(tenantId: string, id: string, reason?: string) {
    const profile = await this.find(tenantId, id);
    if (profile.status !== 'PENDING') throw new ConflictException('Seule une demande en attente peut être refusée');
    const updated = await this.prisma.resellerProfile.update({ where: { id }, data: { status: 'REJECTED', decisionReason: reason || null } });
    await this.mail(updated, 'reseller.rejected', { reason });
    return this.detail(tenantId, id);
  }

  async suspend(tenantId: string, id: string, reason?: string) {
    const profile = await this.find(tenantId, id);
    if (profile.status !== 'APPROVED') throw new ConflictException('Seul un revendeur validé peut être suspendu');
    const updated = await this.prisma.resellerProfile.update({ where: { id }, data: { status: 'SUSPENDED', decisionReason: reason || null } });
    await this.mail(updated, 'reseller.suspended', { reason });
    return this.detail(tenantId, id);
  }

  async reactivate(tenantId: string, id: string) {
    const profile = await this.find(tenantId, id);
    if (profile.status !== 'SUSPENDED') throw new ConflictException('Ce revendeur n’est pas suspendu');
    await this.prisma.resellerProfile.update({ where: { id }, data: { status: 'APPROVED', decisionReason: null } });
    return this.detail(tenantId, id);
  }

  /** Suppression d'une fiche (les commandes et factures gardent leur photo des conditions) */
  async remove(tenantId: string, id: string) {
    const profile = await this.find(tenantId, id);
    if (profile.status === 'APPROVED') throw new ConflictException('Suspendez ce revendeur avant de supprimer sa fiche');
    await this.prisma.resellerProfile.delete({ where: { id } });
    return { deleted: true };
  }

  private async mail(profile: ResellerProfile, key: string, data: Record<string, unknown>): Promise<MailStatus> {
    const webUrl = await this.tenants.webUrl(profile.tenantId, '/devenir-revendeur');
    return this.notifications.notify(
      profile.tenantId,
      key,
      { userId: profile.userId ?? undefined, email: profile.email, locale: profile.locale, name: profile.firstName },
      { customer: profile, reseller: profile, programUrl: webUrl, ...data },
      { category: 'account', push: false, direct: true },
    );
  }
}
