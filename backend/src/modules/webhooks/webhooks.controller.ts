import { BadRequestException, Controller, HttpCode, Logger, Post, Headers, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import type Stripe from 'stripe';
import { NoTenant, Public } from '../../common/decorators';
import { BookingService } from '../booking/booking.service';
import { OrdersService } from '../orders/orders.service';
import { StripeService } from '../payments/stripe.service';

/**
 * Webhook Stripe (POST /webhooks/stripe) — signature vérifiée sur le corps brut.
 * Les paiements sont rattachés à leur commande / rendez-vous via les métadonnées du PaymentIntent.
 * Tous les traitements sont idempotents : Stripe peut renvoyer le même événement plusieurs fois.
 */
@ApiExcludeController()
@Public()
@NoTenant()
@Controller('webhooks')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly stripe: StripeService,
    private readonly orders: OrdersService,
    private readonly booking: BookingService,
  ) {}

  @Post('stripe')
  @HttpCode(200)
  async handle(@Req() req: Request & { rawBody?: Buffer }, @Headers('stripe-signature') signature?: string) {
    if (!signature || !req.rawBody) throw new BadRequestException('Signature manquante');
    let event: Stripe.Event;
    try {
      event = this.stripe.constructEvent(req.rawBody, signature);
    } catch (e) {
      this.logger.warn(`Signature Stripe invalide : ${(e as Error).message}`);
      throw new BadRequestException('Signature invalide');
    }

    switch (event.type) {
      case 'payment_intent.succeeded': {
        const pi = event.data.object as Stripe.PaymentIntent;
        await this.onSucceeded(pi);
        break;
      }
      case 'payment_intent.payment_failed': {
        const pi = event.data.object as Stripe.PaymentIntent;
        if (pi.metadata?.type === 'order' && pi.metadata.orderId) {
          await this.orders.markPaymentFailed(pi.metadata.orderId, pi.last_payment_error?.message);
        }
        // Rendez-vous : le créneau reste réservé pendant le délai, la cliente peut réessayer
        break;
      }
      default:
        break;
    }
    return { received: true };
  }

  private async onSucceeded(pi: Stripe.PaymentIntent) {
    const { type, orderId, appointmentId } = pi.metadata ?? {};
    if (type === 'order' && orderId) return this.orders.markPaid(orderId, pi.id);
    if (type === 'appointment' && appointmentId) return this.booking.markDepositPaid(appointmentId, pi.id);
    this.logger.debug(`PaymentIntent ${pi.id} sans métadonnées reconnues`);
  }
}
