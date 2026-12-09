import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paged, paginate } from '../../common/utils';
import { eur, frDate, type ExportSpec } from '../../common/utils/export-file';
import { STAFF_PERMISSIONS } from '../../common/types';
import { AuthService, toPublicUser } from '../auth/auth.service';
import type { CustomerQuery, InviteStaffDto, UpdateStaffDto } from './users.dto';

const PAID_STATUSES = ['PAID', 'PREPARING', 'SHIPPED', 'DELIVERED'] as const;

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  // ═════════════════════════ Clientes ═════════════════════════

  private customerWhere(tenantId: string, q: Partial<CustomerQuery>): Prisma.UserWhereInput {
    return {
      tenantId,
      role: 'CUSTOMER',
      deletedAt: null,
      ...(q.marketing !== undefined ? { marketingConsent: q.marketing } : {}),
      ...(q.withOrders ? { orders: { some: { status: { in: [...PAID_STATUSES] } } } } : {}),
      ...(q.q
        ? { OR: [{ email: { contains: q.q, mode: 'insensitive' } }, { firstName: { contains: q.q, mode: 'insensitive' } }, { lastName: { contains: q.q, mode: 'insensitive' } }, { phone: { contains: q.q } }] }
        : {}),
    };
  }

  /** Dépenses (boutique + rendez-vous, nettes des remboursements) et nombre de commandes payées, par cliente */
  private async orderStats(tenantId: string, userIds: string[]) {
    const stats = new Map<string, { orders: number; spentCents: number; lastOrderAt: Date | null }>();
    if (!userIds.length) return stats;
    const [rows, appts] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['userId'],
        where: { tenantId, userId: { in: userIds }, status: { in: [...PAID_STATUSES] } },
        _count: { _all: true },
        _sum: { totalCents: true, refundedCents: true },
        _max: { createdAt: true },
      }),
      this.prisma.appointment.groupBy({
        by: ['userId'],
        where: { tenantId, userId: { in: userIds }, OR: [{ depositPaidCents: { gt: 0 } }, { onSitePaidCents: { gt: 0 } }] },
        _sum: { depositPaidCents: true, depositRefundedCents: true, onSitePaidCents: true },
      }),
    ]);
    for (const r of rows) stats.set(r.userId!, { orders: r._count._all, spentCents: (r._sum.totalCents ?? 0) - (r._sum.refundedCents ?? 0), lastOrderAt: r._max.createdAt });
    for (const a of appts) {
      const cents = (a._sum.depositPaidCents ?? 0) - (a._sum.depositRefundedCents ?? 0) + (a._sum.onSitePaidCents ?? 0);
      const cur = stats.get(a.userId!) ?? { orders: 0, spentCents: 0, lastOrderAt: null };
      stats.set(a.userId!, { ...cur, spentCents: cur.spentCents + cents });
    }
    return stats;
  }

  async listCustomers(tenantId: string, q: CustomerQuery) {
    const p = paginate(q.page, q.pageSize ?? 30);
    const where = this.customerWhere(tenantId, q);
    const sort = q.sort ?? 'recent';

    // Tris sur les dépenses / nombre de commandes : calcul sur la liste filtrée puis pagination
    if (sort === 'spent' || sort === 'orders') {
      const all = await this.prisma.user.findMany({ where, select: { id: true } });
      const stats = await this.orderStats(tenantId, all.map((u) => u.id));
      const ranked = all.map((u) => u.id).sort((a, b) => (sort === 'spent' ? (stats.get(b)?.spentCents ?? 0) - (stats.get(a)?.spentCents ?? 0) : (stats.get(b)?.orders ?? 0) - (stats.get(a)?.orders ?? 0)));
      const pageIds = ranked.slice(p.skip, p.skip + p.take);
      const users = await this.prisma.user.findMany({ where: { id: { in: pageIds } } });
      const byId = new Map(users.map((u) => [u.id, u]));
      return paged(pageIds.map((id) => this.presentCustomer(byId.get(id)!, stats.get(id))), ranked.length, p.page, p.pageSize);
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({ where, orderBy: sort === 'name' ? [{ lastName: 'asc' }, { firstName: 'asc' }] : { createdAt: 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.user.count({ where }),
    ]);
    const stats = await this.orderStats(tenantId, users.map((u) => u.id));
    return paged(users.map((u) => this.presentCustomer(u, stats.get(u.id))), total, p.page, p.pageSize);
  }

  private presentCustomer(u: Prisma.UserGetPayload<object>, s?: { orders: number; spentCents: number; lastOrderAt: Date | null }) {
    return {
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      phone: u.phone,
      locale: u.locale,
      marketingConsent: u.marketingConsent,
      emailVerified: !!u.emailVerifiedAt,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      ordersCount: s?.orders ?? 0,
      spentCents: s?.spentCents ?? 0,
      lastOrderAt: s?.lastOrderAt ?? null,
    };
  }

  /** Fiche cliente : coordonnées, adresses, historique commandes & rendez-vous, notes privées */
  async getCustomer(tenantId: string, id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId, role: 'CUSTOMER' } });
    if (!user) throw new NotFoundException('Cliente introuvable');
    const [addresses, orders, appointments, reviews, stats] = await Promise.all([
      this.prisma.address.findMany({ where: { userId: id }, orderBy: { createdAt: 'asc' } }),
      this.prisma.order.findMany({ where: { tenantId, userId: id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, number: true, status: true, paymentStatus: true, totalCents: true, createdAt: true } }),
      this.prisma.appointment.findMany({ where: { tenantId, userId: id, status: { not: 'PENDING_PAYMENT' } }, orderBy: { startAt: 'desc' }, take: 50, include: { service: { select: { name: true } } } }),
      this.prisma.review.count({ where: { tenantId, userId: id } }),
      this.orderStats(tenantId, [id]),
    ]);
    const appointmentSummary = {
      total: appointments.length,
      completed: appointments.filter((a) => a.status === 'COMPLETED').length,
      noShows: appointments.filter((a) => a.status === 'NO_SHOW').length,
      cancelled: appointments.filter((a) => a.status === 'CANCELLED').length,
    };
    return {
      ...this.presentCustomer(user, stats.get(id)),
      civility: user.civility,
      adminNotes: user.adminNotes,
      loyaltyPoints: user.loyaltyPoints,
      addresses,
      orders,
      appointments: appointments.map((a) => ({ id: a.id, number: a.number, startAt: a.startAt, status: a.status, priceCents: a.priceCents, collectedCents: Math.max(0, a.depositPaidCents - a.depositRefundedCents) + a.onSitePaidCents, service: a.service })),
      appointmentSummary,
      reviewsCount: reviews,
    };
  }

  async setNotes(tenantId: string, id: string, adminNotes: string) {
    const res = await this.prisma.user.updateMany({ where: { id, tenantId, role: 'CUSTOMER' }, data: { adminNotes } });
    if (!res.count) throw new NotFoundException('Cliente introuvable');
    return { ok: true };
  }

  async exportCustomers(tenantId: string, q: Partial<CustomerQuery>): Promise<ExportSpec> {
    const users = await this.prisma.user.findMany({ where: this.customerWhere(tenantId, q), orderBy: { createdAt: 'asc' } });
    const stats = await this.orderStats(tenantId, users.map((u) => u.id));
    const rows = users.map((u) => ({
      email: u.email,
      prenom: u.firstName ?? '',
      nom: u.lastName ?? '',
      telephone: u.phone ?? '',
      langue: u.locale,
      newsletter: u.marketingConsent ? 'oui' : 'non',
      commandes: stats.get(u.id)?.orders ?? 0,
      depense_eur: ((stats.get(u.id)?.spentCents ?? 0) / 100).toFixed(2),
      inscrite_le: u.createdAt.toISOString().slice(0, 10),
    }));
    const totalSpent = rows.reduce((a, r) => a + Number(r.depense_eur), 0);
    const filters = [q.marketing ? 'Abonnées à la newsletter' : '', q.withOrders ? 'Avec commandes' : '', q.q ? `Recherche « ${q.q} »` : ''].filter(Boolean);
    return {
      rows,
      pdf: {
        title: 'Clientes',
        landscape: false,
        subtitle: filters.length ? filters.join(' · ') : 'Toutes les clientes',
        summary: [
          { label: 'Clientes', value: String(rows.length) },
          { label: 'Newsletter', value: String(rows.filter((r) => r.newsletter === 'oui').length) },
          { label: 'Dépensé au total', value: eur(totalSpent) },
        ],
        columns: [
          { key: 'nom', label: 'Cliente', w: 2.2, fmt: (_v, r) => `${r.prenom ?? ''} ${r.nom ?? ''}`.trim() || '—' },
          { key: 'email', label: 'E-mail', w: 3 },
          { key: 'telephone', label: 'Téléphone', w: 1.6 },
          { key: 'newsletter', label: 'Newsletter', w: 1.1, align: 'center', fmt: (v) => (v === 'oui' ? 'Oui' : 'Non') },
          { key: 'commandes', label: 'Cmd.', w: 0.8, align: 'right' },
          { key: 'depense_eur', label: 'Dépensé', w: 1.2, align: 'right', fmt: (v) => eur(v) },
          { key: 'inscrite_le', label: 'Inscrite le', w: 1.2, align: 'right', fmt: (v) => frDate(v) },
        ],
      },
    };
  }

  // ═════════════════════════ Équipe ═════════════════════════

  async listTeam(tenantId: string) {
    const rows = await this.prisma.user.findMany({ where: { tenantId, role: { in: ['ADMIN', 'STAFF'] } }, orderBy: [{ role: 'asc' }, { createdAt: 'asc' }] });
    return rows.map((u) => ({ ...toPublicUser(u), active: !u.deletedAt, invitationPending: !u.passwordHash && !u.googleId && !u.appleId }));
  }

  permissions() {
    return STAFF_PERMISSIONS;
  }

  private cleanPermissions(permissions?: string[]) {
    const unknown = (permissions ?? []).filter((p) => !(STAFF_PERMISSIONS as readonly string[]).includes(p));
    if (unknown.length) throw new BadRequestException(`Permissions inconnues : ${unknown.join(', ')}`);
    return [...new Set(permissions ?? [])];
  }

  private async inviterName(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    return u ? `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || u.email : undefined;
  }

  async invite(tenantId: string, dto: InviteStaffDto, invitedById: string) {
    const invitedBy = await this.inviterName(invitedById);
    return this.auth.invite(tenantId, { email: dto.email, role: dto.role, permissions: dto.role === 'STAFF' ? this.cleanPermissions(dto.permissions) : [], firstName: dto.firstName, lastName: dto.lastName }, invitedBy);
  }

  async updateStaff(tenantId: string, actorId: string, id: string, dto: UpdateStaffDto) {
    const member = await this.prisma.user.findFirst({ where: { id, tenantId, role: { in: ['ADMIN', 'STAFF'] } } });
    if (!member) throw new NotFoundException('Membre introuvable');
    if (member.id === actorId && (dto.active === false || (dto.role && dto.role !== member.role))) throw new ForbiddenException('Vous ne pouvez pas modifier votre propre rôle ni vous désactiver');

    const demoting = member.role === 'ADMIN' && ((dto.role && dto.role !== 'ADMIN') || dto.active === false);
    if (demoting) {
      const admins = await this.prisma.user.count({ where: { tenantId, role: 'ADMIN', deletedAt: null, NOT: { id } } });
      if (!admins) throw new ConflictException('Il doit rester au moins une administratrice');
    }
    const role = dto.role ?? member.role;
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        role,
        permissions: role === 'STAFF' ? (dto.permissions ? this.cleanPermissions(dto.permissions) : member.permissions) : [],
        ...(dto.active === false ? { deletedAt: new Date() } : {}),
        ...(dto.active === true ? { deletedAt: null } : {}),
      },
    });
    if (dto.active === false || dto.role || dto.permissions) await this.auth.logoutAll(id); // droits à jour à la prochaine connexion
    return toPublicUser(updated);
  }

  async resendInvitation(tenantId: string, id: string, invitedById: string) {
    const member = await this.prisma.user.findFirst({ where: { id, tenantId, role: { in: ['ADMIN', 'STAFF'] } } });
    if (!member) throw new NotFoundException('Membre introuvable');
    await this.auth.sendInvitation(member, await this.inviterName(invitedById));
    return { sent: true };
  }
}
