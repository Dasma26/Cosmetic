import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AuthTokenType, Role, Tenant, User } from '@prisma/client';
import * as argon2 from 'argon2';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { authenticator } from 'otplib';
import * as QRCode from 'qrcode';
import { PrismaService } from '../../prisma/prisma.service';
import { randomToken, sha256 } from '../../common/utils';
import type { AccessTokenPayload } from '../../common/guards/auth.guard';
import { NotificationsService } from '../notifications/notifications.service';
import { CartService } from '../cart/cart.service';
import { TenantsService } from '../tenants/tenants.service';
import type { RegisterDto } from './auth.dto';

export interface SessionMeta {
  ip?: string;
  userAgent?: string;
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export type PublicUser = Omit<User, 'passwordHash' | 'twoFactorSecret' | 'googleId' | 'appleId'> & { hasPassword: boolean; hasGoogle: boolean; hasApple: boolean };

export function toPublicUser(user: User): PublicUser {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash, twoFactorSecret, googleId, appleId, ...rest } = user;
  return { ...rest, hasPassword: !!passwordHash, hasGoogle: !!googleId, hasApple: !!appleId };
}

export interface SocialOptions {
  cartToken?: string;
  locale?: string;
}

const ADMIN_ROLES: Role[] = ['ADMIN', 'STAFF', 'SUPER_ADMIN'];
/** Tolérance de réutilisation d'un jeton de rafraîchissement qui vient d'être remplacé (plusieurs onglets) */
const REFRESH_REUSE_GRACE_MS = 30_000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private google?: OAuth2Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly cart: CartService,
    private readonly tenants: TenantsService,
  ) {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (clientId) this.google = new OAuth2Client(clientId);
    authenticator.options = { window: 1 };
  }

  // ─── Inscription / connexion ───────────────────────────────────────────────

  async register(tenant: Tenant, dto: RegisterDto, meta: SessionMeta): Promise<AuthResult> {
    const exists = await this.prisma.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email: dto.email } } });
    if (exists && !exists.deletedAt) throw new ConflictException('Un compte existe déjà avec cette adresse e-mail');

    const user = await this.prisma.user.create({
      data: {
        tenantId: tenant.id,
        email: dto.email,
        passwordHash: await argon2.hash(dto.password, { type: argon2.argon2id }),
        firstName: dto.firstName,
        lastName: dto.lastName,
        civility: dto.civility,
        phone: dto.phone,
        locale: dto.locale && tenant.locales.includes(dto.locale) ? dto.locale : tenant.defaultLocale,
        marketingConsent: dto.marketingConsent ?? false,
        role: 'CUSTOMER',
      },
    });

    await this.sendVerification(user);
    await this.notifications.notify(tenant.id, 'auth.welcome', this.recipient(user), { customer: user }, { category: 'account', push: false });
    if (dto.cartToken) await this.cart.attachGuestCart(tenant.id, user.id, dto.cartToken).catch(() => undefined);
    return this.issueTokens(user, meta);
  }

  async login(tenant: Tenant | undefined, email: string, password: string, meta: SessionMeta, cartToken?: string) {
    const user = await this.findForLogin(tenant?.id, email);
    if (!user?.passwordHash || !(await argon2.verify(user.passwordHash, password))) {
      throw new UnauthorizedException('E-mail ou mot de passe incorrect');
    }
    if (user.deletedAt) throw new UnauthorizedException('Compte supprimé');

    if (user.twoFactorEnabled) {
      const challengeToken = await this.jwt.signAsync({ sub: user.id, typ: '2fa' }, { expiresIn: '5m' });
      return { twoFactorRequired: true as const, challengeToken };
    }
    if (cartToken && tenant) await this.cart.attachGuestCart(tenant.id, user.id, cartToken).catch(() => undefined);
    return this.issueTokens(user, meta);
  }

  async verifyTwoFactorChallenge(challengeToken: string, code: string, meta: SessionMeta) {
    let payload: { sub: string; typ: string };
    try {
      payload = await this.jwt.verifyAsync(challengeToken);
    } catch {
      throw new UnauthorizedException('Vérification expirée, reconnectez-vous');
    }
    if (payload.typ !== '2fa') throw new UnauthorizedException();
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: payload.sub } });
    if (!user.twoFactorSecret || !authenticator.verify({ token: code, secret: user.twoFactorSecret })) {
      throw new UnauthorizedException('Code de vérification incorrect');
    }
    return this.issueTokens(user, meta);
  }

  async loginWithGoogle(tenant: Tenant, idToken: string, meta: SessionMeta, opts: SocialOptions) {
    if (!this.google) throw new BadRequestException('Connexion Google non configurée');
    const ticket = await this.google
      .verifyIdToken({ idToken, audience: this.config.get('GOOGLE_CLIENT_ID') })
      .catch(() => {
        throw new UnauthorizedException('Jeton Google invalide');
      });
    const p = ticket.getPayload();
    if (!p?.email || !p.email_verified) throw new UnauthorizedException('Adresse Google non vérifiée');
    return this.socialSignIn(tenant, { provider: 'google', sub: p.sub, email: p.email, firstName: p.given_name, lastName: p.family_name }, meta, opts);
  }

  /**
   * « Se connecter avec Apple » : le jeton signé par Apple est vérifié avec ses clés publiques (JWKS).
   * Apple n'envoie le prénom et le nom qu'à la TOUTE PREMIÈRE autorisation (le site les transmet alors) et
   * peut masquer l'adresse (…@privaterelay.appleid.com) : le compte est donc retrouvé d'abord par l'identifiant Apple.
   */
  async loginWithApple(tenant: Tenant, idToken: string, meta: SessionMeta, opts: SocialOptions & { firstName?: string; lastName?: string }) {
    const audiences = this.appleAudiences();
    if (!audiences.length) throw new BadRequestException('Connexion Apple non configurée');
    const p = await jwtVerify(idToken, this.appleKeys(), { issuer: 'https://appleid.apple.com', audience: audiences })
      .then((r) => r.payload as { sub?: string; email?: string; email_verified?: boolean | string })
      .catch(() => {
        throw new UnauthorizedException('Jeton Apple invalide ou expiré');
      });
    if (!p.sub) throw new UnauthorizedException('Jeton Apple invalide');
    const verified = p.email_verified === true || p.email_verified === 'true';
    return this.socialSignIn(
      tenant,
      { provider: 'apple', sub: p.sub, email: p.email && verified ? p.email : undefined, firstName: opts.firstName?.trim().slice(0, 80), lastName: opts.lastName?.trim().slice(0, 80) },
      meta,
      opts,
    );
  }

  /** Identifiants Apple acceptés : Services ID du site (+ identifiant d'une future application iOS), séparés par des virgules */
  private appleAudiences() {
    return (this.config.get<string>('APPLE_CLIENT_ID') ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  }

  private appleJwks?: ReturnType<typeof createRemoteJWKSet>;
  private appleKeys() {
    // Clés publiques d'Apple, gardées en cache et renouvelées automatiquement quand Apple en change
    this.appleJwks ??= createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'), { cooldownDuration: 60_000 });
    return this.appleJwks;
  }

  /** Connexion ou création de compte via un fournisseur d'identité (Google, Apple) */
  private async socialSignIn(
    tenant: Tenant,
    id: { provider: 'google' | 'apple'; sub: string; email?: string; firstName?: string; lastName?: string },
    meta: SessionMeta,
    opts: SocialOptions,
  ) {
    const email = id.email?.toLowerCase();
    const idField = id.provider === 'google' ? 'googleId' : 'appleId';

    let user = await this.prisma.user.findFirst({ where: { tenantId: tenant.id, [idField]: id.sub } });
    if (!user && email) user = await this.prisma.user.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } } });
    if (!user) {
      if (!email) {
        throw new BadRequestException(
          id.provider === 'apple'
            ? "Apple n'a pas transmis votre adresse e-mail. Dans Réglages › Identifiant Apple › Se connecter avec Apple, retirez la boutique puis réessayez."
            : 'Adresse e-mail indisponible',
        );
      }
      user = await this.prisma.user.create({
        data: {
          tenantId: tenant.id,
          email,
          [idField]: id.sub,
          emailVerifiedAt: new Date(),
          firstName: id.firstName || undefined,
          lastName: id.lastName || undefined,
          locale: opts.locale && tenant.locales.includes(opts.locale) ? opts.locale : tenant.defaultLocale,
        },
      });
      await this.notifications.notify(tenant.id, 'auth.welcome', this.recipient(user), { customer: user }, { category: 'account', push: false });
    } else if (user[idField] !== id.sub || !user.emailVerifiedAt || (!user.firstName && id.firstName)) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          [idField]: id.sub,
          // L'adresse n'est confirmée que si le fournisseur l'a fournie et qu'elle correspond au compte
          emailVerifiedAt: user.emailVerifiedAt ?? (email === user.email ? new Date() : undefined),
          firstName: user.firstName ?? (id.firstName || undefined),
          lastName: user.lastName ?? (id.lastName || undefined),
        },
      });
    }
    if (user.deletedAt) throw new UnauthorizedException('Compte supprimé');
    if (user.twoFactorEnabled) {
      const challengeToken = await this.jwt.signAsync({ sub: user.id, typ: '2fa' }, { expiresIn: '5m' });
      return { twoFactorRequired: true as const, challengeToken };
    }
    if (opts.cartToken) await this.cart.attachGuestCart(tenant.id, user.id, opts.cartToken).catch(() => undefined);
    return this.issueTokens(user, meta);
  }

  // ─── Jetons ────────────────────────────────────────────────────────────────

  async issueTokens(user: User, meta: SessionMeta): Promise<AuthResult> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      tid: user.tenantId,
      role: user.role,
      perms: user.permissions,
      email: user.email,
      typ: 'access',
    };
    const accessToken = await this.jwt.signAsync(payload);
    const refreshToken = randomToken(48);
    const refreshExpiresAt = new Date(Date.now() + this.config.get<number>('REFRESH_TTL_DAYS', 30) * 86_400_000);

    await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: sha256(refreshToken),
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 250),
        expiresAt: refreshExpiresAt,
      },
    });
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return { user: toPublicUser(user), accessToken, refreshToken, refreshExpiresAt };
  }

  /** Rotation du jeton de rafraîchissement : l'ancien est révoqué à chaque usage. */
  async refresh(refreshToken: string, meta: SessionMeta): Promise<AuthResult> {
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: sha256(refreshToken) },
      include: { user: true },
    });
    if (!session || session.expiresAt < new Date() || session.user.deletedAt) {
      throw new UnauthorizedException('Session expirée');
    }
    if (session.revokedAt) {
      // Deux onglets (ou l'app + le site) qui se rafraîchissent au même instant présentent le même jeton :
      // dans les 30 s qui suivent sa rotation, ce n'est pas un vol → nouvelle session, sans tout déconnecter.
      if (Date.now() - session.revokedAt.getTime() < REFRESH_REUSE_GRACE_MS) return this.issueTokens(session.user, meta);
      // Réponse perdue : l'application installée (PWA) a été mise en veille pendant le renouvellement, le téléphone n'a
      // jamais reçu le nouveau cookie. Si la session qui a remplacé ce jeton n'a JAMAIS servi depuis, et vient du même
      // appareil, c'est le même utilisateur qui revient : on remplace cette session orpheline au lieu de tout déconnecter.
      const orphan = await this.prisma.session.findFirst({
        where: {
          userId: session.userId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          userAgent: session.userAgent,
          createdAt: { gte: new Date(session.revokedAt.getTime() - 5_000), lte: new Date(session.revokedAt.getTime() + 5_000) },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (orphan) {
        const claimed = await this.prisma.session.updateMany({ where: { id: orphan.id, revokedAt: null }, data: { revokedAt: new Date() } });
        if (claimed.count) {
          this.logger.log(`Session de ${session.userId} reprise après une réponse perdue (appareil mis en veille)`);
          return this.issueTokens(session.user, meta);
        }
      }
      // Réutilisation tardive d'un jeton déjà consommé : vol probable → on révoque toutes les sessions par précaution
      await this.prisma.session.updateMany({ where: { userId: session.userId, revokedAt: null }, data: { revokedAt: new Date() } });
      this.logger.warn(`Réutilisation de refresh token détectée pour ${session.userId}`);
      throw new UnauthorizedException('Session expirée');
    }
    // Rotation : l'ancien jeton est révoqué (une requête simultanée relève de la tolérance ci-dessus)
    await this.prisma.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date() } });
    return this.issueTokens(session.user, meta);
  }

  async logout(refreshToken?: string) {
    if (!refreshToken) return;
    await this.prisma.session.updateMany({
      where: { refreshTokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async logoutAll(userId: string) {
    await this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  // ─── E-mail & mot de passe ─────────────────────────────────────────────────

  async sendVerification(user: User) {
    if (user.emailVerifiedAt || !user.tenantId) return;
    const token = await this.createToken(user.id, 'EMAIL_VERIFY', 48);
    await this.notifications.notify(
      user.tenantId,
      'auth.verify',
      this.recipient(user),
      { customer: user, link: await this.tenants.webUrl(user.tenantId, `/compte/verification?token=${token}`) },
      { category: 'account', push: false },
    );
  }

  async verifyEmail(token: string) {
    const record = await this.consumeToken(token, 'EMAIL_VERIFY');
    await this.prisma.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
    return { verified: true };
  }

  async forgotPassword(tenantId: string | undefined, email: string) {
    const user = await this.findForLogin(tenantId, email);
    // Réponse identique que le compte existe ou non (pas d'énumération d'adresses)
    if (user && !user.deletedAt) {
      const token = await this.createToken(user.id, 'PASSWORD_RESET', 2);
      const path = ADMIN_ROLES.includes(user.role) ? '/admin/reinitialiser' : '/compte/reinitialiser';
      if (user.tenantId) {
        await this.notifications.notify(
          user.tenantId,
          'auth.reset',
          this.recipient(user),
          { customer: user, link: await this.tenants.webUrl(user.tenantId, `${path}?token=${token}`) },
          { category: 'account', push: false },
        );
      }
    }
    return { sent: true };
  }

  async resetPassword(token: string, password: string) {
    const record = await this.consumeToken(token, 'PASSWORD_RESET');
    await this.prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: await argon2.hash(password, { type: argon2.argon2id }), emailVerifiedAt: new Date() },
    });
    await this.logoutAll(record.userId);
    // Alerte de sécurité : prévient la propriétaire du compte que son mot de passe vient de changer
    const owner = await this.prisma.user.findUnique({ where: { id: record.userId } });
    if (owner?.tenantId) {
      await this.notifications.notify(owner.tenantId, 'auth.password_changed', this.recipient(owner), { customer: owner }, { category: 'account', push: false });
    }
    return { reset: true };
  }

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash && !(await argon2.verify(user.passwordHash, current))) {
      throw new BadRequestException('Mot de passe actuel incorrect');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await argon2.hash(next, { type: argon2.argon2id }) } });
    return { changed: true };
  }

  /** Invitation d'une administratrice ou collaboratrice : e-mail avec lien de création du mot de passe. */
  async invite(tenantId: string, data: { email: string; role: Role; permissions?: string[]; firstName?: string; lastName?: string }, invitedBy?: string) {
    const email = data.email.trim().toLowerCase();
    let user = await this.prisma.user.findUnique({ where: { tenantId_email: { tenantId, email } } });
    if (user && user.role === 'CUSTOMER' && data.role !== 'CUSTOMER') {
      user = await this.prisma.user.update({ where: { id: user.id }, data: { role: data.role, permissions: data.permissions ?? [] } });
    } else if (!user) {
      user = await this.prisma.user.create({
        data: { tenantId, email, role: data.role, permissions: data.permissions ?? [], firstName: data.firstName, lastName: data.lastName },
      });
    } else if (user.role !== 'CUSTOMER') {
      throw new ConflictException('Cette personne fait déjà partie de l’équipe');
    }
    await this.sendInvitation(user, invitedBy);
    return toPublicUser(user);
  }

  /** (Re)envoie le lien de création de mot de passe d'un membre de l'équipe (valable 72 h) */
  async sendInvitation(user: User, invitedBy?: string) {
    if (!user.tenantId) throw new BadRequestException('Compte sans boutique');
    const token = await this.createToken(user.id, 'PASSWORD_RESET', 72);
    await this.notifications.notify(
      user.tenantId,
      'staff.invite',
      this.recipient(user),
      { customer: user, link: await this.tenants.webUrl(user.tenantId, `/admin/reinitialiser?token=${token}&invite=1`), invitedBy },
      { category: 'account', push: false },
    );
  }

  /** Lien pour choisir (ou redéfinir) son mot de passe, envoyé dans un e-mail d'invitation */
  async passwordLink(user: User, path: string, hours: number, extra = '') {
    if (!user.tenantId) throw new BadRequestException('Compte sans boutique');
    const token = await this.createToken(user.id, 'PASSWORD_RESET', hours);
    return this.tenants.webUrl(user.tenantId, `${path}?token=${token}${extra}`);
  }

  // ─── Double authentification (admin) ───────────────────────────────────────

  async setupTwoFactor(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.role === 'CUSTOMER') throw new ForbiddenException();
    const secret = authenticator.generateSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: secret, twoFactorEnabled: false } });
    const otpauthUrl = authenticator.keyuri(user.email, 'Les Soins Dasma', secret);
    return { secret, otpauthUrl, qrCodeDataUrl: await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 240 }) };
  }

  async enableTwoFactor(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.twoFactorSecret || !authenticator.verify({ token: code, secret: user.twoFactorSecret })) {
      throw new BadRequestException('Code incorrect');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
    return { enabled: true };
  }

  async disableTwoFactor(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.twoFactorSecret || !authenticator.verify({ token: code, secret: user.twoFactorSecret })) {
      throw new BadRequestException('Code incorrect');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: false, twoFactorSecret: null } });
    return { enabled: false };
  }

  // ─── Utilitaires ───────────────────────────────────────────────────────────

  private async findForLogin(tenantId: string | undefined, email: string) {
    const normalized = email.trim().toLowerCase();
    if (tenantId) {
      const user = await this.prisma.user.findUnique({ where: { tenantId_email: { tenantId, email: normalized } } });
      if (user) return user;
    }
    // Super-admin plateforme (sans boutique)
    return this.prisma.user.findFirst({ where: { tenantId: null, email: normalized, role: 'SUPER_ADMIN' } });
  }

  private async createToken(userId: string, type: AuthTokenType, hours: number) {
    const token = randomToken(32);
    await this.prisma.authToken.create({
      data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + hours * 3_600_000) },
    });
    return token;
  }

  private async consumeToken(token: string, type: AuthTokenType) {
    const record = await this.prisma.authToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!record || record.type !== type || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('Lien invalide ou expiré');
    }
    await this.prisma.authToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });
    return record;
  }

  private recipient(user: User) {
    return { userId: user.id, email: user.email, locale: user.locale, name: user.firstName ?? undefined };
  }
}
