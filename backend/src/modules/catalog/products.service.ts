import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { missingLocales, paged, paginate, slugify, t } from '../../common/utils';
import { eur, type ExportSpec } from '../../common/utils/export-file';
import { presentMedia } from '../media/media.presenter';
import { NotificationsService } from '../notifications/notifications.service';
import { TenantsService } from '../tenants/tenants.service';
import type { AdminProductQuery, ProductDto, ProductQuery } from './catalog.dto';

const CARD_INCLUDE = {
  variants: { where: { isActive: true }, orderBy: { position: 'asc' } },
  images: { orderBy: { position: 'asc' }, take: 2, include: { media: true } },
} satisfies Prisma.ProductInclude;

type CardProduct = Prisma.ProductGetPayload<{ include: typeof CARD_INCLUDE }>;

const DETAIL_INCLUDE = {
  variants: { where: { isActive: true }, orderBy: { position: 'asc' } },
  images: { orderBy: { position: 'asc' }, include: { media: true } },
  categories: { include: { category: { select: { id: true, slug: true, name: true } } } },
  kitItems: { include: { variant: { include: { product: { select: { id: true, slug: true, name: true } } } } } },
  related: { include: { related: { include: CARD_INCLUDE } } },
} satisfies Prisma.ProductInclude;

const NEW_DAYS = 30;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly tenants: TenantsService,
  ) {}

  /** Produits visibles : publiés, ou programmés dont la date est passée */
  visibleWhere(tenantId: string): Prisma.ProductWhereInput {
    return {
      tenantId,
      OR: [{ status: 'PUBLISHED' }, { status: 'SCHEDULED', publishAt: { lte: new Date() } }],
    };
  }

  // ─── Public ────────────────────────────────────────────────────────────────

  async listPublic(tenantId: string, q: ProductQuery) {
    const where: Prisma.ProductWhereInput = { AND: [this.visibleWhere(tenantId), await this.filters(tenantId, q)] };
    return this.listWith(where, q);
  }

  async getBySlug(tenantId: string, slug: string) {
    const product = await this.prisma.product.findFirst({ where: { ...this.visibleWhere(tenantId), slug }, include: DETAIL_INCLUDE });
    if (!product) throw new NotFoundException('Produit introuvable');
    const ratingBreakdown = await this.prisma.review.groupBy({
      by: ['rating'],
      where: { productId: product.id, status: 'APPROVED' },
      _count: { _all: true },
    });
    const { variants, images, categories, kitItems, related, cosmetic, ...rest } = product;
    return {
      ...rest,
      cosmetic: { paoMonths: (cosmetic as Record<string, unknown>)?.paoMonths ?? null },
      isNew: this.isNew(product),
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        name: v.name,
        volume: v.volume,
        priceCents: v.priceCents,
        compareAtCents: v.compareAtCents,
        inStock: v.stock > 0,
        lowStock: v.stock > 0 && v.stock <= v.lowStockThreshold,
        stockLeft: v.stock <= v.lowStockThreshold ? Math.max(v.stock, 0) : null,
        isDefault: v.isDefault,
        weightGrams: v.weightGrams,
      })),
      images: images.map((i) => ({ ...presentMedia(i.media), frame: i.frame })),
      categories: categories.map((c) => c.category),
      kitItems: kitItems.map((k) => ({ quantity: k.quantity, variantId: k.variantId, variantName: k.variant.name, product: k.variant.product })),
      complementary: related.map((r) => this.card(r.related)).filter((c) => c.status === 'PUBLISHED'),
      ratingBreakdown: Object.fromEntries(ratingBreakdown.map((r) => [r.rating, r._count._all])),
    };
  }

  /** Recherche instantanée (barre de recherche) : produits, catégories, prestations */
  async instantSearch(tenantId: string, q: string) {
    const term = q?.trim();
    if (!term || term.length < 2) return { products: [], categories: [], services: [] };
    const ids = await this.searchIds(tenantId, term);
    const like = `%${term}%`;
    const [products, categories, services] = await Promise.all([
      this.prisma.product.findMany({ where: { ...this.visibleWhere(tenantId), id: { in: ids } }, include: CARD_INCLUDE, take: 8, orderBy: { soldCount: 'desc' } }),
      this.prisma.$queryRaw<{ id: string; slug: string; name: unknown }[]>(
        Prisma.sql`SELECT id, slug, name FROM "Category" WHERE "tenantId" = ${tenantId} AND "isActive" = true AND name::text ILIKE ${like} LIMIT 5`,
      ),
      this.prisma.$queryRaw<{ id: string; slug: string; name: unknown; priceCents: number }[]>(
        Prisma.sql`SELECT id, slug, name, "priceCents" FROM "Service" WHERE "tenantId" = ${tenantId} AND "isActive" = true AND (name::text ILIKE ${like} OR description::text ILIKE ${like}) LIMIT 5`,
      ),
    ]);
    return { products: products.map((p) => this.card(p)), categories, services };
  }

  /** Valeurs disponibles pour les filtres de la boutique */
  async facets(tenantId: string) {
    const products = await this.prisma.product.findMany({
      where: this.visibleWhere(tenantId),
      select: { hairTypes: true, benefitTags: true, labels: true, variants: { where: { isActive: true }, select: { priceCents: true } } },
    });
    const uniq = (arr: string[]) => [...new Set(arr)].sort();
    const prices = products.flatMap((p) => p.variants.map((v) => v.priceCents));
    return {
      hairTypes: uniq(products.flatMap((p) => p.hairTypes)),
      benefits: uniq(products.flatMap((p) => p.benefitTags)),
      labels: uniq(products.flatMap((p) => p.labels)),
      price: { min: prices.length ? Math.min(...prices) : 0, max: prices.length ? Math.max(...prices) : 0 },
    };
  }

  // ─── Admin ─────────────────────────────────────────────────────────────────

  async listAdmin(tenantId: string, q: AdminProductQuery) {
    const where: Prisma.ProductWhereInput = {
      AND: [
        { tenantId },
        q.status ? { status: q.status as Prisma.EnumPublishStatusFilter['equals'] } : {},
        await this.filters(tenantId, q),
      ],
    };
    const result = await this.listWith(where, { sort: 'position', ...q }, true);
    const tenant = await this.tenants.getById(tenantId);
    if (q.lowStock) result.items = result.items.filter((i) => i.lowStock || !i.inStock);
    result.items = result.items.map((i) => ({ ...i, missingTranslations: missingLocales(i.name, tenant.locales) }));
    return result;
  }

  /** Catalogue / état des stocks : une ligne par contenance (variante), mêmes filtres que la liste. */
  async exportProducts(tenantId: string, q: AdminProductQuery): Promise<ExportSpec> {
    const where: Prisma.ProductWhereInput = { AND: [{ tenantId }, q.status ? { status: q.status as Prisma.EnumPublishStatusFilter['equals'] } : {}, await this.filters(tenantId, q)] };
    const products = await this.prisma.product.findMany({ where, orderBy: [{ position: 'asc' }, { createdAt: 'desc' }], take: 5_000, include: { variants: { where: { isActive: true }, orderBy: { position: 'asc' } } } });
    const STATUS_FR: Record<string, string> = { PUBLISHED: 'En ligne', DRAFT: 'Brouillon', SCHEDULED: 'Programmé', ARCHIVED: 'Archivé' };
    let rows = products.flatMap((p) =>
      p.variants.map((v) => ({
        Produit: t(p.name, 'fr'),
        Statut: STATUS_FR[p.status] ?? p.status,
        SKU: v.sku,
        Contenance: v.volume ?? t(v.name, 'fr'),
        'Prix (EUR)': (v.priceCents / 100).toFixed(2),
        Stock: v.stock,
        Seuil_alerte: v.lowStockThreshold,
        'Valeur stock (EUR)': ((v.priceCents * v.stock) / 100).toFixed(2),
        Code_barres: v.barcode ?? '',
      })),
    );
    if (q.lowStock) rows = rows.filter((r) => r.Stock <= r.Seuil_alerte);
    const units = rows.reduce((a, r) => a + r.Stock, 0);
    const value = rows.reduce((a, r) => a + Number(r['Valeur stock (EUR)']), 0);
    const out = rows.filter((r) => r.Stock <= 0).length;
    const filters = [q.status ? `Statut : ${STATUS_FR[q.status] ?? q.status}` : '', q.lowStock ? 'Stock faible' : '', q.q ? `Recherche « ${q.q} »` : ''].filter(Boolean);
    return {
      rows,
      pdf: {
        title: 'Catalogue et stocks',
        subtitle: filters.length ? filters.join(' · ') : 'Tous les produits',
        summary: [
          { label: 'Références', value: String(rows.length) },
          { label: 'Unités en stock', value: String(units) },
          { label: 'Valeur du stock', value: eur(value) },
          { label: 'En rupture', value: String(out) },
        ],
        columns: [
          { key: 'Produit', label: 'Produit', w: 3 },
          { key: 'Contenance', label: 'Contenance', w: 1.3 },
          { key: 'SKU', label: 'Référence', w: 1.5 },
          { key: 'Statut', label: 'Statut', w: 1.1 },
          { key: 'Prix (EUR)', label: 'Prix', w: 1, align: 'right', fmt: (v) => eur(v) },
          { key: 'Stock', label: 'Stock', w: 0.8, align: 'right' },
          { key: 'Valeur stock (EUR)', label: 'Valeur', w: 1.1, align: 'right', fmt: (v) => eur(v) },
        ],
      },
    };
  }

  async getAdmin(tenantId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId },
      include: {
        variants: { orderBy: { position: 'asc' } },
        images: { orderBy: { position: 'asc' }, include: { media: true } },
        categories: true,
        related: { include: { related: { select: { id: true, name: true, slug: true } } } },
        kitItems: { include: { variant: { include: { product: { select: { id: true, name: true } } } } } },
      },
    });
    if (!product) throw new NotFoundException('Produit introuvable');
    const tenant = await this.tenants.getById(tenantId);
    const localizedFields = ['name', 'subtitle', 'shortDescription', 'description', 'benefits', 'usage', 'precautions'] as const;
    const missingTranslations = Object.fromEntries(
      localizedFields.map((f) => [f, missingLocales(product[f], tenant.locales)]).filter(([, m]) => (m as string[]).length && (m as string[]).length < tenant.locales.length),
    );
    return {
      ...product,
      images: product.images.map((i) => ({ ...presentMedia(i.media), frame: i.frame, mediaId: i.mediaId })),
      categoryIds: product.categories.map((c) => c.categoryId),
      relatedIds: product.related.map((r) => r.relatedId),
      missingTranslations,
    };
  }

  async create(tenantId: string, dto: ProductDto, userId?: string) {
    if (!dto.variants?.length) throw new BadRequestException('Ajoutez au moins une contenance / variante avec un prix');
    const slug = await this.uniqueSlug(tenantId, dto.slug || t(dto.name, 'fr'));
    const product = await this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({ data: { tenantId, slug, ...this.scalarData(dto), name: dto.name as Prisma.InputJsonValue } });
      await this.syncRelations(tx, tenantId, created.id, dto, userId);
      return created;
    });
    return this.getAdmin(tenantId, product.id);
  }

  async update(tenantId: string, id: string, dto: Partial<ProductDto>, userId?: string) {
    const existing = await this.prisma.product.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Produit introuvable');
    const slug = dto.slug && dto.slug !== existing.slug ? await this.uniqueSlug(tenantId, dto.slug, id) : undefined;
    const restocked = await this.prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id }, data: { ...this.scalarData(dto), ...(slug ? { slug } : {}) } });
      return this.syncRelations(tx, tenantId, id, dto, userId);
    });
    for (const variantId of restocked) await this.notifyBackInStock(tenantId, variantId);
    return this.getAdmin(tenantId, id);
  }

  async duplicate(tenantId: string, id: string) {
    const src = await this.prisma.product.findFirst({
      where: { id, tenantId },
      include: { variants: true, images: true, categories: true },
    });
    if (!src) throw new NotFoundException('Produit introuvable');
    const name = Object.fromEntries(Object.entries(src.name as Record<string, string>).map(([k, v]) => [k, `${v} (copie)`]));
    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
    const copy = await this.prisma.product.create({
      data: {
        tenantId,
        slug: await this.uniqueSlug(tenantId, `${src.slug}-copie`),
        type: src.type,
        status: 'DRAFT',
        name,
        subtitle: src.subtitle as Prisma.InputJsonValue,
        shortDescription: src.shortDescription as Prisma.InputJsonValue,
        description: src.description as Prisma.InputJsonValue,
        benefits: src.benefits as Prisma.InputJsonValue,
        usage: src.usage as Prisma.InputJsonValue,
        precautions: src.precautions as Prisma.InputJsonValue,
        inci: src.inci,
        hairTypes: src.hairTypes,
        benefitTags: src.benefitTags,
        labels: src.labels,
        seo: src.seo as Prisma.InputJsonValue,
        cosmetic: src.cosmetic as Prisma.InputJsonValue,
        position: src.position + 1,
        variants: {
          create: src.variants.map((v) => ({
            tenantId,
            sku: `${v.sku}-${suffix}`,
            name: v.name as Prisma.InputJsonValue,
            volume: v.volume,
            priceCents: v.priceCents,
            compareAtCents: v.compareAtCents,
            costCents: v.costCents,
            resellerPriceCents: v.resellerPriceCents,
            weightGrams: v.weightGrams,
            lowStockThreshold: v.lowStockThreshold,
            isDefault: v.isDefault,
            position: v.position,
            stock: 0,
          })),
        },
        images: { create: src.images.map((i) => ({ mediaId: i.mediaId, position: i.position, frame: i.frame })) },
        categories: { create: src.categories.map((c) => ({ categoryId: c.categoryId })) },
      },
    });
    return this.getAdmin(tenantId, copy.id);
  }

  async remove(tenantId: string, id: string) {
    const product = await this.prisma.product.findFirst({ where: { id, tenantId } });
    if (!product) throw new NotFoundException('Produit introuvable');
    const ordered = await this.prisma.orderItem.count({ where: { productId: id } });
    if (ordered) {
      await this.prisma.product.update({ where: { id }, data: { status: 'ARCHIVED' } });
      return { archived: true, message: 'Produit déjà commandé : il a été archivé pour conserver l’historique.' };
    }
    await this.prisma.product.delete({ where: { id } });
    return { deleted: true };
  }

  async bulkStatus(tenantId: string, ids: string[], status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') {
    const res = await this.prisma.product.updateMany({ where: { tenantId, id: { in: ids } }, data: { status } });
    return { updated: res.count };
  }

  async reorder(tenantId: string, ids: string[]) {
    await this.prisma.$transaction(ids.map((id, position) => this.prisma.product.updateMany({ where: { id, tenantId }, data: { position } })));
    return { ok: true };
  }

  async adjustStock(tenantId: string, variantId: string, delta: number, note?: string, userId?: string) {
    const variant = await this.prisma.productVariant.findFirst({ where: { id: variantId, tenantId } });
    if (!variant) throw new NotFoundException('Variante introuvable');
    if (variant.stock + delta < 0) throw new BadRequestException('Le stock ne peut pas devenir négatif');
    const [updated] = await this.prisma.$transaction([
      this.prisma.productVariant.update({ where: { id: variantId }, data: { stock: { increment: delta } } }),
      this.prisma.stockMovement.create({ data: { tenantId, variantId, delta, reason: 'MANUAL', note, userId } }),
    ]);
    if (variant.stock <= 0 && updated.stock > 0) await this.notifyBackInStock(tenantId, variantId);
    return updated;
  }

  async stockMovements(tenantId: string, variantId: string) {
    return this.prisma.stockMovement.findMany({ where: { tenantId, variantId }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  // ─── Alertes « me prévenir du retour en stock » ────────────────────────────

  async subscribeStockAlert(tenantId: string, variantId: string, email: string, locale = 'fr', userId?: string) {
    const variant = await this.prisma.productVariant.findFirst({ where: { id: variantId, tenantId } });
    if (!variant) throw new NotFoundException('Produit introuvable');
    await this.prisma.stockAlert.upsert({
      where: { variantId_email: { variantId, email: email.toLowerCase() } },
      create: { tenantId, variantId, email: email.toLowerCase(), locale, userId },
      update: { notifiedAt: null, locale },
    });
    return { subscribed: true };
  }

  async notifyBackInStock(tenantId: string, variantId: string) {
    const alerts = await this.prisma.stockAlert.findMany({
      where: { variantId, notifiedAt: null },
      include: { variant: { include: { product: true } } },
    });
    for (const alert of alerts) {
      const product = alert.variant.product;
      await this.notifications.notify(
        tenantId,
        'stock.back',
        { userId: alert.userId, email: alert.email, locale: alert.locale },
        {
          productName: `${t(product.name, alert.locale)}${alert.variant.volume ? ` · ${alert.variant.volume}` : ''}`,
          productUrl: await this.tenants.webUrl(tenantId, `/boutique/${product.slug}`),
        },
        { category: 'stock', url: `/boutique/${product.slug}` },
      );
      await this.prisma.stockAlert.update({ where: { id: alert.id }, data: { notifiedAt: new Date() } });
    }
  }

  // ─── Présentation ──────────────────────────────────────────────────────────

  /** Carte produit animée : 2 images (survol), prix mini, badges, stock */
  card(p: CardProduct) {
    const variants = p.variants.filter((v) => v.isActive);
    const def = variants.find((v) => v.isDefault) ?? variants[0];
    const cheapest = variants.reduce<(typeof variants)[number] | undefined>((min, v) => (!min || v.priceCents < min.priceCents ? v : min), undefined);
    const totalStock = variants.reduce((s, v) => s + Math.max(v.stock, 0), 0);
    return {
      id: p.id,
      slug: p.slug,
      status: p.status,
      type: p.type,
      name: p.name,
      subtitle: p.subtitle,
      badges: p.badges,
      labels: p.labels,
      benefitTags: p.benefitTags,
      hairTypes: p.hairTypes,
      isNew: this.isNew(p),
      isFeatured: p.isFeatured,
      image: p.images[0] ? { ...presentMedia(p.images[0].media), frame: p.images[0].frame } : null,
      hoverImage: p.images[1] ? { ...presentMedia(p.images[1].media), frame: p.images[1].frame } : null,
      priceCents: cheapest?.priceCents ?? 0,
      compareAtCents: cheapest?.compareAtCents ?? null,
      priceFrom: new Set(variants.map((v) => v.priceCents)).size > 1,
      defaultVariantId: def?.id ?? null,
      variantsCount: variants.length,
      inStock: totalStock > 0,
      lowStock: variants.some((v) => v.stock > 0 && v.stock <= v.lowStockThreshold),
      stock: totalStock,
      averageRating: p.averageRating,
      reviewCount: p.reviewCount,
      soldCount: p.soldCount,
      createdAt: p.createdAt,
    };
  }

  // ─── Interne ───────────────────────────────────────────────────────────────

  private async listWith(where: Prisma.ProductWhereInput, q: ProductQuery, admin = false) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const sort = q.sort ?? 'position';
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      sort === 'newest'
        ? [{ createdAt: 'desc' }]
        : sort === 'bestsellers'
          ? [{ soldCount: 'desc' }]
          : sort === 'rating'
            ? [{ averageRating: 'desc' }, { reviewCount: 'desc' }]
            : [{ isFeatured: 'desc' }, { position: 'asc' }, { createdAt: 'desc' }];

    if (sort === 'price_asc' || sort === 'price_desc' || q.inStock) {
      // Tri par prix / stock : calculé en mémoire (catalogues artisanaux de taille raisonnable)
      const all = (await this.prisma.product.findMany({ where, include: CARD_INCLUDE, orderBy })).map((p) => this.card(p));
      let items = q.inStock ? all.filter((c) => c.inStock) : all;
      if (sort === 'price_asc') items = items.sort((a, b) => a.priceCents - b.priceCents);
      if (sort === 'price_desc') items = items.sort((a, b) => b.priceCents - a.priceCents);
      return paged(items.slice(skip, skip + take), items.length, page, pageSize);
    }

    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({ where, include: admin ? { ...CARD_INCLUDE, variants: { orderBy: { position: 'asc' } } } : CARD_INCLUDE, orderBy, skip, take }),
      this.prisma.product.count({ where }),
    ]);
    return paged(rows.map((p) => this.card(p as CardProduct)), total, page, pageSize);
  }

  private async filters(tenantId: string, q: ProductQuery): Promise<Prisma.ProductWhereInput> {
    const and: Prisma.ProductWhereInput[] = [];
    if (q.q?.trim()) and.push({ id: { in: await this.searchIds(tenantId, q.q.trim()) } });
    if (q.category) {
      const category = await this.prisma.category.findFirst({ where: { tenantId, slug: q.category }, include: { children: { select: { id: true } } } });
      const ids = category ? [category.id, ...category.children.map((c) => c.id)] : ['__none__'];
      and.push({ categories: { some: { categoryId: { in: ids } } } });
    }
    if (q.hairTypes?.length) and.push({ hairTypes: { hasSome: q.hairTypes } });
    if (q.benefits?.length) and.push({ benefitTags: { hasSome: q.benefits } });
    if (q.labels?.length) and.push({ labels: { hasEvery: q.labels } });
    if (q.featured) and.push({ isFeatured: true });
    if (q.minPrice != null || q.maxPrice != null) {
      and.push({ variants: { some: { isActive: true, priceCents: { gte: q.minPrice ?? 0, lte: q.maxPrice ?? 10_000_000 } } } });
    }
    return and.length ? { AND: and } : {};
  }

  private async searchIds(tenantId: string, term: string): Promise<string[]> {
    const like = `%${term.replace(/[%_]/g, '')}%`;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT id FROM "Product" WHERE "tenantId" = ${tenantId} AND (
        name::text ILIKE ${like} OR subtitle::text ILIKE ${like} OR "shortDescription"::text ILIKE ${like}
        OR description::text ILIKE ${like} OR benefits::text ILIKE ${like} OR COALESCE(inci, '') ILIKE ${like}
        OR array_to_string(labels, ' ') ILIKE ${like} OR array_to_string("hairTypes", ' ') ILIKE ${like}
        OR array_to_string("benefitTags", ' ') ILIKE ${like}
      ) LIMIT 200`,
    );
    return rows.map((r) => r.id);
  }

  private scalarData(dto: Partial<ProductDto>) {
    const json = (v: unknown) => (v === undefined ? undefined : (v as Prisma.InputJsonValue));
    let status = dto.status;
    if (dto.publishAt && new Date(dto.publishAt) > new Date() && status === 'PUBLISHED') status = 'SCHEDULED';
    return {
      type: dto.type,
      status,
      publishAt: dto.publishAt === undefined ? undefined : dto.publishAt ? new Date(dto.publishAt) : null,
      name: json(dto.name),
      subtitle: json(dto.subtitle),
      shortDescription: json(dto.shortDescription),
      description: json(dto.description),
      benefits: json(dto.benefits),
      usage: json(dto.usage),
      precautions: json(dto.precautions),
      inci: dto.inci,
      hairTypes: dto.hairTypes?.map((s) => s.trim().toLowerCase()),
      benefitTags: dto.benefitTags?.map((s) => s.trim().toLowerCase()),
      labels: dto.labels?.map((s) => s.trim().toLowerCase()),
      badges: dto.badges?.map((s) => s.trim().toUpperCase()),
      isFeatured: dto.isFeatured,
      position: dto.position,
      seo: json(dto.seo),
      cosmetic: json(dto.cosmetic),
    };
  }

  /** Synchronise variantes, images, catégories, produits liés et contenu des coffrets. Retourne les variantes revenues en stock. */
  private async syncRelations(tx: Prisma.TransactionClient, tenantId: string, productId: string, dto: Partial<ProductDto>, userId?: string) {
    const restocked: string[] = [];

    if (dto.variants) {
      if (!dto.variants.length) throw new BadRequestException('Un produit doit garder au moins une variante');
      const existing = await tx.productVariant.findMany({ where: { productId } });
      const keep = new Set(dto.variants.filter((v) => v.id).map((v) => v.id!));
      const toRemove = existing.filter((v) => !keep.has(v.id)).map((v) => v.id);
      if (toRemove.length) await tx.productVariant.deleteMany({ where: { id: { in: toRemove } } });

      for (const v of dto.variants) {
        if (v.resellerPriceCents != null && v.resellerPriceCents >= v.priceCents) throw new BadRequestException(`Prix vendeur de « ${v.volume || v.sku} » : il doit être inférieur au prix client (${(v.priceCents / 100).toFixed(2).replace('.', ',')} €)`);
      }
      const hasDefault = dto.variants.some((v) => v.isDefault);
      for (const [position, v] of dto.variants.entries()) {
        const data = {
          sku: v.sku.trim().toUpperCase(),
          name: (v.name ?? (v.volume ? { fr: v.volume, en: v.volume } : {})) as Prisma.InputJsonValue,
          volume: v.volume,
          priceCents: v.priceCents,
          compareAtCents: v.compareAtCents ?? null,
          costCents: v.costCents ?? null,
          resellerPriceCents: v.resellerPriceCents ?? null,
          lowStockThreshold: v.lowStockThreshold,
          weightGrams: v.weightGrams,
          barcode: v.barcode,
          batchNumber: v.batchNumber,
          isDefault: hasDefault ? !!v.isDefault : position === 0,
          isActive: v.isActive ?? true,
          position,
        };
        const before = v.id ? existing.find((e) => e.id === v.id) : undefined;
        if (before) {
          const stock = v.stock ?? before.stock;
          await tx.productVariant.update({ where: { id: before.id }, data: { ...data, stock } });
          if (stock !== before.stock) {
            await tx.stockMovement.create({ data: { tenantId, variantId: before.id, delta: stock - before.stock, reason: 'MANUAL', userId, note: 'Fiche produit' } });
            if (before.stock <= 0 && stock > 0) restocked.push(before.id);
          }
        } else {
          const created = await tx.productVariant.create({ data: { ...data, tenantId, productId, stock: v.stock ?? 0 } });
          if (created.stock) await tx.stockMovement.create({ data: { tenantId, variantId: created.id, delta: created.stock, reason: 'MANUAL', userId, note: 'Stock initial' } });
        }
      }
    }

    if (dto.images) {
      const owned = await tx.media.count({ where: { tenantId, id: { in: dto.images.map((i) => i.mediaId) } } });
      if (owned !== new Set(dto.images.map((i) => i.mediaId)).size) throw new BadRequestException('Image inconnue');
      await tx.productImage.deleteMany({ where: { productId } });
      if (dto.images.length) {
        await tx.productImage.createMany({ data: dto.images.map((img, position) => ({ productId, mediaId: img.mediaId, frame: img.frame ?? 'ROUNDED', position })) });
      }
    }

    if (dto.categoryIds) {
      await tx.productCategory.deleteMany({ where: { productId } });
      const valid = await tx.category.findMany({ where: { tenantId, id: { in: dto.categoryIds } }, select: { id: true } });
      if (valid.length) await tx.productCategory.createMany({ data: valid.map((c) => ({ productId, categoryId: c.id })) });
    }

    if (dto.relatedIds) {
      await tx.productRelation.deleteMany({ where: { productId } });
      const valid = await tx.product.findMany({ where: { tenantId, id: { in: dto.relatedIds.filter((r) => r !== productId) } }, select: { id: true } });
      if (valid.length) await tx.productRelation.createMany({ data: valid.map((r) => ({ productId, relatedId: r.id, type: 'COMPLEMENTARY' })) });
    }

    if (dto.kitItems) {
      await tx.kitItem.deleteMany({ where: { kitProductId: productId } });
      if (dto.kitItems.length) await tx.kitItem.createMany({ data: dto.kitItems.map((k) => ({ kitProductId: productId, variantId: k.variantId, quantity: k.quantity })) });
    }

    return restocked;
  }

  private async uniqueSlug(tenantId: string, input: string, excludeId?: string) {
    const base = slugify(input) || 'produit';
    let slug = base;
    for (let i = 2; ; i++) {
      const clash = await this.prisma.product.findFirst({ where: { tenantId, slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) }, select: { id: true } });
      if (!clash) return slug;
      slug = `${base}-${i}`;
    }
  }

  private isNew(p: { badges: string[]; createdAt: Date }) {
    return p.badges.includes('NEW') || Date.now() - p.createdAt.getTime() < NEW_DAYS * 86_400_000;
  }
}
