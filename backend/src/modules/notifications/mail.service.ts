import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
}

/**
 * Envoi d'e-mails : SMTP (Brevo, Postmark, Mailpit en local…), API Resend, ou console en développement.
 * La délivrabilité (SPF, DKIM, DMARC) se configure côté DNS du domaine d'expédition.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: nodemailer.Transporter;

  constructor(private readonly config: ConfigService) {
    if (this.provider === 'smtp') {
      this.transporter = nodemailer.createTransport({
        host: this.config.get('SMTP_HOST'),
        port: this.config.get<number>('SMTP_PORT'),
        secure: this.config.get<boolean>('SMTP_SECURE'),
        auth: this.config.get('SMTP_USER') ? { user: this.config.get('SMTP_USER'), pass: this.config.get('SMTP_PASS') } : undefined,
      });
    }
  }

  private get provider() {
    return this.config.get<'smtp' | 'resend' | 'log'>('MAIL_PROVIDER', 'log');
  }

  private from(name?: string) {
    const configured = this.config.get<string>('MAIL_FROM', '');
    if (!name) return configured;
    const address = configured.match(/<(.+)>/)?.[1] ?? configured;
    return `${name.replace(/"/g, '')} <${address}>`;
  }

  async send(msg: MailMessage): Promise<{ id?: string }> {
    const from = this.from(msg.fromName);
    switch (this.provider) {
      case 'smtp': {
        const info = await this.transporter!.sendMail({
          from,
          to: msg.to,
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
          replyTo: msg.replyTo,
          headers: msg.headers,
          attachments: msg.attachments,
        });
        return { id: info.messageId };
      }
      case 'resend': {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.config.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from,
            to: [msg.to],
            subject: msg.subject,
            html: msg.html,
            text: msg.text,
            reply_to: msg.replyTo,
            headers: msg.headers,
            attachments: msg.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString('base64') })),
          }),
        });
        if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
        const json = (await res.json()) as { id?: string };
        return { id: json.id };
      }
      default:
        this.logger.log(`[e-mail simulé] → ${msg.to} · ${msg.subject}`);
        return { id: 'log' };
    }
  }
}
