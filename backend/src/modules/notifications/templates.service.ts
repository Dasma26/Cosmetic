import { Injectable, Logger } from '@nestjs/common';
import Handlebars from 'handlebars';
import { DateTime } from 'luxon';
import { PrismaService } from '../../prisma/prisma.service';
import { formatMoney, t } from '../../common/utils';
import { TenantsService } from '../tenants/tenants.service';
import { DEFAULT_EMAIL_TEMPLATES } from './default-templates';

export interface RenderedMessage {
  subject: string;
  html: string;
  text: string;
  push?: { title: string; body: string };
}

/**
 * Rendu des modèles (stockés en base, éditables FR/EN depuis l'admin) dans la mise en page
 * aux couleurs de la boutique (logo, couleur primaire, coordonnées — tout vient des paramètres).
 */
@Injectable()
export class TemplatesService {
  private readonly logger = new Logger(TemplatesService.name);
  private readonly hbs = Handlebars.create();
  private readonly compiled = new Map<string, HandlebarsTemplateDelegate>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
  ) {
    this.registerHelpers();
  }

  async render(tenantId: string, key: string, locale: string, data: Record<string, unknown>): Promise<RenderedMessage> {
    const tenant = await this.tenants.getById(tenantId);
    const settings = await this.tenants.getSettings(tenantId);
    const row = await this.prisma.emailTemplate.findUnique({ where: { tenantId_key: { tenantId, key } } });
    const fallback = DEFAULT_EMAIL_TEMPLATES.find((tpl) => tpl.key === key);
    if (!row && !fallback) throw new Error(`Modèle « ${key} » introuvable`);
    if (row && !row.isActive) throw new Error(`Modèle « ${key} » désactivé`);

    const subjectSrc = t(row?.subject ?? fallback!.subject, locale);
    const htmlSrc = t(row?.html ?? fallback!.html, locale);
    const pushSrc = ((row?.push as Record<string, { title: string; body: string }> | undefined) ?? fallback?.push ?? {}) as Record<
      string,
      { title: string; body: string }
    >;
    const pushLocalized = pushSrc[locale] ?? pushSrc[tenant.defaultLocale] ?? pushSrc.fr;

    const context = {
      ...data,
      locale,
      currency: tenant.currency,
      timezone: tenant.timezone,
      shop: { tradeName: tenant.name, ...settings.shop },
      webUrl: await this.tenants.webUrl(tenantId),
    };

    const subject = this.compile(subjectSrc)(context);
    const body = this.compile(htmlSrc)(context);
    const html = this.layout(body, {
      locale,
      shopName: (settings.shop.tradeName as string) ?? tenant.name,
      logoUrl: settings.branding.logoUrl as string | undefined,
      primary: settings.theme.light.primary,
      soft: settings.theme.light.softBackground,
      text: settings.theme.light.text,
      muted: settings.theme.light.textSecondary,
      headingFont: settings.theme.fonts?.heading ?? 'Playfair Display',
      footer: this.footer(settings.shop, locale),
      webUrl: context.webUrl,
    });
    return {
      subject,
      html,
      text: this.toText(body),
      push: pushLocalized
        ? { title: this.compile(pushLocalized.title)(context), body: this.compile(pushLocalized.body)(context) }
        : undefined,
    };
  }

  /**
   * Rend un contenu libre (campagne newsletter) dans la mise en page de la boutique.
   * `unsubscribeUrl` ajoute le lien de désinscription obligatoire en pied d'e-mail.
   */
  async renderCustom(tenantId: string, locale: string, source: { subject: string; html: string }, data: Record<string, unknown> = {}, opts: { unsubscribeUrl?: string } = {}): Promise<RenderedMessage> {
    const tenant = await this.tenants.getById(tenantId);
    const settings = await this.tenants.getSettings(tenantId);
    const webUrl = await this.tenants.webUrl(tenantId);
    const context = { customer: { firstName: '' }, ...data, locale, currency: tenant.currency, timezone: tenant.timezone, shop: { tradeName: tenant.name, ...settings.shop }, webUrl, unsubscribeUrl: opts.unsubscribeUrl ?? '#' };
    const subject = this.compileFresh(source.subject)(context);
    const body = this.compileFresh(source.html)(context);
    const unsub = opts.unsubscribeUrl
      ? `<br><a href="${opts.unsubscribeUrl}" style="color:inherit">${locale === 'en' ? 'Unsubscribe' : 'Se désinscrire'}</a>`
      : '';
    const footer = this.footer(settings.shop, locale).replace(/<br><span>.*<\/span>$/, '') + unsub;
    const html = this.layout(body, {
      locale,
      shopName: (settings.shop.tradeName as string) ?? tenant.name,
      logoUrl: settings.branding.logoUrl as string | undefined,
      primary: settings.theme.light.primary,
      soft: settings.theme.light.softBackground,
      text: settings.theme.light.text,
      muted: settings.theme.light.textSecondary,
      headingFont: settings.theme.fonts?.heading ?? 'Playfair Display',
      footer,
      webUrl,
    });
    return { subject, html, text: this.toText(body) };
  }

  /** Aperçu dans l'admin avec des données fictives */
  async preview(tenantId: string, key: string, locale: string, source?: { subject?: string; html?: string }) {
    const sample = this.sampleData(locale);
    if (source?.subject || source?.html) {
      const tenant = await this.tenants.getById(tenantId);
      const settings = await this.tenants.getSettings(tenantId);
      const context = { ...sample, locale, currency: tenant.currency, timezone: tenant.timezone, shop: { tradeName: tenant.name, ...settings.shop }, webUrl: '#' };
      const body = this.compileFresh(source.html ?? '')(context);
      return {
        subject: this.compileFresh(source.subject ?? '')(context),
        html: this.layout(body, {
          locale,
          shopName: (settings.shop.tradeName as string) ?? tenant.name,
          logoUrl: settings.branding.logoUrl as string | undefined,
          primary: settings.theme.light.primary,
          soft: settings.theme.light.softBackground,
          text: settings.theme.light.text,
          muted: settings.theme.light.textSecondary,
          headingFont: settings.theme.fonts?.heading ?? 'Playfair Display',
          footer: this.footer(settings.shop, locale),
          webUrl: '#',
        }),
      };
    }
    return this.render(tenantId, key, locale, sample);
  }

  /** Données fictives pour l'aperçu et l'e-mail de test */
  sampleData(locale: string): Record<string, unknown> {
    return {
      customer: { firstName: 'Awa', lastName: 'Diallo', email: 'awa@example.com' },
      order: {
        number: 'DSM-2026-000042',
        totalCents: 6480,
        shippingCents: 590,
        discountCents: 500,
        items: [
          { name: { fr: 'Masque nourrissant', en: 'Nourishing mask' }, variantName: { fr: '250 ml', en: '250 ml' }, quantity: 1, totalCents: 2990 },
          { name: { fr: 'Sérum croissance', en: 'Growth serum' }, variantName: { fr: '100 ml', en: '100 ml' }, quantity: 1, totalCents: 3400 },
        ],
        shippingAddress: { firstName: 'Awa', lastName: 'Diallo', city: 'Trappes' },
      },
      shipment: { carrierName: 'La Poste / Colissimo', trackingNumber: '6A12345678901', trackingUrl: 'https://www.laposte.fr/outils/suivre-vos-envois?code=6A12345678901' },
      appointment: {
        serviceName: 'Box braids',
        startAt: DateTime.now().plus({ days: 3 }).set({ hour: 14, minute: 0 }).toISO(),
        durationLabel: '4 h',
        customerName: 'Awa Diallo',
        customerPhone: '06 12 34 56 78',
        depositPaidCents: 2000,
      },
      when: locale === 'en' ? 'tomorrow' : 'demain',
      link: '#',
      orderUrl: '#',
      appointmentUrl: '#',
      adminUrl: '#',
      productUrl: '#',
      bookingUrl: '#',
      cartUrl: '#',
      items: [{ name: { fr: 'Masque nourrissant', en: 'Nourishing mask' }, quantity: 1, totalCents: 2990 }],
      totalCents: 2990,
      promoCode: 'BIENVENUE10',
      icsUrl: '#',
      productName: 'Masque nourrissant',
      serviceName: 'Box braids',
      date: '12/12/2026',
      amountCents: 2990,
      stock: 3,
      sku: 'MSQ-250',
      rating: 5,
      body: 'Un vrai bonheur pour mes cheveux !',
      name: 'Awa Diallo',
      email: 'awa@example.com',
      subject: 'Question sur le sérum',
      message: 'Bonjour, convient-il aux cheveux crépus ?',
      instructions: 'Venez avec les cheveux lavés et démêlés.',
      location: 'Trappes (78)',
    };
  }

  /** Vérifie la syntaxe d'un modèle avant enregistrement */
  validate(source: string): string | null {
    try {
      this.hbs.precompile(source);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }

  // ─── Interne ───────────────────────────────────────────────────────────────

  private compile(source: string) {
    let fn = this.compiled.get(source);
    if (!fn) {
      fn = this.hbs.compile(source, { noEscape: false });
      if (this.compiled.size > 500) this.compiled.clear();
      this.compiled.set(source, fn);
    }
    return fn;
  }

  private compileFresh(source: string) {
    return this.hbs.compile(source);
  }

  private registerHelpers() {
    const root = (options: Handlebars.HelperOptions) => (options?.data?.root ?? {}) as Record<string, any>;
    const fmtDate = (iso: unknown, options: Handlebars.HelperOptions, format: Intl.DateTimeFormatOptions) => {
      if (!iso) return '';
      const r = root(options);
      const date = iso instanceof Date ? iso : new Date(String(iso));
      return new Intl.DateTimeFormat(r.locale === 'en' ? 'en-GB' : 'fr-FR', { ...format, timeZone: r.timezone ?? 'Europe/Paris' }).format(date);
    };

    this.hbs.registerHelper('t', function (value: unknown, options: Handlebars.HelperOptions) {
      return t(value, root(options).locale ?? 'fr');
    });
    this.hbs.registerHelper('money', function (cents: unknown, options: Handlebars.HelperOptions) {
      const r = root(options);
      return formatMoney(Number(cents ?? 0), r.currency ?? 'EUR', r.locale ?? 'fr');
    });
    this.hbs.registerHelper('date', function (iso: unknown, options: Handlebars.HelperOptions) {
      return fmtDate(iso, options, { weekday: 'long', day: 'numeric', month: 'long' });
    });
    this.hbs.registerHelper('datetime', function (iso: unknown, options: Handlebars.HelperOptions) {
      return fmtDate(iso, options, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    });
    this.hbs.registerHelper('time', function (iso: unknown, options: Handlebars.HelperOptions) {
      return fmtDate(iso, options, { hour: '2-digit', minute: '2-digit' });
    });
    this.hbs.registerHelper('eq', (a: unknown, b: unknown) => a === b);
    this.hbs.registerHelper('concat', (...args: unknown[]) => args.slice(0, -1).join(''));
    const hbs = this.hbs;
    this.hbs.registerHelper('button', function (this: unknown, url: string, options: Handlebars.HelperOptions) {
      const safeUrl = hbs.escapeExpression(url ?? '#');
      return new hbs.SafeString(
        `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0"><tr><td class="btn"><a href="${safeUrl}" target="_blank">${options.fn(this)}</a></td></tr></table>`,
      );
    });
  }

  private footer(shop: Record<string, any>, locale: string) {
    const parts = [
      shop.tradeName,
      [shop.address?.line1, shop.address?.postalCode, shop.address?.city].filter(Boolean).join(' '),
      shop.email,
      shop.phone,
    ].filter(Boolean);
    const note =
      locale === 'en'
        ? 'You receive this email following an action on our website.'
        : 'Vous recevez cet e-mail suite à une action sur notre site.';
    return `${parts.join(' · ')}<br><span>${note}</span>`;
  }

  private layout(
    body: string,
    v: { locale: string; shopName: string; logoUrl?: string; primary: string; soft: string; text: string; muted: string; headingFont: string; footer: string; webUrl: string },
  ) {
    const logo = v.logoUrl
      ? `<img src="${v.logoUrl}" alt="${v.shopName}" height="56" style="height:56px;width:auto;display:block;margin:0 auto">`
      : `<div style="font-family:'${v.headingFont}',Georgia,serif;font-size:28px;letter-spacing:4px;color:${v.primary};text-align:center">${v.shopName.toUpperCase()}</div>`;
    return `<!doctype html>
<html lang="${v.locale}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only">
<title>${v.shopName}</title>
<style>
  body{margin:0;padding:0;background:#ffffff;color:${v.text};font-family:'Jost','Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.6}
  h1{font-family:'${v.headingFont}',Georgia,serif;font-weight:400;font-size:26px;color:${v.primary};margin:0 0 16px}
  a{color:${v.primary}}
  .muted{color:${v.muted};font-size:13px}
  .btn{background:${v.primary};border-radius:999px}
  .btn a{display:inline-block;padding:14px 28px;color:#ffffff !important;text-decoration:none;font-weight:500;letter-spacing:.3px}
  blockquote{margin:12px 0;padding:12px 16px;background:${v.soft};border-radius:12px}
  @media (max-width:600px){.container{width:100% !important;border-radius:0 !important}}
</style>
</head>
<body>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%">
    <tr><td style="padding:8px 0 24px"><a href="${v.webUrl}" style="text-decoration:none">${logo}</a></td></tr>
    <tr><td style="background:#ffffff;border:1px solid #EBDCD8;border-radius:20px;padding:32px 28px">${body}</td></tr>
    <tr><td style="padding:24px 8px;text-align:center;color:${v.muted};font-size:12px">${v.footer}</td></tr>
  </table>
</td></tr></table>
</body>
</html>`;
  }

  private toText(html: string) {
    return html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|h1|h2|tr|blockquote)>/gi, '\n\n')
      .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2 : $1')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
}
