import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paged, paginate, t } from '../../common/utils';
import { NotificationsService } from '../notifications/notifications.service';
import { TemplatesService } from '../notifications/templates.service';
import { TenantsService } from '../tenants/tenants.service';

export interface CampaignInput {
  name?: string;
  subject?: Record<string, string>;
  html?: Record<string, string>;
}

const BATCH = 150;

/**
 * Campagnes newsletter : rédaction FR/EN, aperçu, test, envoi immédiat ou programmé.
 * L'envoi se fait par lots (tâche planifiée toutes les 2 min) : une campagne interrompue reprend où elle s'est arrêtée,
 * et chaque abonnée ne reçoit le message qu'une seule fois (table CampaignRecipient).
 */
@Injectable()
export class CampaignsService {
  private readonly logger = new Logger(CampaignsService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly templates: TemplatesService,
    private readonly notifications: NotificationsService,
    private readonly tenants: TenantsService,
    private readonly config: ConfigService,
  ) {}

  // ─── Admin ────────────────────────────────────────────────────────────────

  async list(tenantId: string, q: { page?: number; pageSize?: number; status?: string }) {
    const p = paginate(q.page, q.pageSize ?? 20);
    const where: Prisma.CampaignWhereInput = { tenantId, ...(q.status ? { status: q.status as never } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.campaign.findMany({ where, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.campaign.count({ where }),
    ]);
    return paged(rows, total, p.page, p.pageSize);
  }

  async get(tenantId: string, id: string) {
    const c = await this.prisma.campaign.findFirst({ where: { id, tenantId } });
    if (!c) throw new NotFoundException('Campagne introuvable');
    return c;
  }

  async create(tenantId: string, userId: string, dto: CampaignInput) {
    this.validate(dto);
    return this.prisma.campaign.create({
      data: { tenantId, createdById: userId, name: dto.name?.trim() || 'Nouvelle campagne', subject: dto.subject ?? {}, html: dto.html ?? {} },
    });
  }

  async update(tenantId: string, id: string, dto: CampaignInput) {
    const c = await this.get(tenantId, id);
    if (!['DRAFT', 'SCHEDULED'].includes(c.status)) throw new BadRequestException('Cette campagne ne peut plus être modifiée');
    this.validate(dto);
    return this.prisma.campaign.update({ where: { id }, data: { name: dto.name?.trim() || undefined, subject: dto.subject, html: dto.html } });
  }

  async remove(tenantId: string, id: string) {
    const c = await this.get(tenantId, id);
    if (c.status === 'SENDING') throw new BadRequestException('Annulez d’abord l’envoi en cours');
    await this.prisma.campaign.delete({ where: { id } });
    return { deleted: true };
  }

  async duplicate(tenantId: string, userId: string, id: string) {
    const c = await this.get(tenantId, id);
    return this.prisma.campaign.create({ data: { tenantId, createdById: userId, name: `${c.name} (copie)`, subject: c.subject as object, html: c.html as object } });
  }

  async audience(tenantId: string) {
    const rows = await this.prisma.newsletterSubscriber.groupBy({ by: ['locale'], where: { tenantId, status: 'SUBSCRIBED' }, _count: { _all: true } });
    return { total: rows.reduce((n, r) => n + r._count._all, 0), byLocale: Object.fromEntries(rows.map((r) => [r.locale, r._count._all])) };
  }

  /** Aperçu avec données fictives */
  async preview(tenantId: string, id: string | null, locale: string, draft?: CampaignInput) {
    const source = draft?.html || draft?.subject ? draft : id ? await this.get(tenantId, id) : draft;
    return this.renderFor(tenantId, source ?? {}, locale, 'Awa', undefined);
  }

  async sendTest(tenantId: string, id: string, email: string, locale: string, draft?: CampaignInput) {
    const source = draft?.html || draft?.subject ? draft : await this.get(tenantId, id);
    const tenant = await this.tenants.getById(tenantId);
    const settings = await this.tenants.getSettings(tenantId);
    const rendered = await this.renderFor(tenantId, source, locale, 'Awa', '#');
    await this.notifications.queueEmail({
      tenantId,
      templateKey: 'campaign.test',
      to: email,
      subject: `[TEST] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
      fromName: (settings.notifications.senderName as string | undefined) ?? tenant.name,
      replyTo: (settings.notifications.replyTo as string | undefined) ?? (settings.shop.email as string | undefined),
    });
    return { sentTo: email };
  }

  /** Programme l'envoi (ou l'envoie tout de suite si aucune date n'est donnée) */
  async schedule(tenantId: string, id: string, scheduledAt?: string) {
    const c = await this.get(tenantId, id);
    if (!['DRAFT', 'SCHEDULED'].includes(c.status)) throw new BadRequestException('Cette campagne a déjà été envoyée ou annulée');
    this.validate(c as unknown as CampaignInput, true);
    const audience = await this.audience(tenantId);
    if (!audience.total) throw new BadRequestException('Aucune abonnée confirmée pour le moment');
    const when = scheduledAt ? new Date(scheduledAt) : new Date();
    if (Number.isNaN(when.getTime())) throw new BadRequestException('Date invalide');
    const updated = await this.prisma.campaign.update({ where: { id }, data: { status: 'SCHEDULED', scheduledAt: when, recipientsTotal: audience.total } });
    if (when.getTime() <= Date.now() + 60_000) void this.dispatch().catch((e) => this.logger.error(e));
    return updated;
  }

  async cancel(tenantId: string, id: string) {
    const c = await this.get(tenantId, id);
    if (!['SCHEDULED', 'SENDING'].includes(c.status)) throw new BadRequestException('Rien à annuler');
    return this.prisma.campaign.update({ where: { id }, data: { status: c.status === 'SENDING' ? 'CANCELLED' : 'DRAFT', scheduledAt: c.status === 'SENDING' ? c.scheduledAt : null } });
  }

  // ─── Envoi par lots (appelé par la tâche planifiée) ───────────────────────

  async dispatch(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let queued = 0;
    try {
      await this.prisma.campaign.updateMany({ where: { status: 'SCHEDULED', scheduledAt: { lte: new Date() } }, data: { status: 'SENDING', startedAt: new Date() } });
      const active = await this.prisma.campaign.findMany({ where: { status: 'SENDING' }, take: 5 });
      for (const campaign of active) queued += await this.sendBatch(campaign);
    } finally {
      this.running = false;
    }
    return queued;
  }

  private async sendBatch(campaign: { id: string; tenantId: string; subject: unknown; html: unknown }) {
    const tenant = await this.tenants.getById(campaign.tenantId);
    if (!this.tenants.isModuleEnabled(tenant, 'newsletter')) return 0;
    const settings = await this.tenants.getSettings(campaign.tenantId);
    const todo = await this.prisma.newsletterSubscriber.findMany({
      where: { tenantId: campaign.tenantId, status: 'SUBSCRIBED', campaignRecipients: { none: { campaignId: campaign.id } } },
      take: BATCH,
      orderBy: { createdAt: 'asc' },
    });
    if (!todo.length) {
      await this.prisma.campaign.update({ where: { id: campaign.id }, data: { status: 'SENT', sentAt: new Date() } });
      this.logger.log(`Campagne ${campaign.id} terminée`);
      return 0;
    }

    let queued = 0;
    for (const sub of todo) {
      const locale = tenant.locales.includes(sub.locale) ? sub.locale : tenant.defaultLocale;
      const unsubscribeUrl = `${this.config.get<string>('API_URL')}/site/newsletter/unsubscribe?token=${sub.token}`;
      try {
        const rendered = await this.renderFor(campaign.tenantId, campaign, locale, undefined, unsubscribeUrl);
        await this.notifications.queueEmail({
          tenantId: campaign.tenantId,
          templateKey: `campaign.${campaign.id}`,
          to: sub.email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          fromName: (settings.notifications.senderName as string | undefined) ?? tenant.name,
          replyTo: (settings.notifications.replyTo as string | undefined) ?? (settings.shop.email as string | undefined),
          headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        });
        queued++;
      } catch (e) {
        this.logger.warn(`Campagne ${campaign.id} : ${sub.email} ignorée (${(e as Error).message})`);
      }
      // Marquée même en cas d'échec de rendu pour ne pas boucler indéfiniment
      await this.prisma.campaignRecipient.upsert({ where: { campaignId_subscriberId: { campaignId: campaign.id, subscriberId: sub.id } }, create: { campaignId: campaign.id, subscriberId: sub.id }, update: {} });
    }
    await this.prisma.campaign.update({ where: { id: campaign.id }, data: { sentCount: { increment: queued } } });
    return queued;
  }

  // ─── Rendu ────────────────────────────────────────────────────────────────

  private async renderFor(tenantId: string, source: CampaignInput | { subject?: unknown; html?: unknown }, locale: string, firstName?: string, unsubscribeUrl?: string) {
    const subject = t(source.subject, locale);
    const html = t(source.html, locale);
    if (!subject.trim() || !html.trim()) throw new BadRequestException(`Objet et contenu requis (${locale.toUpperCase()})`);
    return this.templates.renderCustom(tenantId, locale, { subject, html }, { customer: { firstName: firstName ?? '' } }, { unsubscribeUrl });
  }

  private validate(dto: CampaignInput, requireContent = false) {
    for (const src of [...Object.values(dto.subject ?? {}), ...Object.values(dto.html ?? {})]) {
      const error = this.templates.validate(String(src));
      if (error) throw new BadRequestException(`Erreur de syntaxe dans le message : ${error}`);
    }
    if (requireContent) {
      const hasSubject = Object.values((dto.subject ?? {}) as Record<string, string>).some((v) => v?.trim());
      const hasHtml = Object.values((dto.html ?? {}) as Record<string, string>).some((v) => v?.trim());
      if (!hasSubject || !hasHtml) throw new BadRequestException('Renseignez l’objet et le contenu avant d’envoyer');
    }
  }
}
