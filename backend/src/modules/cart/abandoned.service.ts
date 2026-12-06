import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { IsOptional, IsString } from 'class-validator';
import { ApiTags } from '@nestjs/swagger';
import type { Cart, Tenant } from '@prisma/client';
import { RequirePermission, Roles, TenantId } from '../../common/decorators';
import { PaginationQuery } from '../../common/dto/common.dto';
import { paged, paginate } from '../../common/utils';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { TenantsService } from '../tenants/tenants.service';

const PAID = ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] as const;

/**
 * Relance des paniers abandonnés : une seule relance automatique par panier (réglable dans
 * Réglages › Ventes), avec code promo facultatif, et un tableau de suivi pour l'administratrice.
 */
@Injectable()
export class AbandonedCartsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly tenants: TenantsService,
  ) {}

  async settings(tenantId: string) {
    const cfg = (await this.tenants.getSettings(tenantId)).checkout as Record<string, any>;
    return {
      enabled: cfg.abandonedCartEnabled !== false,
      hours: Number(cfg.abandonedCartHours) > 0 ? Number(cfg.abandonedCartHours) : 3,
      promoCode: (cfg.abandonedCartPromoCode as string | undefined) || null,
    };
  }

  /** Détail des lignes d'un panier avec noms et prix actuels */
  private async lines(cartIds: string[]) {
    const items = await this.prisma.cartItem.findMany({ where: { cartId: { in: cartIds } } });
    const variants = await this.prisma.productVariant.findMany({ where: { id: { in: [...new Set(items.map((i) => i.variantId))] } }, include: { product: { select: { name: true } } } });
    const byId = new Map(variants.map((v) => [v.id, v]));
    const map = new Map<string, { name: unknown; variantName: unknown; quantity: number; unitCents: number; totalCents: number }[]>();
    for (const it of items) {
      const v = byId.get(it.variantId);
      if (!v) continue;
      const row = { name: v.product.name, variantName: v.name, quantity: it.quantity, unitCents: v.priceCents, totalCents: v.priceCents * it.quantity };
      map.set(it.cartId, [...(map.get(it.cartId) ?? []), row]);
    }
    return map;
  }

  /** Envoie la relance (automatique ou manuelle) et note la date */
  async remind(tenant: Tenant, cart: Cart & { user?: { email: string; firstName: string | null; locale: string } | null }, promoCode: string | null) {
    const email = cart.user?.email ?? cart.email;
    if (!email || email.endsWith('@deleted.invalid')) return false;
    const lines = (await this.lines([cart.id])).get(cart.id) ?? [];
    if (!lines.length) return false;
    const path = cart.userId ? '/panier' : `/panier?reprendre=${cart.token}`;
    await this.notifications.notify(
      tenant.id,
      'cart.abandoned',
      { userId: cart.userId, email, locale: cart.user?.locale ?? tenant.defaultLocale, name: cart.user?.firstName ?? undefined },
      { customer: { firstName: cart.user?.firstName ?? '' }, cartUrl: await this.tenants.webUrl(tenant.id, path), items: lines, totalCents: lines.reduce((n, l) => n + l.totalCents, 0), promoCode },
      { category: 'marketing', url: '/panier' },
    );
    return true;
  }

  // ─── Admin ────────────────────────────────────────────────────────────────

  async list(tenantId: string, q: { page?: number; pageSize?: number; status?: string }) {
    const cfg = await this.settings(tenantId);
    const p = paginate(q.page, q.pageSize ?? 20);
    const idleSince = new Date(Date.now() - Math.min(cfg.hours, 1) * 3_600_000);
    const where = {
      tenantId,
      items: { some: {} },
      updatedAt: { lt: idleSince, gt: new Date(Date.now() - 30 * 86_400_000) },
      OR: [{ userId: { not: null } }, { email: { not: null } }],
      ...(q.status === 'reminded' ? { abandonedNotifiedAt: { not: null } } : q.status === 'waiting' ? { abandonedNotifiedAt: null } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.cart.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: p.skip, take: p.take, include: { user: { select: { email: true, firstName: true, lastName: true, locale: true } } } }),
      this.prisma.cart.count({ where }),
    ]);
    const lines = await this.lines(rows.map((r) => r.id));
    const items = await Promise.all(
      rows.map(async (c) => {
        const email = c.user?.email ?? c.email;
        const ls = lines.get(c.id) ?? [];
        const recovered = c.abandonedNotifiedAt
          ? await this.prisma.order.count({ where: { tenantId, status: { in: [...PAID] }, createdAt: { gt: c.abandonedNotifiedAt }, OR: [{ userId: c.userId ?? undefined }, { email: email ?? undefined }] } })
          : 0;
        return {
          id: c.id,
          email,
          name: `${c.user?.firstName ?? ''} ${c.user?.lastName ?? ''}`.trim() || null,
          isGuest: !c.userId,
          items: ls,
          totalCents: ls.reduce((n, l) => n + l.totalCents, 0),
          updatedAt: c.updatedAt,
          remindedAt: c.abandonedNotifiedAt,
          recovered: recovered > 0,
        };
      }),
    );
    return { ...paged(items, total, p.page, p.pageSize), settings: cfg };
  }

  /** Chiffres des 30 derniers jours */
  async stats(tenantId: string) {
    const cfg = await this.settings(tenantId);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const base = { tenantId, items: { some: {} }, OR: [{ userId: { not: null } }, { email: { not: null } }] };
    const [abandoned, reminded] = await Promise.all([
      this.prisma.cart.findMany({ where: { ...base, updatedAt: { gt: since, lt: new Date(Date.now() - cfg.hours * 3_600_000) } }, select: { id: true }, take: 2000 }),
      this.prisma.cart.findMany({ where: { ...base, abandonedNotifiedAt: { gt: since } }, include: { user: { select: { email: true } } }, take: 2000 }),
    ]);
    const lines = await this.lines(abandoned.map((c) => c.id));
    const abandonedValue = [...lines.values()].flat().reduce((n, l) => n + l.totalCents, 0);
    let recovered = 0;
    let recoveredCents = 0;
    for (const c of reminded) {
      const email = c.user?.email ?? c.email;
      const order = await this.prisma.order.findFirst({
        where: { tenantId, status: { in: [...PAID] }, createdAt: { gt: c.abandonedNotifiedAt!, lt: new Date(c.abandonedNotifiedAt!.getTime() + 7 * 86_400_000) }, OR: [{ userId: c.userId ?? undefined }, { email: email ?? undefined }] },
        select: { totalCents: true },
      });
      if (order) {
        recovered++;
        recoveredCents += order.totalCents;
      }
    }
    return { ...cfg, abandoned: abandoned.length, abandonedValueCents: abandonedValue, reminded: reminded.length, recovered, recoveredCents, recoveryRate: reminded.length ? Math.round((recovered / reminded.length) * 100) : 0 };
  }

  async remindNow(tenantId: string, id: string) {
    const cart = await this.prisma.cart.findFirst({ where: { id, tenantId }, include: { user: { select: { email: true, firstName: true, locale: true } } } });
    if (!cart) throw new NotFoundException('Panier introuvable');
    const tenant = await this.tenants.getById(tenantId);
    const cfg = await this.settings(tenantId);
    const sent = await this.remind(tenant, cart, cfg.promoCode);
    if (sent) await this.prisma.cart.update({ where: { id }, data: { abandonedNotifiedAt: new Date() } });
    return { sent };
  }
}

class AbandonedQuery extends PaginationQuery {
  @IsOptional() @IsString() status?: string;
}

@ApiTags('Admin · Paniers abandonnés')
@Roles('ADMIN', 'STAFF')
@RequirePermission('marketing')
@Controller('admin/carts')
export class AdminCartsController {
  constructor(private readonly abandoned: AbandonedCartsService) {}

  @Get('abandoned')
  list(@TenantId() tenantId: string, @Query() q: AbandonedQuery) {
    return this.abandoned.list(tenantId, q);
  }

  @Get('abandoned/stats')
  stats(@TenantId() tenantId: string) {
    return this.abandoned.stats(tenantId);
  }

  @Post('abandoned/:id/remind')
  @HttpCode(200)
  remind(@TenantId() tenantId: string, @Param('id') id: string, @Body() _body: Record<string, never>) {
    return this.abandoned.remindNow(tenantId, id);
  }
}
