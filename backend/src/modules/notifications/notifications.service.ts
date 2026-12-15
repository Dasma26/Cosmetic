import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_JOB_OPTIONS, QUEUE_NOTIFICATIONS } from '../../queues';
import { TenantsService } from '../tenants/tenants.service';
import { MailService } from './mail.service';
import { TemplatesService } from './templates.service';

/** Résultat de la mise en file : `queued` ne garantit pas la livraison (voir le journal des e-mails) */
export interface NotifyResult {
  queued: boolean;
  /** Envoi direct accepté par le fournisseur d'e-mail */
  sent?: boolean;
  error?: string;
}

export interface Recipient {
  userId?: string | null;
  email: string;
  locale?: string;
  name?: string;
}

export interface NotifyOptions {
  /** orders | appointments | stock | marketing | account | system */
  category?: string;
  /** Lien ouvert au clic sur la notification push / dans le centre de notifications */
  url?: string;
  email?: boolean;
  push?: boolean;
  /** Envoie l'e-mail tout de suite (sans passer par la file) : l'échec est renvoyé à l'appelant, pour les actions de l'administratrice */
  direct?: boolean;
  attachments?: { filename: string; contentBase64: string; contentType?: string }[];
}

export interface EmailJob {
  tenantId: string;
  templateKey: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  fromName?: string;
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: { filename: string; contentBase64: string; contentType?: string }[];
}

export interface PushJob {
  userId: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

/** Catégories toujours envoyées par e-mail (transactionnel), indépendamment des préférences */
const TRANSACTIONAL = new Set(['orders', 'appointments', 'account', 'system']);

/** Permission nécessaire pour qu'une collaboratrice reçoive une alerte admin */
const ADMIN_PERMISSION_BY_PREFIX: Record<string, string> = {
  'admin.order': 'orders',
  'admin.payment': 'orders',
  'admin.appointment': 'agenda',
  'admin.stock': 'catalog',
  'admin.review': 'catalog',
  'admin.contact': 'customers',
  'admin.reseller': 'customers',
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly templates: TemplatesService,
    private readonly tenants: TenantsService,
    private readonly mailer: MailService,
    @InjectQueue(QUEUE_NOTIFICATIONS) private readonly queue: Queue,
  ) {}

  /**
   * Point d'entrée unique : rend le modèle dans la langue de la destinataire, puis
   * met en file l'e-mail, la notification push et l'entrée du centre de notifications.
   * Ne lève jamais d'erreur : une notification ratée ne doit pas bloquer une commande.
   */
  async notify(tenantId: string, key: string, to: Recipient, data: Record<string, unknown>, opts: NotifyOptions = {}): Promise<NotifyResult> {
    let queued = false;
    let sent = false;
    try {
      const tenant = await this.tenants.getById(tenantId);
      const settings = await this.tenants.getSettings(tenantId);
      const locale = to.locale && tenant.locales.includes(to.locale) ? to.locale : tenant.defaultLocale;
      const category = opts.category ?? 'system';
      const prefs = to.userId ? await this.userPrefs(to.userId) : {};
      const catPrefs = (prefs[category] ?? {}) as { email?: boolean; push?: boolean };

      const rendered = await this.templates.render(tenantId, key, locale, data);

      const wantsEmail = opts.email !== false && (TRANSACTIONAL.has(category) || catPrefs.email !== false);
      if (wantsEmail && to.email) {
        const job: EmailJob = {
          tenantId,
          templateKey: key,
          to: to.email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          fromName: (settings.notifications.senderName as string | undefined) ?? tenant.name,
          replyTo: (settings.notifications.replyTo as string | undefined) ?? (settings.shop.email as string | undefined),
          attachments: opts.attachments,
        };
        if (opts.direct) {
          const { attachments: _a, ...rest } = job;
          try {
            const result = await this.mailer.send({
              to: job.to, subject: job.subject, html: job.html, text: job.text, fromName: job.fromName, replyTo: job.replyTo,
            });
            await this.prisma.emailLog.create({ data: { tenantId, to: job.to, templateKey: key, subject: rest.subject, status: 'SENT', providerId: result.id } });
            sent = true;
          } catch (e) {
            const message = (e as Error).message;
            await this.prisma.emailLog.create({ data: { tenantId, to: job.to, templateKey: key, subject: rest.subject, status: 'FAILED', error: message.slice(0, 500) } }).catch(() => undefined);
            this.logger.error(`E-mail « ${key} » refusé : ${message}`);
            return { queued: false, sent: false, error: message };
          }
        } else {
          await this.queue.add('email', job, DEFAULT_JOB_OPTIONS);
          queued = true;
        }
      }

      if (to.userId && rendered.push && opts.push !== false) {
        await this.prisma.notification.create({
          data: { tenantId, userId: to.userId, category, title: rendered.push.title, body: rendered.push.body, url: opts.url },
        });
        if (catPrefs.push !== false) {
          const job: PushJob = { userId: to.userId, title: rendered.push.title, body: rendered.push.body, url: opts.url, tag: key };
          await this.queue.add('push', job, { ...DEFAULT_JOB_OPTIONS, attempts: 3 });
        }
      }
    } catch (e) {
      this.logger.error(`Notification « ${key} » non envoyée : ${(e as Error).message}`);
      return { queued, sent, error: (e as Error).message };
    }
    return { queued, sent };
  }

  /** Met un e-mail déjà rendu en file d'envoi (campagnes) */
  async queueEmail(job: EmailJob) {
    await this.queue.add('email', job, DEFAULT_JOB_OPTIONS);
  }

  /** Prévient l'administratrice (et les collaboratrices ayant le droit concerné) + adresses d'alerte configurées. */
  async notifyAdmins(tenantId: string, key: string, data: Record<string, unknown>, opts: { url?: string } = {}) {
    try {
      const permission = Object.entries(ADMIN_PERMISSION_BY_PREFIX).find(([prefix]) => key.startsWith(prefix))?.[1];
      const team = await this.prisma.user.findMany({
        where: {
          tenantId,
          deletedAt: null,
          OR: [{ role: 'ADMIN' }, ...(permission ? [{ role: 'STAFF' as const, permissions: { has: permission } }] : [])],
        },
      });
      const settings = await this.tenants.getSettings(tenantId);
      const alertEmails = new Set<string>((settings.notifications.adminEmails as string[] | undefined) ?? []);
      const adminUrl = opts.url ? await this.tenants.webUrl(tenantId, opts.url) : await this.tenants.webUrl(tenantId, '/admin');

      for (const member of team) {
        await this.notify(
          tenantId,
          key,
          { userId: member.id, email: member.email, locale: member.locale },
          { ...data, adminUrl },
          { category: 'system', url: opts.url, email: alertEmails.size === 0 || alertEmails.has(member.email) },
        );
        alertEmails.delete(member.email);
      }
      for (const email of alertEmails) {
        await this.notify(tenantId, key, { email }, { ...data, adminUrl }, { category: 'system', push: false });
      }
    } catch (e) {
      this.logger.error(`Alerte admin « ${key} » non envoyée : ${(e as Error).message}`);
    }
  }

  private async userPrefs(userId: string): Promise<Record<string, unknown>> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { notificationPrefs: true } });
    return (user?.notificationPrefs as Record<string, unknown>) ?? {};
  }
}
