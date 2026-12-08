import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Passkey, Tenant } from '@prisma/client';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { PrismaService } from '../../prisma/prisma.service';
import type { AppRequest } from '../../common/types';
import { CartService } from '../cart/cart.service';
import { AuthService, type SessionMeta } from './auth.service';

/** Gestionnaires de clés les plus courants (identifiant AAGUID → nom lisible) */
const PROVIDERS: Record<string, string> = {
  'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'Trousseau iCloud',
  'dd4ec289-e01d-41c9-bb89-70fa845d4bf2': 'Trousseau iCloud',
  'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Gestionnaire de mots de passe Google',
  'adce0002-35bc-c60a-648b-0b25f1f05503': 'Chrome',
  '08987058-cadc-4b81-b6e1-30de50dcbe96': 'Windows Hello',
  '9ddd1817-af5a-4672-a2b9-3e3dd95000a9': 'Windows Hello',
  '6028b017-b1d4-4c02-b4b3-afcdafc96bb2': 'Windows Hello',
  '53414d53-554e-4700-0000-000000000000': 'Samsung Pass',
  'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
  'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
  '531126d6-e717-415c-9320-3d9aa6981239': 'Dashlane',
  'b84e4048-15dc-4dd0-8640-f4f60813c8af': 'NordPass',
  '0ea242b4-43c4-4a1b-8b17-dd6d0b6baec6': 'Keeper',
  'f3809540-7f14-49c1-a8b3-8f813b225541': 'Enpass',
  'cb69481e-8ff7-4039-93ec-0a2729a154a8': 'YubiKey',
  'ee882879-721c-4913-9775-3dfcce97072a': 'YubiKey',
};

/** Appareil déduit du navigateur (« iPhone », « Mac », « Android »…) */
function deviceOf(ua = '') {
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Téléphone Android' : 'Tablette Android';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'PC Windows';
  if (/Linux/i.test(ua)) return 'Ordinateur Linux';
  return 'Appareil';
}

const CHALLENGE_TTL = '5m';

interface ChallengePayload {
  typ: 'pk-reg' | 'pk-auth';
  ch: string;
  o: string;
  rp: string;
  sub?: string;
  tid?: string | null;
}

/**
 * Clés d'accès (passkeys, norme WebAuthn) : connexion par Face ID, Touch ID, empreinte ou code de l'appareil.
 *  - aucune donnée biométrique ne quitte le téléphone : seule une signature est envoyée, vérifiée avec la clé publique ;
 *  - la clé est liée au nom de domaine du site : un faux site ne peut pas s'en servir (hameçonnage impossible) ;
 *  - c'est une double authentification à elle seule (appareil + visage/empreinte) : pas de code à 6 chiffres en plus.
 * Le défi est signé (JWT de 5 min) et ne peut servir qu'une fois.
 */
@Injectable()
export class PasskeyService {
  private readonly logger = new Logger(PasskeyService.name);
  /** Défis déjà utilisés (anti-rejeu), purgés à l'expiration */
  private readonly used = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
    private readonly cart: CartService,
  ) {}

  // ─── Enregistrement (utilisatrice connectée) ──────────────────────────────

  async registrationOptions(req: AppRequest, userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { passkeys: { select: { credentialId: true, transports: true } } } });
    const { origin, rpID } = await this.relyingParty(req);
    const options = await generateRegistrationOptions({
      rpName: req.tenant?.name ?? 'Les Soins Dasma',
      rpID,
      userName: user.email,
      userDisplayName: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email,
      userID: new TextEncoder().encode(user.id),
      attestationType: 'none',
      // Clé « découvrable » : connexion sans même taper l'e-mail ; vérification du visage / de l'empreinte obligatoire
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      excludeCredentials: user.passkeys.map((p) => ({ id: p.credentialId, transports: p.transports })),
      timeout: 120_000,
    });
    const challengeToken = await this.sign({ typ: 'pk-reg', ch: options.challenge, o: origin, rp: rpID, sub: user.id });
    return { options, challengeToken };
  }

  async register(req: AppRequest, userId: string, challengeToken: string, response: RegistrationResponseJSON, name?: string) {
    const c = await this.consume(challengeToken, 'pk-reg');
    if (c.sub !== userId) throw new UnauthorizedException('Demande expirée, recommencez');
    const result = await verifyRegistrationResponse({ response, expectedChallenge: c.ch, expectedOrigin: c.o, expectedRPID: c.rp, requireUserVerification: true }).catch((e: Error) => {
      this.logger.warn(`Enregistrement de passkey refusé : ${e.message}`);
      throw new BadRequestException('Cette clé n’a pas pu être vérifiée. Réessayez.');
    });
    if (!result.verified) throw new BadRequestException('Cette clé n’a pas pu être vérifiée. Réessayez.');
    const info = result.registrationInfo;
    const provider = PROVIDERS[info.aaguid];
    const device = deviceOf(req.headers['user-agent']);
    const label = (name?.trim() || (provider ? `${device} · ${provider}` : device)).slice(0, 60);
    try {
      const pk = await this.prisma.passkey.create({
        data: {
          userId,
          credentialId: info.credential.id,
          publicKey: Buffer.from(info.credential.publicKey),
          counter: BigInt(info.credential.counter),
          transports: info.credential.transports ?? [],
          backedUp: info.credentialBackedUp,
          name: label,
        },
      });
      return present(pk);
    } catch {
      throw new ConflictException('Cette clé est déjà enregistrée');
    }
  }

  async list(userId: string) {
    const rows = await this.prisma.passkey.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
    return rows.map(present);
  }

  async rename(userId: string, id: string, name: string) {
    const res = await this.prisma.passkey.updateMany({ where: { id, userId }, data: { name: name.trim().slice(0, 60) } });
    if (!res.count) throw new NotFoundException('Clé introuvable');
    return { renamed: true };
  }

  async remove(userId: string, id: string) {
    const pk = await this.prisma.passkey.findFirst({ where: { id, userId } });
    if (!pk) throw new NotFoundException('Clé introuvable');
    await this.prisma.passkey.delete({ where: { id } });
    // Identifiants encore valables : le navigateur peut ainsi retirer la clé supprimée de son trousseau
    const remaining = await this.prisma.passkey.findMany({ where: { userId }, select: { credentialId: true } });
    return { removed: true, credentialId: pk.credentialId, remainingCredentialIds: remaining.map((r) => r.credentialId) };
  }

  // ─── Connexion (sans mot de passe) ────────────────────────────────────────

  async loginOptions(req: AppRequest) {
    const { origin, rpID } = await this.relyingParty(req);
    // Aucune liste de clés : l'appareil propose lui-même les comptes qu'il connaît (rien à taper)
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required', timeout: 120_000 });
    const challengeToken = await this.sign({ typ: 'pk-auth', ch: options.challenge, o: origin, rp: rpID, tid: req.tenant?.id ?? null });
    return { options, challengeToken };
  }

  async login(tenant: Tenant | undefined, challengeToken: string, response: AuthenticationResponseJSON, meta: SessionMeta, cartToken?: string) {
    const c = await this.consume(challengeToken, 'pk-auth');
    const unknown = () =>
      new UnauthorizedException({
        statusCode: 401,
        error: 'Unauthorized',
        message: "Cette clé d'accès n'est plus reconnue. Connectez-vous avec votre mot de passe puis recréez-la depuis votre compte.",
        unknownCredential: true,
        credentialId: response.id,
        rpId: c.rp,
      });

    const pk = await this.prisma.passkey.findUnique({ where: { credentialId: response.id }, include: { user: true } });
    if (!pk) throw unknown();
    const user = pk.user;
    const sameShop = user.tenantId ? user.tenantId === tenant?.id && user.tenantId === c.tid : user.role === 'SUPER_ADMIN';
    if (!sameShop || user.deletedAt) throw unknown();
    // L'appareil renvoie l'identifiant du compte auquel la clé appartient : il doit correspondre
    const handle = response.response.userHandle;
    if (handle && Buffer.from(handle, 'base64url').toString('utf8') !== user.id) throw unknown();

    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: c.ch,
      expectedOrigin: c.o,
      expectedRPID: c.rp,
      requireUserVerification: true,
      credential: { id: pk.credentialId, publicKey: new Uint8Array(pk.publicKey), counter: Number(pk.counter), transports: pk.transports },
    }).catch((e: Error) => {
      this.logger.warn(`Connexion par passkey refusée (${user.id}) : ${e.message}`);
      throw new UnauthorizedException('Vérification impossible. Réessayez ou utilisez votre mot de passe.');
    });
    if (!result.verified) throw new UnauthorizedException('Vérification impossible. Réessayez ou utilisez votre mot de passe.');

    await this.prisma.passkey.update({
      where: { id: pk.id },
      data: { counter: BigInt(result.authenticationInfo.newCounter), lastUsedAt: new Date(), backedUp: result.authenticationInfo.credentialBackedUp },
    });
    if (cartToken && tenant) await this.cart.attachGuestCart(tenant.id, user.id, cartToken).catch(() => undefined);
    return this.auth.issueTokens(user, meta);
  }

  // ─── Utilitaires ──────────────────────────────────────────────────────────

  /**
   * Domaine auquel les clés sont liées : celui de la page qui fait la demande (en-tête Origin), s'il fait partie
   * des adresses connues de la boutique. « www. » est retiré : une clé créée sur www.exemple.fr marche aussi sur exemple.fr.
   */
  private async relyingParty(req: AppRequest) {
    const allowed = await this.allowedOrigins(req.tenant);
    const fwd = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim();
    const candidates = [typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/$/, '') : '', fwd ? `https://${fwd}` : ''];
    const origin = candidates.find((o) => o && allowed.has(o)) ?? [...allowed][0];
    if (!origin) throw new BadRequestException('Adresse du site inconnue');
    const host = new URL(origin).hostname;
    return { origin, rpID: host.startsWith('www.') ? host.slice(4) : host };
  }

  private async allowedOrigins(tenant?: Tenant) {
    const list: string[] = [];
    if (tenant) {
      const domains = await this.prisma.tenantDomain.findMany({ where: { tenantId: tenant.id }, orderBy: { isPrimary: 'desc' }, select: { domain: true } });
      for (const d of domains) if (!d.domain.includes('localhost')) list.push(`https://${d.domain}`);
    }
    list.push(this.config.get<string>('WEB_URL', ''));
    list.push(...(this.config.get<string>('CORS_ORIGINS') ?? '').split(','));
    const out = new Set<string>();
    for (const raw of list) {
      try {
        const u = new URL(raw.trim());
        out.add(u.origin);
        if (u.hostname !== 'localhost' && !/^[\d.]+$/.test(u.hostname)) {
          out.add(`${u.protocol}//${u.hostname.startsWith('www.') ? u.hostname.slice(4) : `www.${u.hostname}`}${u.port ? `:${u.port}` : ''}`);
        }
      } catch {
        /* adresse invalide ignorée */
      }
    }
    return out;
  }

  private sign(payload: ChallengePayload) {
    return this.jwt.signAsync(payload as unknown as Record<string, unknown>, { expiresIn: CHALLENGE_TTL });
  }

  private async consume(token: string, typ: ChallengePayload['typ']): Promise<ChallengePayload> {
    let c: ChallengePayload & { exp?: number };
    try {
      c = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Demande expirée, recommencez');
    }
    if (c.typ !== typ) throw new UnauthorizedException('Demande invalide');
    const now = Date.now();
    for (const [k, exp] of this.used) if (exp < now) this.used.delete(k);
    if (this.used.has(c.ch)) throw new UnauthorizedException('Demande déjà utilisée, recommencez');
    this.used.set(c.ch, (c.exp ?? now / 1000 + 300) * 1000);
    return c;
  }
}

function present(p: Passkey) {
  return { id: p.id, name: p.name, backedUp: p.backedUp, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt };
}
