import { isHttpUrl, validateSocials } from '../../common/utils/socials';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { resellerSettingsError } from '../resellers/reseller.rules';
import { deepMerge } from '../../common/utils';
import { PushService } from '../notifications/push.service';
import { StripeService } from '../payments/stripe.service';
import { DEFAULT_BOOKING, DEFAULT_CHECKOUT, DEFAULT_TAX, DEFAULT_THEME } from '../tenants/tenant-defaults';
import { SETTINGS_SECTIONS, SettingsSection, TenantsService } from '../tenants/tenants.service';

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MODULES = ['shop', 'booking', 'blog', 'newsletter', 'reviews'] as const;

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly tenants: TenantsService,
    private readonly stripe: StripeService,
    private readonly push: PushService,
  ) {}

  async getAll(tenantId: string) {
    const [settings, tenant] = await Promise.all([this.tenants.getSettings(tenantId), this.tenants.getById(tenantId)]);
    return {
      settings,
      defaults: { theme: DEFAULT_THEME, checkout: DEFAULT_CHECKOUT, booking: DEFAULT_BOOKING, tax: DEFAULT_TAX },
      tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name, defaultLocale: tenant.defaultLocale, locales: tenant.locales, currency: tenant.currency, timezone: tenant.timezone, modules: tenant.modules },
    };
  }

  async updateSection(tenantId: string, section: string, body: unknown) {
    if (!SETTINGS_SECTIONS.includes(section as SettingsSection)) throw new BadRequestException('Section inconnue');
    if (!isObj(body)) throw new BadRequestException('Valeurs invalides');
    this.validate(section as SettingsSection, body);
    // Les règles revendeurs se contrôlent sur l'ensemble (minimums et limites dépendent les uns des autres)
    if (section === 'reseller') {
      const error = resellerSettingsError(deepMerge((await this.tenants.getSettings(tenantId)).reseller, body));
      if (error) throw new BadRequestException(error);
    }
    return this.tenants.updateSettings(tenantId, { [section]: body });
  }

  /** Revient aux valeurs par défaut de la plateforme pour une section */
  async resetSection(tenantId: string, section: string) {
    if (!SETTINGS_SECTIONS.includes(section as SettingsSection)) throw new BadRequestException('Section inconnue');
    await this.prisma.tenantSettings.update({ where: { tenantId }, data: { [section]: {} } });
    this.tenants.invalidate(tenantId);
    return this.tenants.getSettings(tenantId);
  }

  async updateModules(tenantId: string, modules: Record<string, unknown>) {
    const tenant = await this.tenants.getById(tenantId);
    const next = { ...((tenant.modules as Record<string, boolean>) ?? {}) };
    for (const m of MODULES) if (typeof modules[m] === 'boolean') next[m] = modules[m] as boolean;
    await this.prisma.tenant.update({ where: { id: tenantId }, data: { modules: next } });
    this.tenants.invalidate(tenantId);
    return next;
  }

  async updateGeneral(tenantId: string, dto: { name?: string; defaultLocale?: string; locales?: string[]; timezone?: string }) {
    const tenant = await this.tenants.getById(tenantId);
    const locales = dto.locales ?? tenant.locales;
    const defaultLocale = dto.defaultLocale ?? tenant.defaultLocale;
    if (!locales.length || !locales.every((l) => /^[a-z]{2}$/.test(l))) throw new BadRequestException('Langues invalides');
    if (!locales.includes(defaultLocale)) throw new BadRequestException('La langue par défaut doit faire partie des langues activées');
    if (dto.timezone) {
      try {
        new Intl.DateTimeFormat('fr', { timeZone: dto.timezone });
      } catch {
        throw new BadRequestException('Fuseau horaire invalide');
      }
    }
    await this.prisma.tenant.update({ where: { id: tenantId }, data: { name: dto.name?.trim() || undefined, locales, defaultLocale, timezone: dto.timezone } });
    this.tenants.invalidate(tenantId);
    return this.getAll(tenantId);
  }

  /** État des intégrations : aide la propriétaire à savoir ce qui reste à brancher */
  async status(tenantId: string) {
    const tenant = await this.tenants.getById(tenantId);
    const settings = await this.tenants.getSettings(tenantId);
    const mail = this.config.get<string>('MAIL_PROVIDER') ?? 'log';
    const storage = this.config.get<string>('STORAGE_DRIVER') ?? 'local';
    // Prêt = un vrai fournisseur, sa clé (Resend) et un expéditeur qui n'est pas l'adresse d'exemple
    const mailReady = mail !== 'log' && (mail !== 'resend' || !!this.config.get('RESEND_API_KEY')) && !/example\.com/i.test(this.config.get<string>('MAIL_FROM') ?? '');
    const shopAddress = (settings.shop.address ?? {}) as Record<string, string>;
    return {
      payments: { ok: this.stripe.enabled, webhook: !!this.config.get('STRIPE_WEBHOOK_SECRET'), connect: !!tenant.stripeAccountId },
      email: { ok: mailReady, provider: mail },
      push: { ok: this.push.enabled },
      storage: { ok: true, driver: storage },
      photoCutout: { ok: !!this.config.get('REMOVE_BG_API_KEY') },
      googleLogin: { ok: !!this.config.get('GOOGLE_CLIENT_ID') },
      checklist: [
        { key: 'logo', done: !!settings.branding.logoUrl },
        { key: 'legal', done: !!(settings.shop.siret && shopAddress.line1) },
        { key: 'adminEmails', done: !!settings.notifications.adminEmails?.length },
        { key: 'payments', done: this.stripe.enabled },
        { key: 'email', done: mailReady },
        { key: 'push', done: this.push.enabled },
      ],
    };
  }

  // ─── Validation ────────────────────────────────────────────────────────────

  private validate(section: SettingsSection, v: Record<string, any>) {
    const fail = (msg: string): never => {
      throw new BadRequestException(msg);
    };
    const nonNegInt = (x: unknown, label: string) => {
      if (x !== undefined && (!Number.isInteger(x) || (x as number) < 0)) fail(`${label} doit être un nombre entier positif`);
    };
    switch (section) {
      case 'theme':
        for (const mode of ['light', 'dark'] as const) {
          if (v[mode] === undefined) continue;
          if (!isObj(v[mode])) fail(`Thème ${mode} invalide`);
          for (const [k, c] of Object.entries(v[mode])) if (typeof c !== 'string' || !HEX.test(c)) fail(`Couleur invalide : ${mode}.${k}`);
        }
        if (v.defaultMode !== undefined && !['light', 'dark', 'system'].includes(v.defaultMode)) fail('Mode par défaut invalide');
        break;
      case 'checkout':
        nonNegInt(v.freeShippingThresholdCents, 'Le seuil de livraison offerte');
        nonNegInt(v.minOrderCents, 'Le minimum de commande');
        if (v.abandonedCartEnabled !== undefined && typeof v.abandonedCartEnabled !== 'boolean') fail('Valeur invalide pour la relance de panier');
        if (v.abandonedCartHours !== undefined && (!Number.isInteger(v.abandonedCartHours) || v.abandonedCartHours < 1 || v.abandonedCartHours > 72)) fail('La relance de panier doit être comprise entre 1 et 72 heures');
        if (v.abandonedCartPromoCode && !/^[A-Za-z0-9_-]{3,30}$/.test(v.abandonedCartPromoCode)) fail('Code promo de relance invalide');
        if (v.orderPaymentTimeoutMinutes !== undefined && (!Number.isInteger(v.orderPaymentTimeoutMinutes) || v.orderPaymentTimeoutMinutes < 10 || v.orderPaymentTimeoutMinutes > 1440)) fail('Le délai de paiement doit être compris entre 10 minutes et 24 h');
        break;
      case 'booking':
        nonNegInt(v.minNoticeHours, 'Le délai minimum de réservation');
        nonNegInt(v.cancelNoticeHours, 'Le délai d’annulation gratuite');
        if (v.maxHorizonDays !== undefined && (!Number.isInteger(v.maxHorizonDays) || v.maxHorizonDays < 1 || v.maxHorizonDays > 365)) fail('L’horizon de réservation doit être compris entre 1 et 365 jours');
        if (v.slotStepMinutes !== undefined && ![10, 15, 20, 30, 45, 60].includes(v.slotStepMinutes)) fail('Pas de créneau invalide');
        if (v.holdMinutes !== undefined && (!Number.isInteger(v.holdMinutes) || v.holdMinutes < 5 || v.holdMinutes > 120)) fail('Le délai de paiement de l’acompte doit être compris entre 5 et 120 minutes');
        if (v.payOnSite !== undefined && typeof v.payOnSite !== 'boolean') fail('Valeur invalide pour la réservation sans paiement');
        if (v.defaultDepositPercent !== undefined && (!Number.isInteger(v.defaultDepositPercent) || v.defaultDepositPercent < 1 || v.defaultDepositPercent > 99)) fail('L’acompte proposé par défaut doit être compris entre 1 et 99 %');
        if (v.minDepositCents !== undefined && (!Number.isInteger(v.minDepositCents) || v.minDepositCents < 50 || v.minDepositCents > 1_000_000)) fail('L’acompte minimum doit être d’au moins 0,50 €');
        if (v.reminders !== undefined && (!Array.isArray(v.reminders) || !v.reminders.every((n: unknown) => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 10080))) fail('Rappels invalides (minutes avant le rendez-vous)');
        break;
      case 'tax':
        if (v.regime !== undefined && !['FRANCHISE', 'STANDARD'].includes(v.regime)) fail('Régime de TVA invalide');
        if (v.defaultRatePercent !== undefined && (typeof v.defaultRatePercent !== 'number' || v.defaultRatePercent < 0 || v.defaultRatePercent > 30)) fail('Taux de TVA invalide');
        break;
      case 'notifications':
        if (v.adminEmails !== undefined && (!Array.isArray(v.adminEmails) || !v.adminEmails.every((e: unknown) => typeof e === 'string' && EMAIL.test(e)))) fail('Adresses e-mail invalides');
        if (v.replyTo && !EMAIL.test(v.replyTo)) fail('Adresse de réponse invalide');
        break;
      case 'vacation':
        if (v.enabled !== undefined && typeof v.enabled !== 'boolean') fail('Valeur invalide');
        if (v.until && Number.isNaN(Date.parse(v.until))) fail('Date de retour invalide');
        break;
      case 'shop': {
        if (v.email && !EMAIL.test(v.email)) fail('E-mail de la boutique invalide');
        const socialsError = validateSocials(v.socials);
        if (socialsError) fail(socialsError);
        if (v.mediatorUrl && !isHttpUrl(String(v.mediatorUrl))) fail('Le site du médiateur doit commencer par https://');
        break;
      }
      default:
        break;
    }
  }
}
