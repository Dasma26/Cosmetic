import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paged, paginate, slugify } from '../../common/utils';
import { AuthService } from '../auth/auth.service';
import { bootstrapTenant } from '../tenants/tenant-defaults';
import { TenantsService } from '../tenants/tenants.service';

const RESERVED_SLUGS = new Set(['admin', 'api', 'www', 'app', 'platform', 'static', 'uploads', 'docs', 'health']);
const DOMAIN_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

export interface CreateTenantInput {
  name: string;
  slug?: string;
  ownerEmail: string;
  ownerFirstName?: string;
  ownerLastName?: string;
  defaultLocale?: string;
  locales?: string[];
  currency?: string;
  timezone?: string;
  domain?: string;
  modules?: Record<string, boolean>;
}

/**
 * Console propriétaire de la plateforme (marque blanche) : création d'une boutique en quelques secondes,
 * avec site complet pré-configuré (pages, menus, modèles d'e-mails, transporteurs, horaires…).
 */
type Sums = { totalCents?: number | null; refundedCents?: number | null; depositPaidCents?: number | null; depositRefundedCents?: number | null; onSitePaidCents?: number | null };
/** Chiffre d'affaires encaissé : commandes nettes des remboursements + rendez-vous (en ligne net + salon) */
const netRevenue = (o: Sums, a: Sums) => (o.totalCents ?? 0) - (o.refundedCents ?? 0) + (a.depositPaidCents ?? 0) - (a.depositRefundedCents ?? 0) + (a.onSitePaidCents ?? 0);

@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
    private readonly auth: AuthService,
  ) {}

  async list(q: { page?: number; pageSize?: number; q?: string; status?: string }) {
    const p = paginate(q.page, q.pageSize ?? 30);
    const where: Prisma.TenantWhereInput = {
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { slug: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.tenant.findMany({ where, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.take, include: { domains: true, _count: { select: { users: true, orders: true, products: true, services: true } } } }),
      this.prisma.tenant.count({ where }),
    ]);
    return paged(rows.map((t) => this.present(t)), total, p.page, p.pageSize);
  }

  async get(id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id }, include: { domains: true, _count: { select: { users: true, orders: true, products: true, services: true } } } });
    if (!tenant) throw new NotFoundException('Boutique introuvable');
    const [revenue, appts, admins] = await Promise.all([
      this.prisma.order.aggregate({ where: { tenantId: id, status: { in: ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] } }, _sum: { totalCents: true, refundedCents: true } }),
      this.prisma.appointment.aggregate({ where: { tenantId: id }, _sum: { depositPaidCents: true, depositRefundedCents: true, onSitePaidCents: true } }),
      this.prisma.user.findMany({ where: { tenantId: id, role: 'ADMIN' }, select: { id: true, email: true, firstName: true, lastName: true, lastLoginAt: true, deletedAt: true } }),
    ]);
    return { ...this.present(tenant), revenueCents: netRevenue(revenue._sum, appts._sum), admins };
  }

  private present(t: Prisma.TenantGetPayload<{ include: { domains: true; _count: { select: { users: true; orders: true; products: true; services: true } } } }>) {
    return {
      id: t.id,
      slug: t.slug,
      name: t.name,
      status: t.status,
      modules: t.modules,
      defaultLocale: t.defaultLocale,
      locales: t.locales,
      currency: t.currency,
      timezone: t.timezone,
      stripeAccountId: t.stripeAccountId,
      domains: t.domains,
      counts: { users: t._count.users, orders: t._count.orders, products: t._count.products, services: t._count.services },
      createdAt: t.createdAt,
    };
  }

  /** Assistant de création : boutique + configuration complète + invitation de la propriétaire */
  async create(input: CreateTenantInput, invitedBy?: string) {
    const slug = slugify(input.slug ?? input.name);
    if (!slug || RESERVED_SLUGS.has(slug)) throw new BadRequestException('Identifiant de boutique indisponible');
    if (await this.prisma.tenant.findUnique({ where: { slug } })) throw new ConflictException('Cet identifiant est déjà utilisé');
    const locales = input.locales?.length ? input.locales : ['fr', 'en'];
    const defaultLocale = input.defaultLocale ?? locales[0];
    if (!locales.includes(defaultLocale)) throw new BadRequestException('La langue par défaut doit faire partie des langues activées');
    const domain = input.domain ? this.cleanDomain(input.domain) : null;
    if (domain && (await this.prisma.tenantDomain.findUnique({ where: { domain } }))) throw new ConflictException('Ce nom de domaine est déjà rattaché à une boutique');

    const tenant = await this.prisma.$transaction(async (tx) => {
      const created = await tx.tenant.create({
        data: {
          slug,
          name: input.name.trim(),
          status: 'ACTIVE',
          defaultLocale,
          locales,
          currency: (input.currency ?? 'EUR').toUpperCase(),
          timezone: input.timezone ?? 'Europe/Paris',
          ...(input.modules ? { modules: { shop: true, booking: true, blog: false, newsletter: true, reviews: true, ...input.modules } } : {}),
          ...(domain ? { domains: { create: { domain, isPrimary: true } } } : {}),
        },
      });
      await bootstrapTenant(tx, created.id, { name: created.name, email: input.ownerEmail.toLowerCase() });
      return created;
    }, { timeout: 60_000, maxWait: 15_000 });
    this.tenants.invalidate();

    const owner = await this.auth.invite(tenant.id, { email: input.ownerEmail, role: 'ADMIN', firstName: input.ownerFirstName, lastName: input.ownerLastName }, invitedBy);
    return { tenant: await this.get(tenant.id), owner };
  }

  async update(id: string, dto: { name?: string; status?: 'ACTIVE' | 'SUSPENDED' | 'ONBOARDING'; modules?: Record<string, boolean>; stripeAccountId?: string | null; currency?: string; timezone?: string }) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException('Boutique introuvable');
    await this.prisma.tenant.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name.trim() } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.modules ? { modules: { ...((tenant.modules as Record<string, boolean>) ?? {}), ...dto.modules } } : {}),
        ...(dto.stripeAccountId !== undefined ? { stripeAccountId: dto.stripeAccountId || null } : {}),
        ...(dto.currency ? { currency: dto.currency.toUpperCase() } : {}),
        ...(dto.timezone ? { timezone: dto.timezone } : {}),
      },
    });
    this.tenants.invalidate(id);
    return this.get(id);
  }

  async addDomain(tenantId: string, domain: string, isPrimary = false) {
    const clean = this.cleanDomain(domain);
    if (await this.prisma.tenantDomain.findUnique({ where: { domain: clean } })) throw new ConflictException('Ce nom de domaine est déjà utilisé');
    await this.prisma.$transaction(async (tx) => {
      const first = (await tx.tenantDomain.count({ where: { tenantId } })) === 0;
      if (isPrimary) await tx.tenantDomain.updateMany({ where: { tenantId }, data: { isPrimary: false } });
      await tx.tenantDomain.create({ data: { tenantId, domain: clean, isPrimary: isPrimary || first } });
    });
    this.tenants.invalidate(tenantId);
    return this.get(tenantId);
  }

  async setPrimaryDomain(tenantId: string, domainId: string) {
    const d = await this.prisma.tenantDomain.findFirst({ where: { id: domainId, tenantId } });
    if (!d) throw new NotFoundException('Domaine introuvable');
    await this.prisma.$transaction([this.prisma.tenantDomain.updateMany({ where: { tenantId }, data: { isPrimary: false } }), this.prisma.tenantDomain.update({ where: { id: domainId }, data: { isPrimary: true } })]);
    this.tenants.invalidate(tenantId);
    return this.get(tenantId);
  }

  async removeDomain(tenantId: string, domainId: string) {
    const d = await this.prisma.tenantDomain.findFirst({ where: { id: domainId, tenantId } });
    if (!d) throw new NotFoundException('Domaine introuvable');
    await this.prisma.tenantDomain.delete({ where: { id: domainId } });
    if (d.isPrimary) {
      const next = await this.prisma.tenantDomain.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.tenantDomain.update({ where: { id: next.id }, data: { isPrimary: true } });
    }
    this.tenants.invalidate(tenantId);
    return this.get(tenantId);
  }

  /** Chiffres globaux de la plateforme */
  async stats() {
    const [tenants, active, users, orders, revenue, appointments, appts] = await Promise.all([
      this.prisma.tenant.count(),
      this.prisma.tenant.count({ where: { status: 'ACTIVE' } }),
      this.prisma.user.count({ where: { role: 'CUSTOMER', deletedAt: null } }),
      this.prisma.order.count({ where: { status: { in: ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] } } }),
      this.prisma.order.aggregate({ where: { status: { in: ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] } }, _sum: { totalCents: true, refundedCents: true } }),
      this.prisma.appointment.count({ where: { status: { in: ['CONFIRMED', 'COMPLETED'] } } }),
      this.prisma.appointment.aggregate({ _sum: { depositPaidCents: true, depositRefundedCents: true, onSitePaidCents: true } }),
    ]);
    return { tenants, activeTenants: active, customers: users, orders, revenueCents: netRevenue(revenue._sum, appts._sum), appointments };
  }

  private cleanDomain(input: string) {
    const domain = input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!DOMAIN_RE.test(domain)) throw new BadRequestException('Nom de domaine invalide');
    return domain;
  }
}
