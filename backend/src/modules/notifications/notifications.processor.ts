import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { QUEUE_NOTIFICATIONS } from '../../queues';
import { MailService } from './mail.service';
import type { EmailJob, PushJob } from './notifications.service';
import { PushService } from './push.service';

/** Exécute les envois en arrière-plan, avec nouvelles tentatives automatiques. */
// Resend limite à 2 requêtes par seconde : on reste en dessous, les envois en trop attendent leur tour
@Processor(QUEUE_NOTIFICATIONS, { concurrency: 5, limiter: { max: 2, duration: 1000 } })
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    private readonly mail: MailService,
    private readonly push: PushService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job): Promise<unknown> {
    if (job.name === 'email') return this.sendEmail(job as Job<EmailJob>);
    if (job.name === 'push') return this.sendPush(job as Job<PushJob>);
    this.logger.warn(`Tâche inconnue : ${job.name}`);
    return null;
  }

  private async sendEmail(job: Job<EmailJob>) {
    const d = job.data;
    try {
      const result = await this.mail.send({
        to: d.to,
        subject: d.subject,
        html: d.html,
        text: d.text,
        fromName: d.fromName,
        replyTo: d.replyTo,
        headers: d.headers,
        attachments: d.attachments?.map((a) => ({ filename: a.filename, content: Buffer.from(a.contentBase64, 'base64'), contentType: a.contentType })),
      });
      await this.prisma.emailLog.create({
        data: { tenantId: d.tenantId, to: d.to, templateKey: d.templateKey, subject: d.subject, status: 'SENT', providerId: result.id },
      });
      return result;
    } catch (e) {
      const final = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (final) {
        await this.prisma.emailLog.create({
          data: { tenantId: d.tenantId, to: d.to, templateKey: d.templateKey, subject: d.subject, status: 'FAILED', error: (e as Error).message.slice(0, 500) },
        });
      }
      throw e;
    }
  }

  private async sendPush(job: Job<PushJob>) {
    const d = job.data;
    return this.push.sendToUser(d.userId, { title: d.title, body: d.body, url: d.url, tag: d.tag });
  }
}
