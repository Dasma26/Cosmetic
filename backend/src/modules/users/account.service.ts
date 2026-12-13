import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma/prisma.service';
import { randomToken } from '../../common/utils';
import { SavedAddressDto, normalizeAddress, validatePostalCode } from '../../common/dto/address.dto';
import { toPublicUser } from '../auth/auth.service';
import { BookingService } from '../booking/booking.service';
import type { NotificationPrefsDto, UpdateProfileDto } from './users.dto';

const OPEN_ORDER_STATUSES = ['PAID', 'PREPARING', 'SHIPPED'] as const;
const MAX_ADDRESSES = 10;

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
  ) {}

  // ─── Profil ────────────────────────────────────────────────────────────────

  async profile(userId: string) {
    return toPublicUser(await this.prisma.user.findUniqueOrThrow({ where: { id: userId } }));
  }

  /** Accueil « Mon compte » : prochain rendez-vous, dernières commandes, notifications non lues */
  async overview(tenantId: string, userId: string) {
    const [user, nextAppointment, lastOrders, unread, ordersCount] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      this.prisma.appointment.findFirst({ where: { tenantId, userId, status: { in: ['PENDING', 'CONFIRMED'] }, startAt: { gte: new Date() } }, orderBy: { startAt: 'asc' }, include: { service: { select: { name: true, slug: true } } } }),
      this.prisma.order.findMany({ where: { tenantId, userId, status: { not: 'PENDING_PAYMENT' } }, orderBy: { createdAt: 'desc' }, take: 3, select: { id: true, number: true, status: true, totalCents: true, createdAt: true } }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.order.count({ where: { tenantId, userId, status: { not: 'PENDING_PAYMENT' } } }),
    ]);
    return {
      user: { firstName: user.firstName, lastName: user.lastName, email: user.email, loyaltyPoints: user.loyaltyPoints, memberSince: user.createdAt },
      nextAppointment: nextAppointment ? { id: nextAppointment.id, number: nextAppointment.number, startAt: nextAppointment.startAt, status: nextAppointment.status, service: nextAppointment.service } : null,
      lastOrders,
      ordersCount,
      unreadNotifications: unread,
    };
  }

  async updateProfile(tenantId: string, userId: string, dto: UpdateProfileDto) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    if (dto.locale && !tenant.locales.includes(dto.locale)) throw new BadRequestException('Langue non disponible');
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.civility !== undefined ? { civility: dto.civility } : {}),
        ...(dto.firstName !== undefined ? { firstName: dto.firstName.trim() } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.locale !== undefined ? { locale: dto.locale } : {}),
        ...(dto.theme !== undefined ? { theme: dto.theme } : {}),
        ...(dto.marketingConsent !== undefined ? { marketingConsent: dto.marketingConsent } : {}),
      },
    });
    if (dto.marketingConsent !== undefined) await this.syncNewsletter(tenantId, user.email, user.locale, dto.marketingConsent);
    return toPublicUser(user);
  }

  /** Le consentement donné dans le compte (connectée) vaut inscription ; son retrait désinscrit */
  private async syncNewsletter(tenantId: string, email: string, locale: string, consent: boolean) {
    const existing = await this.prisma.newsletterSubscriber.findUnique({ where: { tenantId_email: { tenantId, email } } });
    if (consent) {
      if (!existing) await this.prisma.newsletterSubscriber.create({ data: { tenantId, email, locale, status: 'SUBSCRIBED', confirmedAt: new Date(), token: randomToken(24) } });
      else if (existing.status !== 'SUBSCRIBED') await this.prisma.newsletterSubscriber.update({ where: { id: existing.id }, data: { status: 'SUBSCRIBED', confirmedAt: new Date() } });
    } else if (existing && existing.status !== 'UNSUBSCRIBED') {
      await this.prisma.newsletterSubscriber.update({ where: { id: existing.id }, data: { status: 'UNSUBSCRIBED' } });
    }
  }

  // ─── Préférences de notification ───────────────────────────────────────────

  async preferences(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const stored = (user.notificationPrefs ?? {}) as Record<string, { email?: boolean; push?: boolean }>;
    const cat = (k: string) => ({ email: stored[k]?.email ?? true, push: stored[k]?.push ?? true });
    return { orders: cat('orders'), appointments: cat('appointments'), stock: cat('stock'), marketing: { email: stored.marketing?.email ?? user.marketingConsent, push: stored.marketing?.push ?? false } };
  }

  async updatePreferences(userId: string, dto: NotificationPrefsDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const current = (user.notificationPrefs ?? {}) as Record<string, object>;
    const next = { ...current };
    for (const [k, v] of Object.entries(dto)) if (v) next[k] = { ...(current[k] ?? {}), ...v };
    await this.prisma.user.update({ where: { id: userId }, data: { notificationPrefs: next } });
    return this.preferences(userId);
  }

  // ─── Carnet d'adresses ─────────────────────────────────────────────────────

  addresses(tenantId: string, userId: string) {
    return this.prisma.address.findMany({ where: { tenantId, userId }, orderBy: [{ isDefaultShipping: 'desc' }, { createdAt: 'asc' }] });
  }

  async createAddress(tenantId: string, userId: string, dto: SavedAddressDto) {
    const postalError = validatePostalCode(dto.country, dto.postalCode);
    if (postalError) throw new BadRequestException(postalError);
    const count = await this.prisma.address.count({ where: { tenantId, userId } });
    if (count >= MAX_ADDRESSES) throw new ConflictException(`Vous pouvez enregistrer ${MAX_ADDRESSES} adresses au maximum`);
    const first = count === 0;
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefaultShipping) await tx.address.updateMany({ where: { tenantId, userId }, data: { isDefaultShipping: false } });
      if (dto.isDefaultBilling) await tx.address.updateMany({ where: { tenantId, userId }, data: { isDefaultBilling: false } });
      return tx.address.create({
        data: { ...normalizeAddress(dto), tenantId, userId, label: dto.label?.trim() || null, isDefaultShipping: first || !!dto.isDefaultShipping, isDefaultBilling: first || !!dto.isDefaultBilling },
      });
    });
  }

  async updateAddress(tenantId: string, userId: string, id: string, dto: SavedAddressDto) {
    const existing = await this.prisma.address.findFirst({ where: { id, tenantId, userId } });
    if (!existing) throw new NotFoundException('Adresse introuvable');
    const postalError = validatePostalCode(dto.country, dto.postalCode);
    if (postalError) throw new BadRequestException(postalError);
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefaultShipping) await tx.address.updateMany({ where: { tenantId, userId, NOT: { id } }, data: { isDefaultShipping: false } });
      if (dto.isDefaultBilling) await tx.address.updateMany({ where: { tenantId, userId, NOT: { id } }, data: { isDefaultBilling: false } });
      return tx.address.update({
        where: { id },
        data: {
          ...normalizeAddress(dto),
          label: dto.label?.trim() || null,
          ...(dto.isDefaultShipping !== undefined ? { isDefaultShipping: dto.isDefaultShipping || existing.isDefaultShipping } : {}),
          ...(dto.isDefaultBilling !== undefined ? { isDefaultBilling: dto.isDefaultBilling || existing.isDefaultBilling } : {}),
        },
      });
    });
  }

  async setDefaultAddress(tenantId: string, userId: string, id: string, kind: 'shipping' | 'billing') {
    const existing = await this.prisma.address.findFirst({ where: { id, tenantId, userId } });
    if (!existing) throw new NotFoundException('Adresse introuvable');
    const field = kind === 'shipping' ? 'isDefaultShipping' : 'isDefaultBilling';
    await this.prisma.$transaction([
      this.prisma.address.updateMany({ where: { tenantId, userId }, data: { [field]: false } }),
      this.prisma.address.update({ where: { id }, data: { [field]: true } }),
    ]);
    return this.addresses(tenantId, userId);
  }

  async removeAddress(tenantId: string, userId: string, id: string) {
    const existing = await this.prisma.address.findFirst({ where: { id, tenantId, userId } });
    if (!existing) throw new NotFoundException('Adresse introuvable');
    await this.prisma.address.delete({ where: { id } });
    // Une autre adresse reprend le rôle d'adresse par défaut
    const rest = await this.prisma.address.findMany({ where: { tenantId, userId }, orderBy: { createdAt: 'asc' } });
    if (rest.length) {
      if (existing.isDefaultShipping && !rest.some((a) => a.isDefaultShipping)) await this.prisma.address.update({ where: { id: rest[0].id }, data: { isDefaultShipping: true } });
      if (existing.isDefaultBilling && !rest.some((a) => a.isDefaultBilling)) await this.prisma.address.update({ where: { id: rest[0].id }, data: { isDefaultBilling: true } });
    }
    return this.addresses(tenantId, userId);
  }

  // ─── RGPD ──────────────────────────────────────────────────────────────────

  /** Export de toutes les données de la personne (droit d'accès / portabilité) */
  async exportData(tenantId: string, userId: string) {
    const [user, addresses, orders, appointments, reviews, wishlist, notifications] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId } }),
      this.prisma.address.findMany({ where: { userId } }),
      this.prisma.order.findMany({ where: { tenantId, userId }, include: { items: true, shipments: true } }),
      this.prisma.appointment.findMany({ where: { tenantId, userId }, include: { service: { select: { name: true } } } }),
      this.prisma.review.findMany({ where: { tenantId, userId } }),
      this.prisma.wishlistItem.findMany({ where: { userId }, include: { product: { select: { name: true, slug: true } } } }),
      this.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 200 }),
    ]);
    const reseller = await this.prisma.resellerProfile.findFirst({ where: { tenantId, userId }, omit: { adminNotes: true } });
    return { exportedAt: new Date().toISOString(), profile: toPublicUser(user), addresses, orders, appointments, reviews, wishlist, notifications, reseller };
  }

  /**
   * Suppression du compte : les données personnelles sont effacées, mais les commandes et factures sont conservées
   * (obligation comptable de 10 ans) sans lien avec un compte actif.
   */
  async deleteAccount(tenantId: string, userId: string, password?: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.role !== 'CUSTOMER') throw new ConflictException('Un compte de l’équipe se supprime depuis la gestion de l’équipe');
    if (user.passwordHash) {
      if (!password || !(await argon2.verify(user.passwordHash, password))) throw new UnauthorizedException('Mot de passe incorrect');
    }
    const open = await this.prisma.order.count({ where: { tenantId, userId, status: { in: [...OPEN_ORDER_STATUSES] } } });
    if (open) throw new ConflictException('Vous avez des commandes en cours de traitement : la suppression sera possible après leur livraison.');

    // Rendez-vous à venir : annulés selon la politique habituelle (acompte remboursé si dans les délais)
    const upcoming = await this.prisma.appointment.findMany({ where: { tenantId, userId, status: { in: ['PENDING', 'CONFIRMED'] }, startAt: { gte: new Date() } }, select: { id: true } });
    for (const a of upcoming) await this.booking.cancelByCustomer(tenantId, userId, a.id, 'Suppression du compte').catch(() => undefined);

    const anonymous = `deleted-${user.id}@deleted.invalid`;
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId } }),
      this.prisma.passkey.deleteMany({ where: { userId } }),
      this.prisma.authToken.deleteMany({ where: { userId } }),
      this.prisma.address.deleteMany({ where: { userId } }),
      this.prisma.pushSubscription.deleteMany({ where: { userId } }),
      this.prisma.notification.deleteMany({ where: { userId } }),
      this.prisma.wishlistItem.deleteMany({ where: { userId } }),
      this.prisma.review.deleteMany({ where: { userId } }),
      this.prisma.cart.deleteMany({ where: { userId } }),
      this.prisma.newsletterSubscriber.deleteMany({ where: { tenantId, email: user.email } }),
      this.prisma.resellerProfile.deleteMany({ where: { tenantId, OR: [{ userId }, { email: user.email }] } }),
      this.prisma.appointment.updateMany({ where: { tenantId, userId }, data: { customerName: 'Compte supprimé', customerEmail: '', customerPhone: null, customerNotes: null, inspirationUrls: [] } }),
      this.prisma.user.update({
        where: { id: userId },
        data: { email: anonymous, firstName: null, lastName: null, civility: null, phone: null, passwordHash: null, googleId: null, appleId: null, twoFactorSecret: null, twoFactorEnabled: false, adminNotes: null, notificationPrefs: {}, marketingConsent: false, deletedAt: new Date() },
      }),
    ]);
    return { deleted: true };
  }
}
