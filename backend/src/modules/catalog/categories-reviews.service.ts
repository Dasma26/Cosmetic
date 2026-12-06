import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paged, paginate, slugify, t } from '../../common/utils';
import { NotificationsService } from '../notifications/notifications.service';
import type { CategoryDto, ModerateReviewDto, ReviewDto } from './catalog.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Arborescence (2 niveaux conseillés) */
  async tree(tenantId: string, includeInactive = false) {
    const rows = await this.prisma.category.findMany({
      where: { tenantId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
    type Node = (typeof rows)[number] & { children: Node[]; productCount: number };
    const nodes = new Map<string, Node>(rows.map((r) => [r.id, { ...r, children: [], productCount: r._count.products }]));
    const roots: Node[] = [];
    for (const node of nodes.values()) {
      if (node.parentId && nodes.has(node.parentId)) nodes.get(node.parentId)!.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  async create(tenantId: string, dto: CategoryDto) {
    const slug = await this.uniqueSlug(tenantId, dto.slug || t(dto.name, 'fr'));
    return this.prisma.category.create({ data: { tenantId, slug, ...this.data(dto), name: dto.name as Prisma.InputJsonValue } });
  }

  async update(tenantId: string, id: string, dto: Partial<CategoryDto>) {
    await this.owned(tenantId, id);
    if (dto.parentId === id) throw new BadRequestException('Une catégorie ne peut pas être sa propre parente');
    const slug = dto.slug ? await this.uniqueSlug(tenantId, dto.slug, id) : undefined;
    return this.prisma.category.update({ where: { id }, data: { ...this.data(dto), ...(slug ? { slug } : {}) } });
  }

  async remove(tenantId: string, id: string) {
    await this.owned(tenantId, id);
    await this.prisma.category.updateMany({ where: { parentId: id }, data: { parentId: null } });
    await this.prisma.category.delete({ where: { id } });
    return { deleted: true };
  }

  async reorder(tenantId: string, ids: string[]) {
    await this.prisma.$transaction(ids.map((id, position) => this.prisma.category.updateMany({ where: { id, tenantId }, data: { position } })));
    return { ok: true };
  }

  private data(dto: Partial<CategoryDto>) {
    return {
      name: dto.name as Prisma.InputJsonValue | undefined,
      parentId: dto.parentId,
      description: dto.description as Prisma.InputJsonValue | undefined,
      imageUrl: dto.imageUrl,
      position: dto.position,
      isActive: dto.isActive,
      seo: dto.seo as Prisma.InputJsonValue | undefined,
    };
  }

  private async owned(tenantId: string, id: string) {
    const row = await this.prisma.category.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Catégorie introuvable');
    return row;
  }

  private async uniqueSlug(tenantId: string, input: string, excludeId?: string) {
    const base = slugify(input) || 'categorie';
    let slug = base;
    for (let i = 2; ; i++) {
      const clash = await this.prisma.category.findFirst({ where: { tenantId, slug, ...(excludeId ? { NOT: { id: excludeId } } : {}) } });
      if (!clash) return slug;
      slug = `${base}-${i}`;
    }
  }
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async listForProduct(tenantId: string, productId: string, page = 1, pageSize = 10) {
    const { skip, take, ...p } = paginate(page, pageSize);
    const where = { tenantId, productId, status: 'APPROVED' as const };
    const [items, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: { user: { select: { firstName: true, lastName: true } } },
      }),
      this.prisma.review.count({ where }),
    ]);
    return paged(
      items.map(({ user, ...r }) => ({ ...r, author: `${user.firstName ?? ''} ${user.lastName?.[0] ?? ''}.`.trim() })),
      total,
      p.page,
      p.pageSize,
    );
  }

  /** Avis vérifiés uniquement : la cliente doit avoir acheté le produit */
  async create(tenantId: string, userId: string, productId: string, dto: ReviewDto) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, tenantId } });
    if (!product) throw new NotFoundException('Produit introuvable');
    const order = await this.prisma.order.findFirst({
      where: { tenantId, userId, status: { in: ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] }, items: { some: { productId } } },
      orderBy: { createdAt: 'desc' },
    });
    if (!order) throw new ForbiddenException('Seules les clientes ayant acheté ce produit peuvent laisser un avis');
    const review = await this.prisma.review.upsert({
      where: { productId_userId: { productId, userId } },
      create: { tenantId, productId, userId, orderId: order.id, verifiedPurchase: true, ...dto },
      update: { ...dto, mediaUrls: dto.mediaUrls ?? [], status: 'PENDING' },
    });
    await this.recompute(productId);
    await this.notifications.notifyAdmins(
      tenantId,
      'admin.review.new',
      { rating: dto.rating, body: dto.body, productName: t(product.name, 'fr') },
      { url: '/admin/avis' },
    );
    return review;
  }

  /** La cliente peut-elle noter ce produit ? (achat vérifié) + son avis éventuel, pour afficher le bon formulaire */
  async eligibility(tenantId: string, userId: string, productId: string) {
    const [order, review] = await Promise.all([
      this.prisma.order.findFirst({ where: { tenantId, userId, status: { in: ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] }, items: { some: { productId } } }, select: { id: true } }),
      this.prisma.review.findUnique({ where: { productId_userId: { productId, userId } } }),
    ]);
    return { eligible: !!order, review };
  }

  async adminList(tenantId: string, status?: string, page = 1, pageSize = 24) {
    const { skip, take, ...p } = paginate(page, pageSize);
    const where: Prisma.ReviewWhereInput = { tenantId, ...(status ? { status: status as 'PENDING' } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: { product: { select: { id: true, name: true, slug: true } }, user: { select: { id: true, firstName: true, lastName: true, email: true } } },
      }),
      this.prisma.review.count({ where }),
    ]);
    return paged(items, total, p.page, p.pageSize);
  }

  async moderate(tenantId: string, id: string, dto: ModerateReviewDto) {
    const review = await this.prisma.review.findFirst({ where: { id, tenantId } });
    if (!review) throw new NotFoundException('Avis introuvable');
    const updated = await this.prisma.review.update({ where: { id }, data: { status: dto.status, reply: dto.reply, ...(dto.mediaUrls ? { mediaUrls: dto.mediaUrls } : {}) } });
    await this.recompute(review.productId);
    return updated;
  }

  async remove(tenantId: string, id: string) {
    const review = await this.prisma.review.findFirst({ where: { id, tenantId } });
    if (!review) throw new NotFoundException('Avis introuvable');
    await this.prisma.review.delete({ where: { id } });
    await this.recompute(review.productId);
    return { deleted: true };
  }

  private async recompute(productId: string) {
    const agg = await this.prisma.review.aggregate({ where: { productId, status: 'APPROVED' }, _avg: { rating: true }, _count: { _all: true } });
    await this.prisma.product.update({
      where: { id: productId },
      data: { averageRating: Math.round((agg._avg.rating ?? 0) * 10) / 10, reviewCount: agg._count._all },
    });
  }
}
