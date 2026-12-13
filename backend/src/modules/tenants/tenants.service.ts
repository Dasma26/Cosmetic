import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Tenant, TenantSettings } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { deepMerge } from '../../common/utils';
import { DEFAULT_RESELLER, ResellerSettings } from '../resellers/reseller.rules';
import { DEFAULT_BOOKING, DEFAULT_CHECKOUT, DEFAULT_TAX, DEFAULT_THEME } from './tenant-defaults';

const TTL_MS = 60_000;

export type SettingsSection = 'branding' | 'theme' | 'shop' | 'checkout' | 'booking' | 'tax' | 'notifications' | 'vacation' | 'seo' | 'reseller';
export const SETTINGS_SECTIONS: SettingsSection[] = ['branding', 'theme', 'shop', 'checkout', 'booking', 'tax', 'notifications', 'vacation', 'seo', 'reseller'];

export interface ResolvedSettings {
  branding: Record<string, any>;
  theme: typeof DEFAULT_THEME & Record<string, any>;
  shop: Record<string, any>;
  checkout: typeof DEFAULT_CHECKOUT & Record<string, any>;
  booking: typeof DEFAULT_BOOKING & Record<string, any>;
  tax: typeof DEFAULT_TAX & Record<string, any>;
  notifications: { adminEmails?: string[]; senderName?: string; replyTo?: string | null } & Record<string, any>;
  vacation: { enabled: boolean; message?: Record<string, string>; until?: string } & Record<string, any>;
  seo: Record<string, any>;
  reseller: ResellerSettings;
}

@Injectable()
export class TenantsService {
  private cache = new Map<string, { tenant: Tenant | null; at: number }>();
  private settingsCache = new Map<string, { settings: ResolvedSettings; at: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async resolve({ slug, host }: { slug?: string; host?: string }): Promise<Tenant | null> {
    const cacheKey = `${slug ?? ''}|${host ?? ''}`;
    const hit = this.cache.get(cacheKey);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.tenant;

    let tenant: Tenant | null = null;
    if (slug) tenant = await this.prisma.tenant.findUnique({ where: { slug } });
    if (!tenant && host) {
      const domain = await this.prisma.tenantDomain.findUnique({ where: { domain: host }, include: { tenant: true } });
      tenant = domain?.tenant ?? null;
    }
    if (!tenant) {
      const def = this.config.get<string>('DEFAULT_TENANT_SLUG');
      if (def) tenant = await this.prisma.tenant.findUnique({ where: { slug: def } });
    }
    this.cache.set(cacheKey, { tenant, at: Date.now() });
    return tenant;
  }

  async getById(id: string): Promise<Tenant> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException('Boutique introuvable');
    return tenant;
  }

  /** Paramètres fusionnés avec les valeurs par défaut (aucune valeur manquante côté front). */
  async getSettings(tenantId: string): Promise<ResolvedSettings> {
    const hit = this.settingsCache.get(tenantId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.settings;

    const row: Partial<TenantSettings> = (await this.prisma.tenantSettings.findUnique({ where: { tenantId } })) ?? {};
    const settings: ResolvedSettings = {
      branding: (row.branding as object) ?? {},
      theme: deepMerge(DEFAULT_THEME, (row.theme as object) ?? {}),
      shop: (row.shop as object) ?? {},
      checkout: deepMerge(DEFAULT_CHECKOUT, (row.checkout as object) ?? {}),
      booking: deepMerge(DEFAULT_BOOKING, (row.booking as object) ?? {}),
      tax: deepMerge(DEFAULT_TAX, (row.tax as object) ?? {}),
      notifications: (row.notifications as object) ?? {},
      vacation: deepMerge({ enabled: false }, (row.vacation as object) ?? {}),
      seo: (row.seo as object) ?? {},
      reseller: deepMerge(DEFAULT_RESELLER, (row.reseller as object) ?? {}),
    };
    this.settingsCache.set(tenantId, { settings, at: Date.now() });
    return settings;
  }

  async updateSettings(tenantId: string, patch: Partial<Record<SettingsSection, Record<string, unknown>>>) {
    const current = (await this.prisma.tenantSettings.findUnique({ where: { tenantId } })) as Record<string, any> | null;
    const data: Record<string, unknown> = {};
    for (const section of SETTINGS_SECTIONS) {
      if (patch[section] !== undefined) data[section] = deepMerge(current?.[section] ?? {}, patch[section]!);
    }
    await this.prisma.tenantSettings.upsert({
      where: { tenantId },
      create: { tenantId, ...data },
      update: data,
    });
    this.invalidate(tenantId);
    return this.getSettings(tenantId);
  }

  /** URL publique du site de la boutique : domaine principal, sinon WEB_URL. */
  async webUrl(tenantId: string, path = ''): Promise<string> {
    const domain = await this.prisma.tenantDomain.findFirst({
      where: { tenantId, isPrimary: true },
      select: { domain: true },
    });
    const base = domain && !domain.domain.includes('localhost') ? `https://${domain.domain}` : this.config.get<string>('WEB_URL', '');
    return `${base.replace(/\/$/, '')}${path}`;
  }

  invalidate(tenantId?: string) {
    if (tenantId) this.settingsCache.delete(tenantId);
    else this.settingsCache.clear();
    this.cache.clear();
  }

  isModuleEnabled(tenant: Tenant, module: 'shop' | 'booking' | 'blog' | 'newsletter' | 'reviews'): boolean {
    const modules = (tenant.modules ?? {}) as Record<string, boolean>;
    return modules[module] !== false;
  }
}
