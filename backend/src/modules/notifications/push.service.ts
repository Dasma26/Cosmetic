import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import { PrismaService } from '../../prisma/prisma.service';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
  badge?: string;
}

/**
 * Notifications push Web (PWA) via VAPID.
 * Sur iPhone : nécessite la PWA installée sur l'écran d'accueil (iOS 16.4+).
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  readonly enabled: boolean;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const pub = this.config.get<string>('VAPID_PUBLIC_KEY');
    const priv = this.config.get<string>('VAPID_PRIVATE_KEY');
    this.enabled = !!(pub && priv);
    if (this.enabled) webpush.setVapidDetails(this.config.get<string>('VAPID_SUBJECT')!, pub!, priv!);
    else this.logger.warn('Clés VAPID absentes : notifications push désactivées (npm run vapid:generate)');
  }

  get publicKey() {
    return this.config.get<string>('VAPID_PUBLIC_KEY') || null;
  }

  async sendToUser(userId: string, payload: PushPayload): Promise<number> {
    if (!this.enabled) return 0;
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId } });
    let delivered = 0;
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify(payload),
            { TTL: 60 * 60 * 24, urgency: 'normal' },
          );
          delivered++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await this.prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
          } else {
            this.logger.warn(`Push échouée (${status ?? 'réseau'}) pour ${userId}`);
            throw e;
          }
        }
      }),
    );
    return delivered;
  }
}
