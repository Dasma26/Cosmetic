import { publicSocials } from '../../common/utils/socials';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Tenant } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paged, paginate, randomToken, slugify, t, missingLocales } from '../../common/utils';
import { frDate, type ExportSpec } from '../../common/utils/export-file';
import { ProductsService } from '../catalog/products.service';
import { presentMedia } from '../media/media.presenter';
import { NotificationsService } from '../notifications/notifications.service';
import { ServicesService } from '../booking/services.service';
import { TenantsService } from '../tenants/tenants.service';
import type { BannerDto, ContactDto, ContactQuery, FaqDto, GalleryItemDto, MenuDto, PageDto, PageQuery, SubscriberQuery } from './content.dto';
import { BLOCK_TYPES } from './content.dto';

type Block = { id: string; type: string; visible: boolean; data: Record<string, any> };

/** Pages protégées : on peut les modifier mais pas les supprimer */
const PROTECTED_SLUGS = new Set(['accueil', 'a-propos', 'contact', 'faq', 'mentions-legales', 'cgv', 'conditions-rendez-vous', 'confidentialite', 'cookies', 'livraison-retours', 'conditions-revendeur']);

/** Retire les champs SEO vides à l'enregistrement : {} ou { fr: '' } ne remplacent jamais le titre par défaut */
function compactSeo(seo: Record<string, unknown> | undefined | null): Record<string, unknown> {
  if (!seo || typeof seo !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(seo)) {
    if (typeof value === 'string') {
      if (value.trim()) out[key] = value.trim();
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      const filled = Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([, v]) => typeof v === 'string' && v.trim()));
      if (Object.keys(filled).length) out[key] = filled;
    }
  }
  return out;
}

/** SEO renvoyé au site / à l'application : titre et description en texte, sinon absents */
function publicSeo(seo: unknown): { title?: string; description?: string } | null {
  if (!seo || typeof seo !== 'object') return null;
  const s = seo as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  const out = { ...(text(s.title) ? { title: text(s.title) } : {}), ...(text(s.description) ? { description: text(s.description) } : {}) };
  return Object.keys(out).length ? out : null;
}

@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly tenants: TenantsService,
    private readonly products: ProductsService,
    private readonly services: ServicesService,
    private readonly notifications: NotificationsService,
  ) {}

  // ═════════════════════════ Utilitaires de langue ═════════════════════════

  /**
   * Remplace récursivement les champs { fr, en } par le texte de la langue demandée
   * (repli sur le français). Les textes sont ainsi prêts à afficher côté site et mobile.
   */
  localize<T>(value: T, locale: string, locales: string[]): T {
    const walk = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object' && !(v instanceof Date)) {
        const entries = Object.entries(v as Record<string, unknown>);
        if (entries.length && entries.every(([k, x]) => locales.includes(k) && typeof x === 'string')) return t(v, locale);
        return Object.fromEntries(entries.map(([k, x]) => [k, walk(x)]));
      }
      return v;
    };
    return walk(value) as T;
  }

  private publishedWhere(tenantId: string): Prisma.PageWhereInput {
    return { tenantId, OR: [{ status: 'PUBLISHED' }, { status: 'SCHEDULED', publishedAt: { lte: new Date() } }] };
  }

  // ═════════════════════════ Configuration publique ═════════════════════════

  /**
   * Tout ce dont le site et l'application mobile ont besoin au démarrage :
   * identité, logo, thème clair/sombre, langues, modules actifs, coordonnées, menus, bandeau d'annonce, réglages de commande/réservation.
   */
  async siteConfig(tenant: Tenant, locale: string) {
    const s = await this.tenants.getSettings(tenant.id);
    const now = new Date();
    const [menus, banner, hours] = await Promise.all([
      this.prisma.menu.findMany({ where: { tenantId: tenant.id } }),
      this.prisma.banner.findFirst({
        where: { tenantId: tenant.id, isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] },
        orderBy: { position: 'asc' },
      }),
      // Horaires d'ouverture publiés (Google, page du salon) : ce sont les plages de rendez-vous réglées dans l'admin
      this.prisma.availabilityRule.findMany({ where: { tenantId: tenant.id }, orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }], select: { weekday: true, startTime: true, endTime: true } }),
    ]);
    const shop = s.shop;
    const out = {
      tenant: { slug: tenant.slug, name: tenant.name, currency: tenant.currency, timezone: tenant.timezone, defaultLocale: tenant.defaultLocale, locales: tenant.locales, modules: tenant.modules },
      locale,
      branding: s.branding,
      theme: s.theme,
      shop: {
        name: shop.tradeName ?? tenant.name,
        email: shop.email ?? null,
        phone: shop.phone ?? null,
        address: shop.address ?? null,
        socials: publicSocials(shop.socials),
        returnPolicyDays: shop.returnPolicyDays ?? 14,
      },
      checkout: {
        freeShippingThresholdCents: s.checkout.freeShippingThresholdCents,
        guestCheckout: (s.checkout as Record<string, any>).guestCheckout ?? true,
        minOrderCents: (s.checkout as Record<string, any>).minOrderCents ?? 0,
      },
      booking: { location: s.booking.location, cancelNoticeHours: s.booking.cancelNoticeHours, minNoticeHours: s.booking.minNoticeHours, maxHorizonDays: s.booking.maxHorizonDays, requireAccount: s.booking.requireAccount, hours },
      vacation: s.vacation.enabled ? { enabled: true, message: s.vacation.message ?? null, until: s.vacation.until ?? null } : { enabled: false },
      reseller: { enabled: s.reseller.enabled, locator: s.reseller.enabled && s.reseller.locatorEnabled },
      banner: banner ? { id: banner.id, text: banner.text, link: banner.link } : null,
      menus: Object.fromEntries(menus.map((m) => [m.key, m.items])),
      seo: s.seo,
      pushPublicKey: this.config.get<string>('VAPID_PUBLIC_KEY') ?? null,
      googleClientId: this.config.get<string>('GOOGLE_CLIENT_ID') ?? null,
      // Le premier identifiant est le Services ID du site (les suivants servent à une éventuelle application iOS)
      appleClientId: (this.config.get<string>('APPLE_CLIENT_ID') ?? '').split(',')[0]?.trim() || null,
      stripePublishableKey: this.config.get<string>('STRIPE_PUBLISHABLE_KEY') ?? null,
    };
    return this.localize(out, locale, tenant.locales);
  }

  // ═════════════════════════ Pages (public) ═════════════════════════

  async page(tenant: Tenant, slug: string, locale: string) {
    const page = await this.prisma.page.findFirst({ where: { ...this.publishedWhere(tenant.id), slug } });
    if (!page) throw new NotFoundException('Page introuvable');
    return this.presentPage(tenant, page, locale);
  }

  async home(tenant: Tenant, locale: string) {
    const page = await this.prisma.page.findFirst({ where: { ...this.publishedWhere(tenant.id), type: 'HOME' } });
    if (!page) throw new NotFoundException('Page d’accueil introuvable');
    return this.presentPage(tenant, page, locale);
  }

  private async presentPage(tenant: Tenant, page: Prisma.PageGetPayload<object>, locale: string) {
    const blocks = await this.hydrateBlocks(tenant, ((page.blocks as unknown as Block[]) ?? []).filter((b) => b.visible), locale);
    const out = this.localize({ id: page.id, slug: page.slug, type: page.type, title: page.title, seo: page.seo, blocks, updatedAt: page.updatedAt }, locale, tenant.locales);
    // SEO public : uniquement des textes non vides (un champ multilingue vide {} faisait planter le site)
    return { ...out, seo: publicSeo(out.seo) };
  }

  /** Enrichit les blocs dynamiques : produits, prestations, galerie, FAQ, avis, médias */
  private async hydrateBlocks(tenant: Tenant, blocks: Block[], locale: string): Promise<Block[]> {
    const mediaIds = new Set<string>();
    const collect = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(collect);
      else if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          if (k === 'mediaId' && typeof x === 'string') mediaIds.add(x);
          else collect(x);
        }
      }
    };
    collect(blocks);
    const medias = mediaIds.size ? await this.prisma.media.findMany({ where: { id: { in: [...mediaIds] }, tenantId: tenant.id } }) : [];
    const mediaMap = new Map(medias.map((m) => [m.id, presentMedia(m)]));
    const attach = (v: any): any => {
      if (Array.isArray(v)) return v.map(attach);
      if (v && typeof v === 'object') {
        const copy: Record<string, unknown> = {};
        for (const [k, x] of Object.entries(v)) copy[k] = attach(x);
        if (typeof copy.mediaId === 'string') copy.media = mediaMap.get(copy.mediaId) ?? null;
        return copy;
      }
      return v;
    };

    const result: Block[] = [];
    for (const raw of blocks) {
      const block: Block = { ...raw, data: attach(raw.data ?? {}) };
      const d = block.data;
      try {
        if (block.type === 'collection' && this.tenants.isModuleEnabled(tenant, 'shop')) {
          const limit = Math.min(Number(d.limit) || 6, 24);
          const source = String(d.source ?? 'featured');
          const q: Record<string, unknown> = { pageSize: limit, page: 1 };
          if (source === 'featured') Object.assign(q, { featured: true, sort: 'position' });
          else if (source === 'newest') q.sort = 'newest';
          else if (source === 'bestsellers') q.sort = 'bestsellers';
          else if (source === 'category' && d.category) Object.assign(q, { category: String(d.category), sort: 'position' });
          const list = await this.products.listPublic(tenant.id, q as never);
          d.products = list.items;
        } else if (block.type === 'services' && this.tenants.isModuleEnabled(tenant, 'booking')) {
          d.services = await this.services.listPublic(tenant.id);
        } else if (block.type === 'gallery') {
          d.items = await this.gallery(tenant, { limit: Number(d.limit) || 12, serviceId: d.serviceId });
        } else if (block.type === 'faq') {
          d.items = await this.faqs(tenant, d.category as string | undefined);
        } else if (block.type === 'testimonials' && this.tenants.isModuleEnabled(tenant, 'reviews')) {
          d.items = await this.testimonials(tenant, Number(d.limit) || 6);
        }
      } catch {
        // un bloc dynamique en échec ne doit jamais casser la page entière
      }
      result.push(block);
    }
    void locale;
    return result;
  }

  async faqs(tenant: Tenant, category?: string) {
    return this.prisma.faq.findMany({ where: { tenantId: tenant.id, isActive: true, ...(category ? { category } : {}) }, orderBy: [{ category: 'asc' }, { position: 'asc' }], select: { id: true, category: true, question: true, answer: true } });
  }

  async gallery(tenant: Tenant, q: { serviceId?: string; limit?: number }) {
    const rows = await this.prisma.galleryItem.findMany({
      where: { tenantId: tenant.id, isActive: true, ...(q.serviceId ? { serviceId: q.serviceId } : {}), media: { status: 'READY' } },
      include: { media: true, service: { select: { id: true, slug: true, name: true } } },
      orderBy: { position: 'asc' },
      take: Math.min(q.limit ?? 60, 100),
    });
    return rows.map((g) => ({ id: g.id, caption: g.caption, frame: g.frame, service: g.service, media: { ...presentMedia(g.media), frame: g.frame } }));
  }

  private async testimonials(tenant: Tenant, limit: number) {
    const rows = await this.prisma.review.findMany({
      where: { tenantId: tenant.id, status: 'APPROVED', rating: { gte: 4 } },
      include: { user: { select: { firstName: true, lastName: true } }, product: { select: { name: true, slug: true } } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 20),
    });
    return rows.map((r) => ({ id: r.id, rating: r.rating, title: r.title, body: r.body, verifiedPurchase: r.verifiedPurchase, author: `${r.user.firstName ?? ''} ${(r.user.lastName ?? '').slice(0, 1)}.`.trim(), product: r.product }));
  }

  /** Liste des URL publiques pour sitemap.xml / mobile deep-links */
  async sitemap(tenant: Tenant) {
    const [pages, products, categories, services] = await Promise.all([
      this.prisma.page.findMany({ where: this.publishedWhere(tenant.id), select: { slug: true, type: true, updatedAt: true } }),
      this.prisma.product.findMany({ where: this.products.visibleWhere(tenant.id), select: { slug: true, updatedAt: true } }),
      this.prisma.category.findMany({ where: { tenantId: tenant.id, isActive: true }, select: { slug: true, updatedAt: true } }),
      this.prisma.service.findMany({ where: { tenantId: tenant.id, isActive: true }, select: { slug: true, updatedAt: true } }),
    ]);
    const base = await this.tenants.webUrl(tenant.id);
    const { reseller } = await this.tenants.getSettings(tenant.id);
    const entries = [
      ...(reseller.enabled ? [{ path: '/devenir-revendeur', updatedAt: new Date() }] : []),
      ...(reseller.enabled && reseller.locatorEnabled ? [{ path: '/ou-nous-trouver', updatedAt: new Date() }] : []),
      { path: '/', updatedAt: new Date() },
      ...pages.filter((p) => p.type !== 'HOME').map((p) => ({ path: `/${p.slug}`, updatedAt: p.updatedAt })),
      ...(this.tenants.isModuleEnabled(tenant, 'shop') ? [{ path: '/boutique', updatedAt: new Date() }, ...categories.map((c) => ({ path: `/boutique/categorie/${c.slug}`, updatedAt: c.updatedAt })), ...products.map((p) => ({ path: `/boutique/${p.slug}`, updatedAt: p.updatedAt }))] : []),
      ...(this.tenants.isModuleEnabled(tenant, 'booking') ? [{ path: '/rendez-vous', updatedAt: new Date() }, ...services.map((s) => ({ path: `/rendez-vous?service=${s.slug}`, updatedAt: s.updatedAt }))] : []),
    ];
    return { baseUrl: base, entries };
  }

  // ═════════════════════════ Contact ═════════════════════════

  async submitContact(tenant: Tenant, dto: ContactDto) {
    if (dto.website) return { sent: true }; // robot : on fait semblant
    const message = await this.prisma.contactMessage.create({
      data: { tenantId: tenant.id, name: dto.name.trim(), email: dto.email.toLowerCase(), phone: dto.phone?.trim(), subject: dto.subject?.trim(), message: dto.message.trim() },
    });
    await this.notifications.notifyAdmins(
      tenant.id,
      'admin.contact.new',
      { name: message.name, email: message.email, phone: message.phone, subject: message.subject ?? '', message: message.message, adminUrl: await this.tenants.webUrl(tenant.id, `/admin/messages?id=${message.id}`) },
      { url: `/admin/messages?id=${message.id}` },
    );
    return { sent: true };
  }

  async listContacts(tenantId: string, q: ContactQuery) {
    const p = paginate(q.page, q.pageSize ?? 30);
    const where: Prisma.ContactMessageWhereInput = {
      tenantId,
      ...(q.status ? { status: q.status as 'NEW' | 'READ' | 'ARCHIVED' } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { message: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const [items, total, unread] = await Promise.all([
      this.prisma.contactMessage.findMany({ where, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.contactMessage.count({ where }),
      this.prisma.contactMessage.count({ where: { tenantId, status: 'NEW' } }),
    ]);
    return { ...paged(items, total, p.page, p.pageSize), unread };
  }

  async setContactStatus(tenantId: string, id: string, status: 'NEW' | 'READ' | 'ARCHIVED') {
    const res = await this.prisma.contactMessage.updateMany({ where: { id, tenantId }, data: { status } });
    if (!res.count) throw new NotFoundException('Message introuvable');
    return { ok: true };
  }

  async removeContact(tenantId: string, id: string) {
    await this.prisma.contactMessage.deleteMany({ where: { id, tenantId } });
    return { deleted: true };
  }

  // ═════════════════════════ Newsletter ═════════════════════════

  /** Double opt-in : un e-mail de confirmation est envoyé, l'inscription n'est active qu'après clic */
  async subscribe(tenant: Tenant, email: string, locale?: string, honeypot?: string) {
    if (honeypot) return { pending: true };
    if (!this.tenants.isModuleEnabled(tenant, 'newsletter')) throw new BadRequestException('Newsletter indisponible');
    const clean = email.trim().toLowerCase();
    const lang = locale && tenant.locales.includes(locale) ? locale : tenant.defaultLocale;
    const existing = await this.prisma.newsletterSubscriber.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email: clean } } });
    if (existing?.status === 'SUBSCRIBED') return { alreadySubscribed: true };
    const sub = existing
      ? await this.prisma.newsletterSubscriber.update({ where: { id: existing.id }, data: { status: 'PENDING', locale: lang, token: randomToken(24) } })
      : await this.prisma.newsletterSubscriber.create({ data: { tenantId: tenant.id, email: clean, locale: lang, token: randomToken(24) } });
    const link = `${this.config.get<string>('API_URL')}/site/newsletter/confirm?token=${sub.token}`;
    await this.notifications.notify(tenant.id, 'newsletter.confirm', { email: clean, locale: lang }, { link }, { category: 'account', push: false });
    return { pending: true };
  }

  /** Retourne l'URL du site vers laquelle rediriger la personne */
  async confirmSubscription(token: string) {
    const sub = await this.prisma.newsletterSubscriber.findUnique({ where: { token } });
    if (!sub) throw new NotFoundException('Lien invalide ou expiré');
    if (sub.status !== 'SUBSCRIBED') await this.prisma.newsletterSubscriber.update({ where: { id: sub.id }, data: { status: 'SUBSCRIBED', confirmedAt: new Date() } });
    return this.tenants.webUrl(sub.tenantId, '/newsletter/merci');
  }

  async unsubscribe(token: string) {
    const sub = await this.prisma.newsletterSubscriber.findUnique({ where: { token } });
    if (!sub) throw new NotFoundException('Lien invalide');
    await this.prisma.newsletterSubscriber.update({ where: { id: sub.id }, data: { status: 'UNSUBSCRIBED' } });
    return this.tenants.webUrl(sub.tenantId, '/newsletter/desinscription');
  }

  async listSubscribers(tenantId: string, q: SubscriberQuery) {
    const p = paginate(q.page, q.pageSize ?? 50);
    const where: Prisma.NewsletterSubscriberWhereInput = {
      tenantId,
      ...(q.status ? { status: q.status as 'PENDING' | 'SUBSCRIBED' | 'UNSUBSCRIBED' } : {}),
      ...(q.q ? { email: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [items, total, counts] = await Promise.all([
      this.prisma.newsletterSubscriber.findMany({ where, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.take, select: { id: true, email: true, locale: true, status: true, confirmedAt: true, createdAt: true } }),
      this.prisma.newsletterSubscriber.count({ where }),
      this.prisma.newsletterSubscriber.groupBy({ by: ['status'], where: { tenantId }, _count: { _all: true } }),
    ]);
    return { ...paged(items, total, p.page, p.pageSize), counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) };
  }

  async exportSubscribers(tenantId: string): Promise<ExportSpec> {
    const found = await this.prisma.newsletterSubscriber.findMany({ where: { tenantId, status: 'SUBSCRIBED' }, orderBy: { createdAt: 'asc' } });
    const rows = found.map((r) => ({ email: r.email, langue: r.locale, confirme_le: r.confirmedAt?.toISOString() ?? '' }));
    return {
      rows,
      pdf: {
        title: 'Abonnées à la newsletter',
        subtitle: 'Inscriptions confirmées',
        summary: [
          { label: 'Abonnées', value: String(rows.length) },
          { label: 'En français', value: String(rows.filter((r) => r.langue === 'fr').length) },
          { label: 'En anglais', value: String(rows.filter((r) => r.langue === 'en').length) },
        ],
        columns: [
          { key: 'email', label: 'E-mail', w: 4 },
          { key: 'langue', label: 'Langue', w: 1, align: 'center', fmt: (v) => String(v ?? '').toUpperCase() },
          { key: 'confirme_le', label: 'Confirmée le', w: 1.5, align: 'right', fmt: (v) => frDate(v) },
        ],
      },
    };
  }

  async removeSubscriber(tenantId: string, id: string) {
    await this.prisma.newsletterSubscriber.deleteMany({ where: { id, tenantId } });
    return { deleted: true };
  }

  // ═════════════════════════ Admin : pages ═════════════════════════

  async listPages(tenant: Tenant, q: PageQuery) {
    const p = paginate(q.page, q.pageSize ?? 50);
    const where: Prisma.PageWhereInput = {
      tenantId: tenant.id,
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.q ? { slug: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([this.prisma.page.findMany({ where, orderBy: [{ type: 'asc' }, { slug: 'asc' }], skip: p.skip, take: p.take }), this.prisma.page.count({ where })]);
    return paged(
      rows.map((r) => ({ id: r.id, slug: r.slug, type: r.type, title: r.title, status: r.status, publishedAt: r.publishedAt, updatedAt: r.updatedAt, protected: PROTECTED_SLUGS.has(r.slug), missingTranslations: missingLocales(r.title, tenant.locales) })),
      total,
      p.page,
      p.pageSize,
    );
  }

  async getPage(tenantId: string, id: string) {
    const page = await this.prisma.page.findFirst({ where: { id, tenantId } });
    if (!page) throw new NotFoundException('Page introuvable');
    return { ...page, protected: PROTECTED_SLUGS.has(page.slug), blockTypes: BLOCK_TYPES };
  }

  async createPage(tenant: Tenant, dto: PageDto) {
    const slug = await this.uniquePageSlug(tenant.id, dto.slug ?? slugify(t(dto.title)));
    this.assertBlocks(dto.blocks);
    return this.prisma.page.create({
      data: {
        tenantId: tenant.id,
        slug,
        type: dto.type ?? 'CUSTOM',
        title: dto.title,
        blocks: (dto.blocks ?? []) as unknown as Prisma.InputJsonValue,
        seo: compactSeo(dto.seo) as Prisma.InputJsonValue,
        status: dto.status ?? 'DRAFT',
        publishedAt: this.publishDate(dto),
      },
    });
  }

  async updatePage(tenantId: string, id: string, dto: Partial<PageDto>) {
    const existing = await this.prisma.page.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Page introuvable');
    if (dto.blocks) this.assertBlocks(dto.blocks);
    // Les pages système gardent leur adresse (liens du menu, e-mails…)
    const slug = dto.slug && dto.slug !== existing.slug && !PROTECTED_SLUGS.has(existing.slug) ? await this.uniquePageSlug(tenantId, dto.slug, id) : undefined;
    return this.prisma.page.update({
      where: { id },
      data: {
        ...(slug ? { slug } : {}),
        ...(dto.title ? { title: dto.title } : {}),
        ...(dto.blocks ? { blocks: dto.blocks as unknown as Prisma.InputJsonValue } : {}),
        ...(dto.seo ? { seo: compactSeo(dto.seo) as Prisma.InputJsonValue } : {}),
        ...(dto.status ? { status: dto.status, publishedAt: this.publishDate({ ...dto, status: dto.status }, existing.publishedAt) } : {}),
      },
    });
  }

  async removePage(tenantId: string, id: string) {
    const page = await this.prisma.page.findFirst({ where: { id, tenantId } });
    if (!page) throw new NotFoundException('Page introuvable');
    if (PROTECTED_SLUGS.has(page.slug) || page.type === 'HOME') throw new ConflictException('Cette page système ne peut pas être supprimée (vous pouvez la dépublier ou la modifier)');
    await this.prisma.page.delete({ where: { id } });
    return { deleted: true };
  }

  private publishDate(dto: Pick<PageDto, 'status' | 'publishedAt'>, previous?: Date | null) {
    if (dto.status === 'SCHEDULED') return dto.publishedAt ? new Date(dto.publishedAt) : new Date(Date.now() + 3_600_000);
    if (dto.status === 'PUBLISHED') return previous ?? new Date();
    return previous ?? null;
  }

  private assertBlocks(blocks?: { id: string }[]) {
    if (!blocks) return;
    const ids = blocks.map((b) => b.id);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Chaque bloc doit avoir un identifiant unique');
  }

  private async uniquePageSlug(tenantId: string, wanted: string, ignoreId?: string) {
    const base = slugify(wanted) || 'page';
    let slug = base;
    for (let i = 2; ; i++) {
      const hit = await this.prisma.page.findFirst({ where: { tenantId, slug, ...(ignoreId ? { NOT: { id: ignoreId } } : {}) }, select: { id: true } });
      if (!hit) return slug;
      slug = `${base}-${i}`;
    }
  }

  // ═════════════════════════ Admin : menus ═════════════════════════

  async getMenus(tenantId: string) {
    const rows = await this.prisma.menu.findMany({ where: { tenantId } });
    return Object.fromEntries(rows.map((m) => [m.key, m.items]));
  }

  async setMenu(tenantId: string, key: string, dto: MenuDto) {
    if (!['header', 'footer', 'footer-legal'].includes(key)) throw new BadRequestException('Menu inconnu');
    const menu = await this.prisma.menu.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: { tenantId, key, items: dto.items as unknown as Prisma.InputJsonValue },
      update: { items: dto.items as unknown as Prisma.InputJsonValue },
    });
    return menu;
  }

  // ═════════════════════════ Admin : FAQ ═════════════════════════

  listFaqs(tenantId: string) {
    return this.prisma.faq.findMany({ where: { tenantId }, orderBy: [{ category: 'asc' }, { position: 'asc' }] });
  }

  createFaq(tenantId: string, dto: FaqDto) {
    return this.prisma.faq.create({ data: { tenantId, category: dto.category ?? 'general', question: dto.question, answer: dto.answer, position: dto.position ?? 0, isActive: dto.isActive ?? true } });
  }

  async updateFaq(tenantId: string, id: string, dto: Partial<FaqDto>) {
    const res = await this.prisma.faq.updateMany({ where: { id, tenantId }, data: { ...dto } });
    if (!res.count) throw new NotFoundException('Question introuvable');
    return this.prisma.faq.findUniqueOrThrow({ where: { id } });
  }

  async removeFaq(tenantId: string, id: string) {
    await this.prisma.faq.deleteMany({ where: { id, tenantId } });
    return { deleted: true };
  }

  async reorderFaqs(tenantId: string, ids: string[]) {
    await this.prisma.$transaction(ids.map((id, position) => this.prisma.faq.updateMany({ where: { id, tenantId }, data: { position } })));
    return this.listFaqs(tenantId);
  }

  // ═════════════════════════ Admin : bandeaux ═════════════════════════

  listBanners(tenantId: string) {
    return this.prisma.banner.findMany({ where: { tenantId }, orderBy: { position: 'asc' } });
  }

  createBanner(tenantId: string, dto: BannerDto) {
    return this.prisma.banner.create({ data: { tenantId, text: dto.text, link: dto.link, isActive: dto.isActive ?? true, startsAt: dto.startsAt ? new Date(dto.startsAt) : null, endsAt: dto.endsAt ? new Date(dto.endsAt) : null, position: dto.position ?? 0 } });
  }

  async updateBanner(tenantId: string, id: string, dto: Partial<BannerDto>) {
    const { startsAt, endsAt, ...rest } = dto;
    const res = await this.prisma.banner.updateMany({
      where: { id, tenantId },
      data: { ...rest, ...(startsAt !== undefined ? { startsAt: startsAt ? new Date(startsAt) : null } : {}), ...(endsAt !== undefined ? { endsAt: endsAt ? new Date(endsAt) : null } : {}) },
    });
    if (!res.count) throw new NotFoundException('Bandeau introuvable');
    return this.prisma.banner.findUniqueOrThrow({ where: { id } });
  }

  async removeBanner(tenantId: string, id: string) {
    await this.prisma.banner.deleteMany({ where: { id, tenantId } });
    return { deleted: true };
  }

  // ═════════════════════════ Admin : galerie ═════════════════════════

  async adminGallery(tenantId: string) {
    const rows = await this.prisma.galleryItem.findMany({ where: { tenantId }, include: { media: true, service: { select: { id: true, name: true } } }, orderBy: { position: 'asc' } });
    return rows.map((g) => ({ id: g.id, caption: g.caption, frame: g.frame, isActive: g.isActive, position: g.position, serviceId: g.serviceId, service: g.service, media: presentMedia(g.media) }));
  }

  async addGalleryItem(tenantId: string, dto: GalleryItemDto) {
    const media = await this.prisma.media.findFirst({ where: { id: dto.mediaId, tenantId } });
    if (!media) throw new NotFoundException('Photo introuvable dans la médiathèque');
    const last = await this.prisma.galleryItem.aggregate({ where: { tenantId }, _max: { position: true } });
    const item = await this.prisma.galleryItem.create({
      data: { tenantId, mediaId: dto.mediaId, serviceId: dto.serviceId, caption: dto.caption ?? {}, frame: dto.frame ?? media.frame ?? 'ARCH', position: dto.position ?? (last._max.position ?? -1) + 1, isActive: dto.isActive ?? true },
    });
    return item;
  }

  async updateGalleryItem(tenantId: string, id: string, dto: Partial<GalleryItemDto>) {
    const { mediaId: _ignored, ...data } = dto;
    void _ignored;
    const res = await this.prisma.galleryItem.updateMany({ where: { id, tenantId }, data });
    if (!res.count) throw new NotFoundException('Élément introuvable');
    return this.prisma.galleryItem.findUniqueOrThrow({ where: { id } });
  }

  async removeGalleryItem(tenantId: string, id: string) {
    await this.prisma.galleryItem.deleteMany({ where: { id, tenantId } });
    return { deleted: true };
  }

  async reorderGallery(tenantId: string, ids: string[]) {
    await this.prisma.$transaction(ids.map((id, position) => this.prisma.galleryItem.updateMany({ where: { id, tenantId }, data: { position } })));
    return this.adminGallery(tenantId);
  }
}
