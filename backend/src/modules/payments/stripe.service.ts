import { Global, Injectable, Logger, Module, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

/**
 * Paiement par carte, Apple Pay et Google Pay via Stripe (Payment Element : les moyens de paiement
 * activés dans le tableau de bord Stripe — dont PayPal — apparaissent sans développement).
 * Aucune donnée de carte ne transite ni n'est stockée chez nous.
 */
@Injectable()
export class StripeService {
  private readonly logger = new Logger(StripeService.name);
  readonly client?: Stripe;

  constructor(private readonly config: ConfigService) {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');
    if (key) this.client = new Stripe(key, { maxNetworkRetries: 2 });
    else this.logger.warn('STRIPE_SECRET_KEY absente : paiements en mode simulation (développement, ou production avec PAYMENT_SIMULATION=true)');
  }

  get enabled() {
    return !!this.client;
  }

  /**
   * Paiement « test » sans Stripe : toujours possible en développement ; en production uniquement si
   * PAYMENT_SIMULATION=true (démonstration au client avant l'ouverture de Stripe). À retirer à la mise en vente.
   */
  get simulationAllowed() {
    if (this.enabled) return false;
    const flag = String(this.config.get('PAYMENT_SIMULATION') ?? '').toLowerCase() === 'true';
    return flag || this.config.get('NODE_ENV') !== 'production';
  }

  /**
   * La simulation est-elle permise pour CET utilisateur ?
   * En production, jamais pour une cliente ou un invité (sinon commande « payée » sans payer) :
   * seulement l'équipe (démonstration), et seulement si PAYMENT_SIMULATION=true.
   */
  simulationAllowedFor(role?: string | null) {
    if (!this.simulationAllowed) return false;
    if (this.config.get('NODE_ENV') !== 'production') return true;
    return role === 'ADMIN' || role === 'STAFF' || role === 'SUPER_ADMIN';
  }

  get publishableKey() {
    return this.config.get<string>('STRIPE_PUBLISHABLE_KEY') || null;
  }

  private get stripe(): Stripe {
    if (!this.client) throw new ServiceUnavailableException('Paiement indisponible pour le moment');
    return this.client;
  }

  async createPaymentIntent(
    p: { amountCents: number; currency: string; description: string; metadata: Record<string, string>; receiptEmail?: string; idempotencyKey: string },
    stripeAccount?: string | null,
  ) {
    return this.stripe.paymentIntents.create(
      {
        amount: p.amountCents,
        currency: p.currency.toLowerCase(),
        description: p.description,
        metadata: p.metadata,
        receipt_email: p.receiptEmail,
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: p.idempotencyKey, ...(stripeAccount ? { stripeAccount } : {}) },
    );
  }

  async cancelPaymentIntent(id: string, stripeAccount?: string | null) {
    if (!this.client) return;
    try {
      await this.client.paymentIntents.cancel(id, undefined, stripeAccount ? { stripeAccount } : undefined);
    } catch (e) {
      // déjà payé, déjà annulé ou expiré : sans conséquence
      this.logger.debug(`Annulation PaymentIntent ${id} ignorée : ${(e as Error).message}`);
    }
  }

  async refund(paymentIntentId: string, amountCents: number | undefined, metadata: Record<string, string>, stripeAccount?: string | null) {
    return this.stripe.refunds.create(
      { payment_intent: paymentIntentId, amount: amountCents, metadata },
      { idempotencyKey: `refund_${paymentIntentId}_${amountCents ?? 'full'}_${metadata.nonce ?? ''}`, ...(stripeAccount ? { stripeAccount } : {}) },
    );
  }

  constructEvent(rawBody: Buffer, signature: string): Stripe.Event {
    const secret = this.config.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!secret) throw new ServiceUnavailableException('Webhook Stripe non configuré');
    return this.stripe.webhooks.constructEvent(rawBody, signature, secret);
  }
}

@Global()
@Module({ providers: [StripeService], exports: [StripeService] })
export class PaymentsModule {}
