/**
 * Modèles par défaut (copiés en base à la création d'une boutique, puis éditables dans l'admin).
 * Syntaxe Handlebars. Variables communes : shop, customer, webUrl, locale.
 * Assistants : {{t champLocalisé}}, {{money centimes}}, {{date iso}}, {{datetime iso}}, {{#button url}}Libellé{{/button}}
 */

export interface DefaultTemplate {
  key: string;
  subject: Record<string, string>;
  html: Record<string, string>;
  push?: Record<string, { title: string; body: string }>;
}

const orderItemsTable = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;border-collapse:collapse">
{{#each order.items}}
<tr>
  <td style="padding:8px 0;border-bottom:1px solid #EBDCD8">{{t name}} {{#if (t variantName)}}· {{t variantName}}{{/if}} × {{quantity}}</td>
  <td style="padding:8px 0;border-bottom:1px solid #EBDCD8;text-align:right">{{money totalCents}}</td>
</tr>
{{/each}}
<tr><td style="padding:8px 0">{{#if (eq @root.locale "en")}}Shipping{{else}}Livraison{{/if}}</td><td style="text-align:right">{{money order.shippingCents}}</td></tr>
{{#if order.discountCents}}<tr><td style="padding:8px 0">{{#if (eq @root.locale "en")}}Discount{{else}}Remise{{/if}}</td><td style="text-align:right">-{{money order.discountCents}}</td></tr>{{/if}}
<tr><td style="padding:8px 0;font-weight:600">Total</td><td style="text-align:right;font-weight:600">{{money order.totalCents}}</td></tr>
</table>`;

export const DEFAULT_EMAIL_TEMPLATES: DefaultTemplate[] = [
  // ─── Compte ───────────────────────────────────────────────────────────────
  {
    key: 'auth.welcome',
    subject: { fr: 'Bienvenue chez {{shop.tradeName}}', en: 'Welcome to {{shop.tradeName}}' },
    html: {
      fr: `<h1>Bienvenue {{customer.firstName}} !</h1><p>Votre compte est prêt. Vous pouvez suivre vos commandes, réserver vos tresses et retrouver vos favoris à tout moment.</p>{{#button (concat webUrl "/boutique")}}Découvrir la boutique{{/button}}`,
      en: `<h1>Welcome {{customer.firstName}}!</h1><p>Your account is ready. Track your orders, book your braids and find your favourites anytime.</p>{{#button (concat webUrl "/boutique")}}Visit the shop{{/button}}`,
    },
  },
  {
    key: 'auth.verify',
    subject: { fr: 'Confirmez votre adresse e-mail', en: 'Confirm your email address' },
    html: {
      fr: `<h1>Plus qu'une étape</h1><p>Confirmez votre adresse e-mail pour sécuriser votre compte.</p>{{#button link}}Confirmer mon adresse{{/button}}<p class="muted">Ce lien est valable 48 heures.</p>`,
      en: `<h1>One last step</h1><p>Confirm your email address to secure your account.</p>{{#button link}}Confirm my email{{/button}}<p class="muted">This link is valid for 48 hours.</p>`,
    },
  },
  {
    key: 'auth.reset',
    subject: { fr: 'Réinitialisation de votre mot de passe', en: 'Reset your password' },
    html: {
      fr: `<h1>Nouveau mot de passe</h1><p>Vous avez demandé à réinitialiser votre mot de passe.</p>{{#button link}}Choisir un nouveau mot de passe{{/button}}<p class="muted">Lien valable 2 heures. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>`,
      en: `<h1>New password</h1><p>You asked to reset your password.</p>{{#button link}}Choose a new password{{/button}}<p class="muted">Valid for 2 hours. If you didn't request this, just ignore this email.</p>`,
    },
  },
  {
    key: 'auth.password_changed',
    subject: { fr: 'Votre mot de passe a été modifié', en: 'Your password was changed' },
    html: {
      fr: `<h1>Mot de passe modifié</h1><p>Bonjour {{customer.firstName}}, le mot de passe de votre compte vient d'être modifié.</p><p>Si ce n'est pas vous, <a href="{{webUrl}}/mot-de-passe-oublie">réinitialisez-le immédiatement</a> et répondez à cet e-mail.</p>`,
      en: `<h1>Password changed</h1><p>Hello {{customer.firstName}}, the password of your account has just been changed.</p><p>If this wasn't you, <a href="{{webUrl}}/mot-de-passe-oublie">reset it right away</a> and reply to this email.</p>`,
    },
  },
  {
    key: 'review.request',
    subject: { fr: 'Votre avis compte, {{customer.firstName}}', en: 'Your opinion matters, {{customer.firstName}}' },
    html: {
      fr: `<h1>Alors, ces soins ?</h1><p>Il y a quelques jours, vous receviez votre commande <strong>{{order.number}}</strong>. Votre avis aide d'autres clientes à choisir.</p>{{#each products}}<p style="margin:4px 0">• {{t name}}</p>{{/each}}{{#button orderUrl}}Donner mon avis{{/button}}`,
      en: `<h1>So, how are your products?</h1><p>A few days ago you received your order <strong>{{order.number}}</strong>. Your review helps other customers choose.</p>{{#each products}}<p style="margin:4px 0">• {{t name}}</p>{{/each}}{{#button orderUrl}}Leave a review{{/button}}`,
    },
  },
  {
    key: 'staff.invite',
    subject: { fr: 'Votre accès à l’espace de gestion {{shop.tradeName}}', en: 'Your access to the {{shop.tradeName}} dashboard' },
    html: {
      fr: `<h1>Bienvenue dans l'équipe</h1><p>Un accès à l'espace de gestion a été créé pour vous. Choisissez votre mot de passe pour commencer.</p>{{#button link}}Activer mon accès{{/button}}<p class="muted">Lien valable 72 heures.</p>`,
      en: `<h1>Welcome to the team</h1><p>An account has been created for you. Choose your password to get started.</p>{{#button link}}Activate my access{{/button}}<p class="muted">Valid for 72 hours.</p>`,
    },
  },

  // ─── Commandes ────────────────────────────────────────────────────────────
  {
    key: 'order.confirmed',
    subject: { fr: 'Merci ! Commande {{order.number}} confirmée', en: 'Thank you! Order {{order.number}} confirmed' },
    html: {
      fr: `<h1>Merci pour votre commande</h1><p>Bonjour {{customer.firstName}}, nous avons bien reçu votre paiement. Votre commande <strong>{{order.number}}</strong> est en cours de préparation avec soin.</p>${orderItemsTable}{{#button orderUrl}}Suivre ma commande{{/button}}<p class="muted">Votre facture est disponible dans votre espace client.</p>`,
      en: `<h1>Thank you for your order</h1><p>Hi {{customer.firstName}}, we've received your payment. Your order <strong>{{order.number}}</strong> is being carefully prepared.</p>${orderItemsTable}{{#button orderUrl}}Track my order{{/button}}<p class="muted">Your invoice is available in your account.</p>`,
    },
    push: {
      fr: { title: 'Commande confirmée', body: 'Votre commande {{order.number}} est confirmée. Merci !' },
      en: { title: 'Order confirmed', body: 'Your order {{order.number}} is confirmed. Thank you!' },
    },
  },
  {
    key: 'order.preparing',
    subject: { fr: 'Votre commande {{order.number}} est en préparation', en: 'Your order {{order.number}} is being prepared' },
    html: {
      fr: `<h1>En préparation</h1><p>Votre commande <strong>{{order.number}}</strong> est en cours de préparation. Vous recevrez le numéro de suivi dès l'expédition.</p>{{#button orderUrl}}Voir ma commande{{/button}}`,
      en: `<h1>Being prepared</h1><p>Your order <strong>{{order.number}}</strong> is being prepared. You'll get the tracking number as soon as it ships.</p>{{#button orderUrl}}View my order{{/button}}`,
    },
    push: {
      fr: { title: 'Commande en préparation', body: 'Votre commande {{order.number}} est en préparation.' },
      en: { title: 'Order being prepared', body: 'Your order {{order.number}} is being prepared.' },
    },
  },
  {
    key: 'order.shipped',
    subject: { fr: 'Votre colis est en route 📦', en: 'Your parcel is on its way 📦' },
    html: {
      fr: `<h1>Votre colis est en route</h1><p>Bonne nouvelle {{customer.firstName}} ! Votre commande <strong>{{order.number}}</strong> a été confiée à <strong>{{shipment.carrierName}}</strong>.</p><p>Numéro de suivi : <strong>{{shipment.trackingNumber}}</strong></p>{{#if shipment.trackingUrl}}{{#button shipment.trackingUrl}}Suivre mon colis{{/button}}{{/if}}<p class="muted">Le lien de suivi reste disponible dans « Mes commandes ».</p>`,
      en: `<h1>Your parcel is on its way</h1><p>Good news {{customer.firstName}}! Your order <strong>{{order.number}}</strong> has been handed to <strong>{{shipment.carrierName}}</strong>.</p><p>Tracking number: <strong>{{shipment.trackingNumber}}</strong></p>{{#if shipment.trackingUrl}}{{#button shipment.trackingUrl}}Track my parcel{{/button}}{{/if}}<p class="muted">The tracking link stays available in "My orders".</p>`,
    },
    push: {
      fr: { title: 'Votre colis est en route 📦', body: '{{shipment.carrierName}} · suivi {{shipment.trackingNumber}}' },
      en: { title: 'Your parcel is on its way 📦', body: '{{shipment.carrierName}} · tracking {{shipment.trackingNumber}}' },
    },
  },
  {
    key: 'order.delivered',
    subject: { fr: 'Votre commande {{order.number}} est livrée', en: 'Your order {{order.number}} has been delivered' },
    html: {
      fr: `<h1>Bien arrivée ?</h1><p>Votre commande <strong>{{order.number}}</strong> est livrée. Nous espérons que vos soins vous plairont !</p>{{#button orderUrl}}Donner mon avis{{/button}}`,
      en: `<h1>Arrived safely?</h1><p>Your order <strong>{{order.number}}</strong> has been delivered. We hope you'll love your products!</p>{{#button orderUrl}}Leave a review{{/button}}`,
    },
    push: {
      fr: { title: 'Commande livrée', body: 'Votre commande {{order.number}} est livrée. Bonne utilisation !' },
      en: { title: 'Order delivered', body: 'Your order {{order.number}} has been delivered. Enjoy!' },
    },
  },
  {
    key: 'order.cancelled',
    subject: { fr: 'Commande {{order.number}} annulée', en: 'Order {{order.number}} cancelled' },
    html: {
      fr: `<h1>Commande annulée</h1><p>Votre commande <strong>{{order.number}}</strong> a été annulée.{{#if reason}} Motif : {{reason}}.{{/if}}</p><p>Si un paiement a été effectué, le remboursement apparaîtra sous quelques jours.</p>`,
      en: `<h1>Order cancelled</h1><p>Your order <strong>{{order.number}}</strong> has been cancelled.{{#if reason}} Reason: {{reason}}.{{/if}}</p><p>If a payment was made, the refund will appear within a few days.</p>`,
    },
    push: {
      fr: { title: 'Commande annulée', body: 'Votre commande {{order.number}} a été annulée.' },
      en: { title: 'Order cancelled', body: 'Your order {{order.number}} has been cancelled.' },
    },
  },
  {
    key: 'order.refunded',
    subject: { fr: 'Remboursement de {{money amountCents}}', en: 'Refund of {{money amountCents}}' },
    html: {
      fr: `<h1>Remboursement effectué</h1><p>Un remboursement de <strong>{{money amountCents}}</strong> a été émis pour la commande {{order.number}}. Il apparaîtra sur votre compte sous 5 à 10 jours.</p>`,
      en: `<h1>Refund issued</h1><p>A refund of <strong>{{money amountCents}}</strong> has been issued for order {{order.number}}. It will appear on your account within 5-10 days.</p>`,
    },
    push: {
      fr: { title: 'Remboursement effectué', body: '{{money amountCents}} remboursés sur la commande {{order.number}}.' },
      en: { title: 'Refund issued', body: '{{money amountCents}} refunded for order {{order.number}}.' },
    },
  },

  // ─── Rendez-vous ──────────────────────────────────────────────────────────
  {
    key: 'appointment.requested',
    subject: { fr: 'Demande de rendez-vous reçue', en: 'Appointment request received' },
    html: {
      fr: `<h1>Demande bien reçue</h1><p>Votre demande pour <strong>{{appointment.serviceName}}</strong> le <strong>{{datetime appointment.startAt}}</strong> est en attente de validation. Vous serez prévenue dès sa confirmation.</p>{{#button appointmentUrl}}Voir mon rendez-vous{{/button}}`,
      en: `<h1>Request received</h1><p>Your request for <strong>{{appointment.serviceName}}</strong> on <strong>{{datetime appointment.startAt}}</strong> is awaiting confirmation. We'll let you know shortly.</p>{{#button appointmentUrl}}View my appointment{{/button}}`,
    },
    push: {
      fr: { title: 'Demande envoyée', body: '{{appointment.serviceName}} · {{datetime appointment.startAt}} — en attente de validation' },
      en: { title: 'Request sent', body: '{{appointment.serviceName}} · {{datetime appointment.startAt}} — awaiting confirmation' },
    },
  },
  {
    key: 'appointment.confirmed',
    subject: { fr: 'Rendez-vous confirmé le {{date appointment.startAt}}', en: 'Appointment confirmed on {{date appointment.startAt}}' },
    html: {
      fr: `<h1>C'est confirmé ✨</h1><p><strong>{{appointment.serviceName}}</strong><br>{{datetime appointment.startAt}} · {{appointment.durationLabel}}</p>{{#if location}}<p>Lieu : {{location}}</p>{{/if}}{{#if instructions}}<p><strong>Avant votre venue :</strong> {{instructions}}</p>{{/if}}{{#if appointment.depositPaidCents}}<p>{{#if appointment.isFullyPaid}}Paiement réglé en totalité : {{money appointment.depositPaidCents}}{{else}}Acompte réglé : {{money appointment.depositPaidCents}}{{#if appointment.balanceCents}} · reste à régler sur place : {{money appointment.balanceCents}}{{/if}}{{/if}}</p>{{/if}}{{#button appointmentUrl}}Gérer mon rendez-vous{{/button}}<p><a href="{{icsUrl}}">Ajouter à mon calendrier</a></p>`,
      en: `<h1>You're booked ✨</h1><p><strong>{{appointment.serviceName}}</strong><br>{{datetime appointment.startAt}} · {{appointment.durationLabel}}</p>{{#if location}}<p>Location: {{location}}</p>{{/if}}{{#if instructions}}<p><strong>Before you come:</strong> {{instructions}}</p>{{/if}}{{#if appointment.depositPaidCents}}<p>{{#if appointment.isFullyPaid}}Paid in full: {{money appointment.depositPaidCents}}{{else}}Deposit paid: {{money appointment.depositPaidCents}}{{#if appointment.balanceCents}} · balance due on site: {{money appointment.balanceCents}}{{/if}}{{/if}}</p>{{/if}}{{#button appointmentUrl}}Manage my appointment{{/button}}<p><a href="{{icsUrl}}">Add to my calendar</a></p>`,
    },
    push: {
      fr: { title: 'Rendez-vous confirmé ✨', body: '{{appointment.serviceName}} · {{datetime appointment.startAt}}' },
      en: { title: 'Appointment confirmed ✨', body: '{{appointment.serviceName}} · {{datetime appointment.startAt}}' },
    },
  },
  {
    key: 'appointment.declined',
    subject: { fr: 'Votre demande de rendez-vous', en: 'Your appointment request' },
    html: {
      fr: `<h1>Créneau indisponible</h1><p>Nous ne pouvons malheureusement pas honorer votre demande du {{datetime appointment.startAt}}.{{#if reason}} {{reason}}{{/if}} Choisissez un autre créneau quand vous le souhaitez.</p>{{#button (concat webUrl "/rendez-vous")}}Choisir un autre créneau{{/button}}`,
      en: `<h1>Slot unavailable</h1><p>Unfortunately we can't accept your request for {{datetime appointment.startAt}}.{{#if reason}} {{reason}}{{/if}} Feel free to choose another slot.</p>{{#button (concat webUrl "/rendez-vous")}}Choose another slot{{/button}}`,
    },
    push: {
      fr: { title: 'Créneau indisponible', body: 'Votre demande du {{date appointment.startAt}} n’a pas pu être acceptée.' },
      en: { title: 'Slot unavailable', body: 'Your request for {{date appointment.startAt}} could not be accepted.' },
    },
  },
  {
    key: 'appointment.rescheduled',
    subject: { fr: 'Rendez-vous déplacé au {{date appointment.startAt}}', en: 'Appointment moved to {{date appointment.startAt}}' },
    html: {
      fr: `<h1>Nouveau créneau</h1><p>Votre rendez-vous <strong>{{appointment.serviceName}}</strong> a été déplacé au <strong>{{datetime appointment.startAt}}</strong>.</p>{{#button appointmentUrl}}Voir mon rendez-vous{{/button}}<p><a href="{{icsUrl}}">Mettre à jour mon calendrier</a></p>`,
      en: `<h1>New time</h1><p>Your <strong>{{appointment.serviceName}}</strong> appointment has been moved to <strong>{{datetime appointment.startAt}}</strong>.</p>{{#button appointmentUrl}}View my appointment{{/button}}<p><a href="{{icsUrl}}">Update my calendar</a></p>`,
    },
    push: {
      fr: { title: 'Rendez-vous déplacé', body: 'Nouveau créneau : {{datetime appointment.startAt}}' },
      en: { title: 'Appointment moved', body: 'New time: {{datetime appointment.startAt}}' },
    },
  },
  {
    key: 'appointment.cancelled',
    subject: { fr: 'Rendez-vous annulé', en: 'Appointment cancelled' },
    html: {
      fr: `<h1>Rendez-vous annulé</h1><p>Votre rendez-vous <strong>{{appointment.serviceName}}</strong> du {{datetime appointment.startAt}} est annulé.{{#if refundCents}} L'acompte de {{money refundCents}} vous sera remboursé.{{/if}}</p>{{#button (concat webUrl "/rendez-vous")}}Reprendre rendez-vous{{/button}}`,
      en: `<h1>Appointment cancelled</h1><p>Your <strong>{{appointment.serviceName}}</strong> appointment on {{datetime appointment.startAt}} has been cancelled.{{#if refundCents}} Your {{money refundCents}} deposit will be refunded.{{/if}}</p>{{#button (concat webUrl "/rendez-vous")}}Book again{{/button}}`,
    },
    push: {
      fr: { title: 'Rendez-vous annulé', body: '{{appointment.serviceName}} · {{datetime appointment.startAt}}' },
      en: { title: 'Appointment cancelled', body: '{{appointment.serviceName}} · {{datetime appointment.startAt}}' },
    },
  },
  {
    key: 'appointment.reminder',
    subject: { fr: 'Rappel : votre rendez-vous {{when}}', en: 'Reminder: your appointment {{when}}' },
    html: {
      fr: `<h1>À très vite !</h1><p>Petit rappel : <strong>{{appointment.serviceName}}</strong> {{when}}, à <strong>{{time appointment.startAt}}</strong>.</p>{{#if instructions}}<p><strong>Pensez-y :</strong> {{instructions}}</p>{{/if}}{{#if location}}<p>Lieu : {{location}}</p>{{/if}}{{#button appointmentUrl}}Voir mon rendez-vous{{/button}}`,
      en: `<h1>See you soon!</h1><p>Quick reminder: <strong>{{appointment.serviceName}}</strong> {{when}}, at <strong>{{time appointment.startAt}}</strong>.</p>{{#if instructions}}<p><strong>Remember:</strong> {{instructions}}</p>{{/if}}{{#if location}}<p>Location: {{location}}</p>{{/if}}{{#button appointmentUrl}}View my appointment{{/button}}`,
    },
    push: {
      fr: { title: 'Rappel de rendez-vous', body: '{{appointment.serviceName}} {{when}} à {{time appointment.startAt}}' },
      en: { title: 'Appointment reminder', body: '{{appointment.serviceName}} {{when}} at {{time appointment.startAt}}' },
    },
  },
  {
    key: 'appointment.review',
    subject: { fr: 'Votre avis sur votre rendez-vous, {{customer.firstName}}', en: 'Your feedback on your appointment, {{customer.firstName}}' },
    html: {
      fr: `<h1>Merci pour votre visite !</h1><p>Bonjour {{customer.firstName}}, merci d'avoir choisi {{shop.tradeName}} pour <strong>{{appointment.serviceName}}</strong>. Votre avis sur Google, qu'il soit enthousiaste ou critique, nous aide à progresser et permet à d'autres clientes de nous trouver. Cela prend 30 secondes.</p>{{#button reviewUrl}}Laisser un avis Google{{/button}}<p class="muted">Une remarque à nous faire en privé ? Répondez simplement à cet e-mail.</p>`,
      en: `<h1>Thank you for your visit!</h1><p>Hi {{customer.firstName}}, thank you for choosing {{shop.tradeName}} for <strong>{{appointment.serviceName}}</strong>. Your Google review, whether glowing or critical, helps us improve and helps other customers find us. It takes 30 seconds.</p>{{#button reviewUrl}}Leave a Google review{{/button}}<p class="muted">Something to tell us privately? Just reply to this email.</p>`,
    },
    push: {
      fr: { title: 'Votre avis compte', body: '{{appointment.serviceName}} : un avis Google en 30 secondes' },
      en: { title: 'Your feedback matters', body: '{{appointment.serviceName}}: a Google review in 30 seconds' },
    },
  },
  {
    key: 'waitlist.available',
    subject: { fr: 'Un créneau s’est libéré', en: 'A slot just opened up' },
    html: {
      fr: `<h1>Un créneau s'est libéré</h1><p>Une place est disponible pour <strong>{{serviceName}}</strong> le {{date}}. Premier arrivé, premier servi !</p>{{#button bookingUrl}}Réserver maintenant{{/button}}`,
      en: `<h1>A slot just opened up</h1><p>A spot is available for <strong>{{serviceName}}</strong> on {{date}}. First come, first served!</p>{{#button bookingUrl}}Book now{{/button}}`,
    },
    push: {
      fr: { title: 'Un créneau s’est libéré', body: '{{serviceName}} · {{date}}' },
      en: { title: 'A slot just opened up', body: '{{serviceName}} · {{date}}' },
    },
  },

  // ─── Boutique ─────────────────────────────────────────────────────────────
  {
    key: 'stock.back',
    subject: { fr: '{{productName}} est de retour !', en: '{{productName}} is back!' },
    html: {
      fr: `<h1>De retour en stock</h1><p><strong>{{productName}}</strong> est à nouveau disponible. Les quantités sont limitées.</p>{{#button productUrl}}Je le veux{{/button}}`,
      en: `<h1>Back in stock</h1><p><strong>{{productName}}</strong> is available again. Limited quantities.</p>{{#button productUrl}}Get it now{{/button}}`,
    },
    push: {
      fr: { title: 'De retour en stock', body: '{{productName}} est à nouveau disponible.' },
      en: { title: 'Back in stock', body: '{{productName}} is available again.' },
    },
  },
  {
    key: 'cart.abandoned',
    subject: { fr: 'Vos soins vous attendent', en: 'Your hair care is waiting' },
    html: {
      fr: `<h1>Vous avez oublié quelque chose ?</h1><p>Votre panier est toujours là, prêt quand vous l'êtes.</p>{{#each items}}<p style="margin:4px 0">{{t name}} × {{quantity}} — {{money totalCents}}</p>{{/each}}{{#if promoCode}}<p>Un petit coup de pouce : utilisez le code <strong>{{promoCode}}</strong> à la validation de votre commande.</p>{{/if}}{{#button cartUrl}}Reprendre mon panier{{/button}}`,
      en: `<h1>Forgot something?</h1><p>Your cart is still here, ready when you are.</p>{{#each items}}<p style="margin:4px 0">{{t name}} × {{quantity}} — {{money totalCents}}</p>{{/each}}{{#if promoCode}}<p>A little nudge: use code <strong>{{promoCode}}</strong> at checkout.</p>{{/if}}{{#button cartUrl}}Back to my cart{{/button}}`,
    },
  },
  {
    key: 'newsletter.confirm',
    subject: { fr: 'Confirmez votre inscription', en: 'Confirm your subscription' },
    html: {
      fr: `<h1>Plus qu'un clic</h1><p>Confirmez votre inscription pour recevoir nos conseils beauté et nos offres exclusives.</p>{{#button link}}Je confirme{{/button}}`,
      en: `<h1>Just one click</h1><p>Confirm your subscription to get our beauty tips and exclusive offers.</p>{{#button link}}Confirm{{/button}}`,
    },
  },

  // ─── Notifications administratrice ────────────────────────────────────────
  {
    key: 'admin.order.new',
    subject: { fr: '🛍️ Nouvelle commande {{order.number}} · {{money order.totalCents}}', en: '🛍️ New order {{order.number}} · {{money order.totalCents}}' },
    html: {
      fr: `<h1>Nouvelle commande</h1><p><strong>{{order.number}}</strong> · {{money order.totalCents}}<br>{{order.shippingAddress.firstName}} {{order.shippingAddress.lastName}}, {{order.shippingAddress.city}}</p>${orderItemsTable}{{#button adminUrl}}Préparer la commande{{/button}}`,
      en: `<h1>New order</h1><p><strong>{{order.number}}</strong> · {{money order.totalCents}}<br>{{order.shippingAddress.firstName}} {{order.shippingAddress.lastName}}, {{order.shippingAddress.city}}</p>${orderItemsTable}{{#button adminUrl}}Prepare the order{{/button}}`,
    },
    push: {
      fr: { title: 'Nouvelle commande 🛍️', body: '{{order.number}} · {{money order.totalCents}}' },
      en: { title: 'New order 🛍️', body: '{{order.number}} · {{money order.totalCents}}' },
    },
  },
  {
    key: 'admin.appointment.new',
    subject: { fr: '📅 Nouveau rendez-vous · {{datetime appointment.startAt}}', en: '📅 New appointment · {{datetime appointment.startAt}}' },
    html: {
      fr: `<h1>Nouveau rendez-vous</h1><p><strong>{{appointment.serviceName}}</strong><br>{{datetime appointment.startAt}}<br>{{appointment.customerName}} · {{appointment.customerPhone}}</p>{{#if needsApproval}}<p><strong>À valider.</strong></p>{{/if}}{{#button adminUrl}}Ouvrir l'agenda{{/button}}`,
      en: `<h1>New appointment</h1><p><strong>{{appointment.serviceName}}</strong><br>{{datetime appointment.startAt}}<br>{{appointment.customerName}} · {{appointment.customerPhone}}</p>{{#if needsApproval}}<p><strong>Needs approval.</strong></p>{{/if}}{{#button adminUrl}}Open calendar{{/button}}`,
    },
    push: {
      fr: { title: 'Nouveau rendez-vous 📅', body: '{{appointment.customerName}} · {{datetime appointment.startAt}}' },
      en: { title: 'New appointment 📅', body: '{{appointment.customerName}} · {{datetime appointment.startAt}}' },
    },
  },
  {
    key: 'admin.appointment.moved',
    subject: { fr: 'Rendez-vous déplacé · {{datetime appointment.startAt}}', en: 'Appointment moved · {{datetime appointment.startAt}}' },
    html: {
      fr: `<p>{{appointment.customerName}} a déplacé son rendez-vous <strong>{{appointment.serviceName}}</strong> au {{datetime appointment.startAt}}.</p>{{#button adminUrl}}Ouvrir l'agenda{{/button}}`,
      en: `<p>{{appointment.customerName}} moved the <strong>{{appointment.serviceName}}</strong> appointment to {{datetime appointment.startAt}}.</p>{{#button adminUrl}}Open calendar{{/button}}`,
    },
    push: {
      fr: { title: 'Rendez-vous déplacé', body: '{{appointment.customerName}} · {{datetime appointment.startAt}}' },
      en: { title: 'Appointment moved', body: '{{appointment.customerName}} · {{datetime appointment.startAt}}' },
    },
  },
  {
    key: 'admin.appointment.cancelled',
    subject: { fr: 'Rendez-vous annulé · {{datetime appointment.startAt}}', en: 'Appointment cancelled · {{datetime appointment.startAt}}' },
    html: {
      fr: `<p>{{appointment.customerName}} a annulé son rendez-vous <strong>{{appointment.serviceName}}</strong> du {{datetime appointment.startAt}}.</p>{{#button adminUrl}}Ouvrir l'agenda{{/button}}`,
      en: `<p>{{appointment.customerName}} cancelled the <strong>{{appointment.serviceName}}</strong> appointment on {{datetime appointment.startAt}}.</p>{{#button adminUrl}}Open calendar{{/button}}`,
    },
    push: {
      fr: { title: 'Rendez-vous annulé', body: '{{appointment.customerName}} · {{datetime appointment.startAt}}' },
      en: { title: 'Appointment cancelled', body: '{{appointment.customerName}} · {{datetime appointment.startAt}}' },
    },
  },
  {
    key: 'admin.order.cancelled',
    subject: { fr: 'Commande {{order.number}} annulée', en: 'Order {{order.number}} cancelled' },
    html: {
      fr: `<p>La commande <strong>{{order.number}}</strong> a été annulée.{{#if reason}} Motif : {{reason}}.{{/if}}</p>{{#button adminUrl}}Voir la commande{{/button}}`,
      en: `<p>Order <strong>{{order.number}}</strong> has been cancelled.{{#if reason}} Reason: {{reason}}.{{/if}}</p>{{#button adminUrl}}View order{{/button}}`,
    },
    push: {
      fr: { title: 'Commande annulée', body: '{{order.number}}' },
      en: { title: 'Order cancelled', body: '{{order.number}}' },
    },
  },
  {
    key: 'admin.payment.alert',
    subject: { fr: '⚠️ Paiement : {{title}}', en: '⚠️ Payment: {{title}}' },
    html: {
      fr: `<h1>{{title}}</h1><p>{{message}}</p>{{#if amountCents}}<p>Montant concerné : <strong>{{money amountCents}}</strong></p>{{/if}}{{#button adminUrl}}Ouvrir le dossier{{/button}}`,
      en: `<h1>{{title}}</h1><p>{{message}}</p>{{#if amountCents}}<p>Amount: <strong>{{money amountCents}}</strong></p>{{/if}}{{#button adminUrl}}Open the record{{/button}}`,
    },
    push: {
      fr: { title: '⚠️ {{title}}', body: '{{message}}' },
      en: { title: '⚠️ {{title}}', body: '{{message}}' },
    },
  },
  {
    key: 'admin.stock.low',
    subject: { fr: '⚠️ Stock bas : {{productName}}', en: '⚠️ Low stock: {{productName}}' },
    html: {
      fr: `<p>Il ne reste que <strong>{{stock}}</strong> unité(s) de <strong>{{productName}}</strong> ({{sku}}).</p>{{#button adminUrl}}Réapprovisionner{{/button}}`,
      en: `<p>Only <strong>{{stock}}</strong> unit(s) of <strong>{{productName}}</strong> ({{sku}}) left.</p>{{#button adminUrl}}Restock{{/button}}`,
    },
    push: {
      fr: { title: 'Stock bas ⚠️', body: '{{productName}} : {{stock}} restant(s)' },
      en: { title: 'Low stock ⚠️', body: '{{productName}}: {{stock}} left' },
    },
  },
  {
    key: 'admin.review.new',
    subject: { fr: 'Nouvel avis à modérer ({{rating}}★)', en: 'New review to moderate ({{rating}}★)' },
    html: {
      fr: `<p>Nouvel avis {{rating}}★ sur <strong>{{productName}}</strong> :</p><blockquote>{{body}}</blockquote>{{#button adminUrl}}Modérer{{/button}}`,
      en: `<p>New {{rating}}★ review on <strong>{{productName}}</strong>:</p><blockquote>{{body}}</blockquote>{{#button adminUrl}}Moderate{{/button}}`,
    },
    push: {
      fr: { title: 'Nouvel avis à modérer', body: '{{rating}}★ · {{productName}}' },
      en: { title: 'New review to moderate', body: '{{rating}}★ · {{productName}}' },
    },
  },
  // ─── Revendeurs ───────────────────────────────────────────────────────────
  {
    key: 'reseller.received',
    subject: { fr: 'Votre demande revendeur est bien arrivée', en: 'We received your reseller application' },
    html: {
      fr: `<h1>Demande reçue</h1><p>Bonjour {{reseller.firstName}}, merci pour votre intérêt. La demande de <strong>{{reseller.companyName}}</strong> est à l'étude : nous vous contacterons pour en discuter.</p>`,
      en: `<h1>Application received</h1><p>Hi {{reseller.firstName}}, thank you for your interest. The application from <strong>{{reseller.companyName}}</strong> is being reviewed: we will contact you to discuss it.</p>`,
    },
  },
  {
    key: 'reseller.approved',
    subject: { fr: 'Bienvenue parmi nos revendeurs !', en: 'Welcome to our resellers!' },
    html: {
      fr: `<h1>Votre accès revendeur est ouvert</h1><p>Bonjour {{reseller.firstName}}, <strong>{{reseller.companyName}}</strong> peut désormais commander à tarif professionnel.</p>{{#if needsPassword}}<p>Commencez par choisir votre mot de passe.</p>{{#button link}}Choisir mon mot de passe{{/button}}<p class="muted">Lien valable 72 heures. Au-delà, utilisez « Mot de passe oublié » sur la page de connexion.</p>{{else}}{{#button link}}Ouvrir mon espace revendeur{{/button}}{{/if}}`,
      en: `<h1>Your reseller access is open</h1><p>Hi {{reseller.firstName}}, <strong>{{reseller.companyName}}</strong> can now order at trade prices.</p>{{#if needsPassword}}<p>Start by choosing your password.</p>{{#button link}}Choose my password{{/button}}<p class="muted">Valid for 72 hours. After that, use “Forgot password” on the sign-in page.</p>{{else}}{{#button link}}Open my reseller area{{/button}}{{/if}}`,
    },
  },
  {
    key: 'reseller.rejected',
    subject: { fr: 'Votre demande revendeur', en: 'Your reseller application' },
    html: {
      fr: `<h1>Merci pour votre demande</h1><p>Bonjour {{reseller.firstName}}, nous ne pouvons pas donner suite à votre demande pour le moment.</p>{{#if reason}}<blockquote>{{reason}}</blockquote>{{/if}}<p>Vous pouvez nous écrire en répondant à cet e-mail.</p>`,
      en: `<h1>Thank you for applying</h1><p>Hi {{reseller.firstName}}, we cannot accept your application for now.</p>{{#if reason}}<blockquote>{{reason}}</blockquote>{{/if}}<p>You can reply to this email to reach us.</p>`,
    },
  },
  {
    key: 'reseller.suspended',
    subject: { fr: 'Votre accès revendeur est suspendu', en: 'Your reseller access is suspended' },
    html: {
      fr: `<h1>Accès suspendu</h1><p>Bonjour {{reseller.firstName}}, l'accès revendeur de <strong>{{reseller.companyName}}</strong> est suspendu.</p>{{#if reason}}<blockquote>{{reason}}</blockquote>{{/if}}<p>Vos commandes déjà payées sont honorées. Répondez à cet e-mail pour en parler.</p>`,
      en: `<h1>Access suspended</h1><p>Hi {{reseller.firstName}}, the reseller access of <strong>{{reseller.companyName}}</strong> is suspended.</p>{{#if reason}}<blockquote>{{reason}}</blockquote>{{/if}}<p>Orders already paid will be honoured. Reply to this email to discuss it.</p>`,
    },
  },
  {
    key: 'admin.reseller.new',
    subject: { fr: '🤝 Demande revendeur : {{reseller.companyName}}', en: '🤝 Reseller application: {{reseller.companyName}}' },
    html: {
      fr: `<p><strong>{{name}}</strong> — {{reseller.companyName}} ({{reseller.city}})</p><p>{{reseller.email}} · {{reseller.phone}}</p>{{#if reseller.message}}<blockquote>{{reseller.message}}</blockquote>{{/if}}{{#button adminUrl}}Étudier la demande{{/button}}`,
      en: `<p><strong>{{name}}</strong> — {{reseller.companyName}} ({{reseller.city}})</p><p>{{reseller.email}} · {{reseller.phone}}</p>{{#if reseller.message}}<blockquote>{{reseller.message}}</blockquote>{{/if}}{{#button adminUrl}}Review the application{{/button}}`,
    },
    push: {
      fr: { title: 'Demande revendeur', body: '{{reseller.companyName}} ({{reseller.city}})' },
      en: { title: 'Reseller application', body: '{{reseller.companyName}} ({{reseller.city}})' },
    },
  },
  {
    key: 'admin.contact.new',
    subject: { fr: '✉️ Message de {{name}}', en: '✉️ Message from {{name}}' },
    html: {
      fr: `<p><strong>{{name}}</strong> ({{email}}{{#if phone}} · {{phone}}{{/if}})</p>{{#if subject}}<p><strong>{{subject}}</strong></p>{{/if}}<blockquote>{{message}}</blockquote>{{#button adminUrl}}Répondre{{/button}}`,
      en: `<p><strong>{{name}}</strong> ({{email}}{{#if phone}} · {{phone}}{{/if}})</p>{{#if subject}}<p><strong>{{subject}}</strong></p>{{/if}}<blockquote>{{message}}</blockquote>{{#button adminUrl}}Reply{{/button}}`,
    },
    push: {
      fr: { title: 'Nouveau message', body: '{{name}} : {{subject}}' },
      en: { title: 'New message', body: '{{name}}: {{subject}}' },
    },
  },
];
