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
    this.checkConfig();
    if (this.provider === 'smtp') {
      this.transporter = nodemailer.createTransport({
        host: this.config.get('SMTP_HOST'),
        port: this.config.get<number>('SMTP_PORT'),
        secure: this.config.get<boolean>('SMTP_SECURE'),
        auth: this.config.get('SMTP_USER') ? { user: this.config.get('SMTP_USER'), pass: this.config.get('SMTP_PASS') } : undefined,
        // Sans délai, un port SMTP bloqué par l'hébergeur laisse l'envoi tourner des minutes et bloque toute la file
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      });
    }
  }

  /** Signale au démarrage une configuration qui empêcherait les e-mails de partir */
  private checkConfig() {
    if (this.provider === 'log') {
      this.logger.warn('MAIL_PROVIDER=log : les e-mails sont seulement simulés (renseignez MAIL_PROVIDER=resend et RESEND_API_KEY)');
      return;
    }
    if (this.provider === 'smtp') this.logger.warn(`MAIL_PROVIDER=smtp (${this.config.get('SMTP_HOST')}:${this.config.get('SMTP_PORT')}) : de nombreux hébergeurs (Render inclus) bloquent les ports SMTP sortants ; préférez MAIL_PROVIDER=resend`);
    if (this.provider === 'resend' && !this.config.get('RESEND_API_KEY')) this.logger.error('MAIL_PROVIDER=resend mais RESEND_API_KEY est vide : aucun e-mail ne partira');
    if (/example\.com/i.test(this.config.get<string>('MAIL_FROM', ''))) this.logger.error('MAIL_FROM utilise encore example.com : utilisez une adresse de votre domaine vérifié (ex. Les Soins Dasma <no-reply@lessoinsdasma.fr>)');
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
          signal: AbortSignal.timeout(15_000),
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
