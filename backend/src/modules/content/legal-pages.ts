/**
 * Pages légales de la boutique (FR / EN), générées à partir des réglages réels :
 * identité, TVA, livraison, retours, acompte et délai d'annulation des rendez-vous.
 *
 * Utilisé par prisma/seed-legal.ts  (npm run db:legal).
 * Toute information manquante est signalée dans la page par un repère visible « [à compléter : … ] ».
 */

type Lang = 'fr' | 'en';
type Loc = { fr?: string; en?: string } | null | undefined;

export interface LegalCtx {
  name: string;
  legalName?: string | null;
  legalForm?: string | null;
  siret?: string | null;
  vatNumber?: string | null;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
  director?: string | null;
  mediatorName?: string | null;
  mediatorUrl?: string | null;
  /** Délai de retour affiché (jours) — jamais en dessous du minimum légal de 14 jours */
  returnDays: number;
  vatFranchise: boolean;
  franchiseMention: string;
  freeShippingCents: number | null;
  cancelNoticeHours: number;
  minNoticeHours: number;
  depositRefundable: boolean;
  /** Pourcentage d'acompte commun à toutes les prestations (null = variable ou aucun) */
  depositPercent: number | null;
  hasDeposit: boolean;
  /** Réservation gratuite : la cliente peut payer sur place, verser l'acompte de son choix ou tout régler en ligne */
  payOnSite?: boolean;
  /** Acompte minimum accepté en ligne (centimes) */
  minDepositCents?: number;
  requireAccount: boolean;
  guestCheckout: boolean;
  paymentTimeoutMinutes: number;
  appointmentLocation: Loc;
  carriers: string[];
  zones: { name: Loc; rates: { name: Loc; priceCents: number; freeAboveCents: number | null; estimate: Loc }[] }[];
  date?: Date;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildLegalPages(c: LegalCtx) {
  const missing = new Set<string>();
  const date = c.date ?? new Date();
  const days = Math.max(14, c.returnDays || 14);

  const make = (l: Lang) => {
    const fr = l === 'fr';
    const L = (x: Loc) => esc((x?.[l] ?? x?.fr ?? '').toString());
    const eur = (cents: number) => new Intl.NumberFormat(fr ? 'fr-FR' : 'en-IE', { style: 'currency', currency: 'EUR' }).format(cents / 100);
    const v = (val: string | null | undefined, labelFr: string, labelEn: string) => {
      if (val && val.trim()) return esc(val.trim());
      missing.add(labelFr);
      return `<mark>[${fr ? 'à compléter' : 'to be completed'} : ${fr ? labelFr : labelEn}]</mark>`;
    };
    const name = esc(c.name);
    const legalName = v(c.legalName || c.name, 'raison sociale', 'legal name');
    const mail = c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : v(null, 'e-mail de contact', 'contact email');
    const updated = `<p><em>${fr ? 'Dernière mise à jour' : 'Last updated'} : ${date.toLocaleDateString(fr ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</em></p>`;
    const mediator = c.mediatorName
      ? `${esc(c.mediatorName)}${c.mediatorUrl ? ` — <a href="${esc(c.mediatorUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.mediatorUrl)}</a>` : ''}`
      : v(null, 'médiateur de la consommation (nom et site)', 'consumer mediator (name and website)');
    const deposit = c.depositPercent === 100
      ? fr ? 'le <strong>paiement intégral</strong> de la prestation' : 'the <strong>full payment</strong> of the service'
      : c.depositPercent
      ? fr ? `un acompte de <strong>${c.depositPercent} %</strong>` : `a <strong>${c.depositPercent}%</strong> deposit`
      : fr ? 'un acompte, dont le montant est indiqué lors de la réservation' : 'a deposit, the amount of which is shown when you book';

    // ── Mentions légales ────────────────────────────────────────────────────────
    const tva = c.vatFranchise ? esc(c.franchiseMention) : v(c.vatNumber, 'n° de TVA', 'VAT number');
    const legal = fr
      ? `${updated}
<h2>Éditeur du site</h2>
<p>Le site <strong>${name}</strong> est édité par <strong>${legalName}</strong>${c.legalForm ? `, ${esc(c.legalForm)}` : ''}.</p>
<ul>
<li>SIRET : ${v(c.siret, 'SIRET', 'SIRET')}</li>
<li>TVA : ${tva}</li>
<li>Adresse : ${v(c.address, 'adresse', 'address')}</li>
<li>E-mail : ${mail}</li>
${c.phone ? `<li>Téléphone : ${esc(c.phone)}</li>` : ''}
<li>Directeur de la publication : ${v(c.director, 'directeur de la publication', 'publication director')}</li>
</ul>
<h2>Hébergement</h2>
<ul>
<li>Site web : Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis — <a href="https://vercel.com" target="_blank" rel="noopener noreferrer">vercel.com</a></li>
<li>Serveur applicatif et base de données : Render (render.com) et Neon (neon.tech)</li>
<li>Stockage des images : Cloudflare (cloudflare.com)</li>
</ul>
<h2>Propriété intellectuelle</h2>
<p>La marque, le logo, les textes, les photographies, les vidéos et les fiches produits du site sont la propriété de ${name} ou utilisés avec autorisation. Toute reproduction, représentation ou réutilisation, totale ou partielle, sans accord écrit préalable est interdite.</p>
<h2>Responsabilité</h2>
<p>Nous apportons le plus grand soin aux informations publiées, sans pouvoir garantir l’absence d’erreur. Les photographies sont non contractuelles : les nuances et textures peuvent légèrement varier, nos soins étant fabriqués de façon artisanale. Nous ne sommes pas responsables du contenu des sites tiers vers lesquels le site renvoie (réseaux sociaux notamment).</p>
<h2>Données personnelles et cookies</h2>
<p>Voir notre <a href="/confidentialite">politique de confidentialité</a> et notre <a href="/cookies">politique cookies</a>.</p>
<h2>Médiation de la consommation</h2>
<p>Après une réclamation écrite restée sans réponse satisfaisante, vous pouvez recourir gratuitement au médiateur de la consommation : ${mediator}.</p>
<h2>Droit applicable</h2>
<p>Le site est régi par le droit français. En cas de litige, et à défaut d’accord amiable, les tribunaux français sont compétents, sans préjudice des règles protectrices applicables aux consommateurs.</p>`
      : `${updated}
<h2>Publisher</h2>
<p>The <strong>${name}</strong> website is published by <strong>${legalName}</strong>${c.legalForm ? `, ${esc(c.legalForm)}` : ''}.</p>
<ul>
<li>SIRET: ${v(c.siret, 'SIRET', 'SIRET')}</li>
<li>VAT: ${tva}</li>
<li>Address: ${v(c.address, 'adresse', 'address')}</li>
<li>Email: ${mail}</li>
${c.phone ? `<li>Phone: ${esc(c.phone)}</li>` : ''}
<li>Publication director: ${v(c.director, 'directeur de la publication', 'publication director')}</li>
</ul>
<h2>Hosting</h2>
<ul>
<li>Website: Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA — <a href="https://vercel.com" target="_blank" rel="noopener noreferrer">vercel.com</a></li>
<li>Application server and database: Render (render.com) and Neon (neon.tech)</li>
<li>Image storage: Cloudflare (cloudflare.com)</li>
</ul>
<h2>Intellectual property</h2>
<p>The brand, logo, texts, photographs, videos and product pages are the property of ${name} or used with permission. Any reproduction, display or reuse, in whole or in part, without prior written consent is prohibited.</p>
<h2>Liability</h2>
<p>We take great care over the information we publish but cannot guarantee it is error-free. Photographs are not contractual: shades and textures may vary slightly as our care products are handmade. We are not responsible for the content of third-party websites linked from this site (social networks in particular).</p>
<h2>Personal data and cookies</h2>
<p>See our <a href="/confidentialite">privacy policy</a> and our <a href="/cookies">cookie policy</a>.</p>
<h2>Consumer mediation</h2>
<p>If a written complaint has not been satisfactorily resolved, you may use, free of charge, the consumer mediator: ${mediator}.</p>
<h2>Governing law</h2>
<p>This website is governed by French law. In the event of a dispute, and failing an amicable settlement, the French courts have jurisdiction, without prejudice to the mandatory consumer protection rules that apply to you.</p>`;

    // ── CGV ─────────────────────────────────────────────────────────────────────
    const cgv = fr
      ? `${updated}
<h2>1. Objet</h2>
<p>Les présentes conditions régissent les ventes de produits de soin conclues sur ce site entre ${legalName} (« nous ») et toute personne agissant en tant que consommateur (« vous »). Elles s’appliquent à toute commande ; la réservation de prestations est régie par les <a href="/conditions-rendez-vous">conditions de rendez-vous</a>.</p>
<h2>2. Produits</h2>
<p>Nos soins capillaires sont fabriqués de façon artisanale. Chaque fiche présente leur description, leur usage, leurs précautions et, lorsqu’elle est disponible, leur composition. Les photographies sont non contractuelles et les produits sont proposés dans la limite des stocks disponibles.</p>
<h2>3. Prix</h2>
<p>Les prix sont indiqués en euros, toutes taxes comprises${c.vatFranchise ? ` (${esc(c.franchiseMention)})` : ''}. Les frais de livraison, affichés avant le paiement, s’y ajoutent. Nous pouvons modifier nos prix à tout moment ; le prix applicable est celui affiché au moment de votre commande.</p>
<h2>4. Commande</h2>
<p>${c.guestCheckout ? 'Vous pouvez commander avec ou sans compte.' : 'Pour commander, vous devez créer un compte client avec une adresse complète.'} La commande est enregistrée après validation du paiement, puis confirmée par e-mail. Nous pouvons refuser ou annuler une commande pour motif légitime (rupture de stock, anomalie de paiement, litige en cours) ; vous êtes alors intégralement remboursé(e).</p>
<h2>5. Paiement</h2>
<p>Le paiement s’effectue en ligne par carte bancaire via notre prestataire sécurisé Stripe ; nous ne voyons ni ne conservons vos données bancaires. Le panier est réservé ${c.paymentTimeoutMinutes} minutes pour finaliser le paiement. Les produits restent notre propriété jusqu’au paiement complet.</p>
<h2>6. Livraison</h2>
<p>Modes, tarifs et délais : voir <a href="/livraison-retours">Livraisons et retours</a>. Les délais sont indicatifs ; un retard de livraison ne donne lieu à indemnité que dans les cas prévus par la loi.</p>
<h2>7. Droit de rétractation</h2>
<p>Vous disposez de ${days} jours à compter de la réception pour vous rétracter, sans motif, selon les modalités et les exceptions (produits descellés pour raisons d’hygiène) décrites dans <a href="/livraison-retours">Livraisons et retours</a>.</p>
<h2>8. Garanties légales</h2>
<p>Nous restons tenus de la garantie légale de conformité (articles L.217-3 et suivants du Code de la consommation) et de la garantie des vices cachés (articles 1641 et suivants du Code civil). En cas de produit défectueux ou non conforme, contactez-nous : ${mail}.</p>
<h2>9. Données personnelles</h2>
<p>Vos données sont traitées conformément à notre <a href="/confidentialite">politique de confidentialité</a>.</p>
<h2>10. Réclamations, médiation et droit applicable</h2>
<p>Pour toute réclamation, écrivez-nous à ${mail}. À défaut de solution amiable, vous pouvez saisir gratuitement le médiateur de la consommation : ${mediator}. Les présentes conditions sont soumises au droit français, sans préjudice des dispositions impératives plus favorables de votre pays de résidence.</p>`
      : `${updated}
<h2>1. Purpose</h2>
<p>These terms govern sales of care products made on this site between ${legalName} (“we”) and any person acting as a consumer (“you”). They apply to every order; appointment bookings are governed by the <a href="/conditions-rendez-vous">appointment terms</a>.</p>
<h2>2. Products</h2>
<p>Our hair care products are handmade. Each product page describes them, their use, precautions and, when available, their ingredients. Photographs are not contractual and products are offered while stock lasts.</p>
<h2>3. Prices</h2>
<p>Prices are in euros, all taxes included${c.vatFranchise ? ` (${esc(c.franchiseMention)})` : ''}. Delivery costs, shown before payment, are added. We may change our prices at any time; the price that applies is the one displayed when you place your order.</p>
<h2>4. Ordering</h2>
<p>${c.guestCheckout ? 'You can order with or without an account.' : 'To order, you need to create a customer account with a full address.'} Your order is recorded once payment is validated, then confirmed by email. We may refuse or cancel an order for a legitimate reason (out of stock, payment issue, ongoing dispute); you are then fully refunded.</p>
<h2>5. Payment</h2>
<p>Payment is made online by card through our secure provider Stripe; we neither see nor store your card details. Your basket is held for ${c.paymentTimeoutMinutes} minutes to complete payment. Products remain our property until paid in full.</p>
<h2>6. Delivery</h2>
<p>Methods, prices and lead times: see <a href="/livraison-retours">Shipping &amp; returns</a>. Lead times are indicative; late delivery gives rise to compensation only in the cases provided by law.</p>
<h2>7. Right of withdrawal</h2>
<p>You have ${days} days from receipt to withdraw without giving a reason, under the terms and exceptions (unsealed products, for hygiene reasons) described in <a href="/livraison-retours">Shipping &amp; returns</a>.</p>
<h2>8. Legal guarantees</h2>
<p>We remain bound by the legal guarantee of conformity (articles L.217-3 et seq. of the French Consumer Code) and the guarantee against hidden defects (articles 1641 et seq. of the French Civil Code). If a product is faulty or not as described, contact us: ${mail}.</p>
<h2>9. Personal data</h2>
<p>Your data is processed in accordance with our <a href="/confidentialite">privacy policy</a>.</p>
<h2>10. Complaints, mediation and governing law</h2>
<p>For any complaint, write to ${mail}. Failing an amicable solution, you may refer the matter free of charge to the consumer mediator: ${mediator}. These terms are governed by French law, without prejudice to any more favourable mandatory provisions of your country of residence.</p>`;

    // ── Conditions de rendez-vous ───────────────────────────────────────────────
    const place = c.appointmentLocation ? L(c.appointmentLocation) : '';
    const appt = fr
      ? `${updated}
<h2>Réserver</h2>
<p>Choisissez votre prestation et un créneau disponible en ligne${c.requireAccount ? ' (un compte client est nécessaire)' : ''}. Les réservations se font au moins ${c.minNoticeHours} h à l’avance. Vous recevez une confirmation par e-mail, puis des rappels avant le rendez-vous.</p>
<h2>Prix et acompte</h2>
<p>${c.payOnSite ? `La réservation en ligne est <strong>gratuite</strong> : vous pouvez régler la prestation sur place. Si vous le souhaitez, vous pouvez aussi verser en ligne un acompte du montant de votre choix${c.minDepositCents ? ` (${eur(c.minDepositCents)} minimum)` : ''} ou payer la totalité ; ce montant est déduit du prix final.` : c.hasDeposit ? `La réservation est confirmée par ${deposit}${c.depositPercent === 100 ? '.' : ', déduit du prix final.'}` : 'Le prix est réglé lors de la prestation.'} Pour les prestations affichées « à partir de », le prix définitif dépend de la longueur, du volume et de la technique ; il vous est confirmé avant de commencer.</p>
<h2>Annulation et report</h2>
<ul>
<li>Annulation ou report gratuit jusqu’à <strong>${c.cancelNoticeHours} h</strong> avant le rendez-vous, depuis votre compte ou en nous écrivant.</li>
<li>${c.payOnSite ? (c.depositRefundable ? `Dans ce délai, aucun frais n’est dû et la somme éventuellement versée en ligne vous est remboursée ou reportée sur le nouveau créneau.` : `Dans ce délai, aucun frais n’est dû ; la somme éventuellement versée en ligne n’est pas remboursable mais elle est reportée sur le nouveau créneau en cas de report.`) : c.hasDeposit ? (c.depositRefundable ? `Dans ce délai, l’acompte vous est remboursé ou reporté sur le nouveau créneau.` : `L’acompte n’est pas remboursable ; il est reporté sur le nouveau créneau en cas de report.`) : 'Aucun frais n’est dû dans ce délai.'}</li>
<li>Passé ce délai, ou en cas d’absence, ${c.payOnSite ? 'l’acompte éventuellement versé reste acquis' : c.hasDeposit ? 'l’acompte reste acquis' : 'nous pouvons facturer une partie de la prestation'} afin de couvrir le temps réservé.</li>
</ul>
<h2>Le jour du rendez-vous</h2>
<p>${place ? `Lieu : ${place}. ` : ''}Merci d’arriver à l’heure et de suivre les consignes indiquées sur la fiche de la prestation (cheveux propres, démêlés…). En cas de retard, la prestation peut être écourtée ou, si le retard est important, reportée (l’acompte reste alors acquis). Prévenez-nous de toute allergie ou sensibilité du cuir chevelu avant de commencer.</p>
<h2>Droit de rétractation</h2>
<p>En réservant, vous demandez que la prestation soit réalisée à la date choisie. Une fois la prestation pleinement exécutée, vous ne disposez plus du droit de rétractation (article L.221-28 1° du Code de la consommation). Les règles ci-dessus s’appliquent sans préjudice de vos droits légaux.</p>
<h2>Photos</h2>
<p>Avec votre accord uniquement, nous pouvons photographier le résultat pour le partager. Vous pouvez refuser ou retirer votre accord à tout moment.</p>
<h2>Une question ?</h2>
<p>Écrivez-nous à ${mail}.</p>`
      : `${updated}
<h2>Booking</h2>
<p>Choose your service and an available slot online${c.requireAccount ? ' (a customer account is required)' : ''}. Bookings must be made at least ${c.minNoticeHours} hours in advance. You receive an email confirmation, then reminders before your appointment.</p>
<h2>Price and deposit</h2>
<p>${c.payOnSite ? `Booking online is <strong>free</strong>: you can pay for the service on site. If you wish, you can also pay a deposit of your choice online${c.minDepositCents ? ` (minimum ${eur(c.minDepositCents)})` : ''} or the full amount; it is deducted from the final price.` : c.hasDeposit ? `Your booking is confirmed with ${deposit}${c.depositPercent === 100 ? '.' : ', deducted from the final price.'}` : 'The price is paid at the appointment.'} For services shown as “from”, the final price depends on length, volume and technique; it is confirmed before we start.</p>
<h2>Cancellation and rescheduling</h2>
<ul>
<li>Free cancellation or rescheduling up to <strong>${c.cancelNoticeHours} hours</strong> before the appointment, from your account or by writing to us.</li>
<li>${c.payOnSite ? (c.depositRefundable ? 'Within this period, no charge applies and any amount paid online is refunded or carried over to the new slot.' : 'Within this period, no charge applies; any amount paid online is non-refundable but carried over to the new slot if you reschedule.') : c.hasDeposit ? (c.depositRefundable ? 'Within this period, your deposit is refunded or carried over to the new slot.' : 'The deposit is non-refundable; it is carried over to the new slot if you reschedule.') : 'No charge applies within this period.'}</li>
<li>After this period, or if you do not show up, ${c.payOnSite ? 'any deposit paid is retained' : c.hasDeposit ? 'the deposit is retained' : 'we may charge part of the service'} to cover the time reserved.</li>
</ul>
<h2>On the day</h2>
<p>${place ? `Location: ${place}. ` : ''}Please arrive on time and follow the instructions on the service page (clean, detangled hair…). If you are late, the service may be shortened or, if the delay is significant, rescheduled (the deposit is then retained). Please tell us about any allergy or scalp sensitivity before we start.</p>
<h2>Right of withdrawal</h2>
<p>By booking, you ask for the service to be carried out on the chosen date. Once the service has been fully performed, you no longer have a right of withdrawal (article L.221-28 1° of the French Consumer Code). The rules above apply without prejudice to your statutory rights.</p>
<h2>Photos</h2>
<p>Only with your consent may we photograph the result to share it. You can refuse or withdraw your consent at any time.</p>
<h2>Any questions?</h2>
<p>Write to us at ${mail}.</p>`;

    // ── Confidentialité ─────────────────────────────────────────────────────────
    const privacy = fr
      ? `${updated}
<p>Cette politique explique quelles données personnelles nous collectons sur ce site, pourquoi, et comment exercer vos droits (RGPD et loi Informatique et Libertés).</p>
<h2>Responsable du traitement</h2>
<p>${legalName} — ${v(c.address, 'adresse', 'address')} — ${mail}</p>
<h2>Données collectées et finalités</h2>
<ul>
<li><strong>Compte et commandes</strong> (identité, e-mail, téléphone, adresses, historique d’achats) : créer votre compte, traiter et livrer vos commandes, facturer, assurer le service après-vente. <em>Base : exécution du contrat, obligation légale.</em></li>
<li><strong>Rendez-vous</strong> (prestation, créneau, informations utiles à la prestation) : gérer vos réservations et vos rappels. <em>Base : exécution du contrat.</em></li>
<li><strong>Newsletter et notifications</strong> : vous informer de nos nouveautés et offres. <em>Base : votre consentement, retirable à tout moment (lien de désinscription, paramètres de notification).</em></li>
<li><strong>Messages, avis</strong> : répondre à vos demandes et publier vos avis si vous le souhaitez. <em>Base : intérêt légitime, consentement.</em></li>
<li><strong>Sécurité</strong> (journaux techniques, prévention de la fraude) : protéger le site et vos paiements. <em>Base : intérêt légitime.</em></li>
</ul>
<h2>Destinataires</h2>
<p>Vos données ne sont jamais vendues. Elles sont accessibles à notre équipe et à nos prestataires, dans la limite nécessaire : hébergement et base de données (Vercel, Render, Neon, Cloudflare), paiement (Stripe), envoi d’e-mails, transporteurs${c.carriers.length ? ` (${c.carriers.map(esc).join(', ')})` : ''}. Certains sont situés hors de l’Union européenne (États-Unis) : les transferts sont encadrés par des clauses contractuelles types ou le Data Privacy Framework.</p>
<h2>Durées de conservation</h2>
<ul>
<li>Compte client : tant qu’il est actif, puis 3 ans après le dernier contact.</li>
<li>Factures et pièces comptables : 10 ans (obligation légale).</li>
<li>Newsletter : jusqu’à votre désinscription ou 3 ans sans interaction.</li>
<li>Journaux techniques : 12 mois au plus.</li>
</ul>
<h2>Vos droits</h2>
<p>Vous pouvez demander l’accès, la rectification, l’effacement, la limitation ou la portabilité de vos données, vous opposer à leur traitement et définir des directives après décès, en écrivant à ${mail}. Nous répondons sous un mois. Vous pouvez aussi introduire une réclamation auprès de la CNIL (<a href="https://www.cnil.fr" target="_blank" rel="noopener noreferrer">cnil.fr</a>).</p>
<h2>Sécurité</h2>
<p>Connexion chiffrée (HTTPS), mots de passe protégés, accès restreints. Le paiement est assuré par Stripe : nous ne conservons aucune donnée de carte bancaire.</p>
<h2>Mineurs</h2>
<p>Le site s’adresse aux adultes ; les moins de 15 ans ne peuvent créer de compte sans l’accord de leur représentant légal.</p>
<h2>Cookies</h2>
<p>Voir notre <a href="/cookies">politique cookies</a>.</p>`
      : `${updated}
<p>This policy explains what personal data we collect on this site, why, and how to exercise your rights (GDPR and the French Data Protection Act).</p>
<h2>Data controller</h2>
<p>${legalName} — ${v(c.address, 'adresse', 'address')} — ${mail}</p>
<h2>Data collected and purposes</h2>
<ul>
<li><strong>Account and orders</strong> (identity, email, phone, addresses, purchase history): create your account, process and deliver orders, invoice, provide after-sales service. <em>Basis: contract, legal obligation.</em></li>
<li><strong>Appointments</strong> (service, slot, information useful for the service): manage your bookings and reminders. <em>Basis: contract.</em></li>
<li><strong>Newsletter and notifications</strong>: keep you posted on news and offers. <em>Basis: your consent, which you can withdraw at any time (unsubscribe link, notification settings).</em></li>
<li><strong>Messages, reviews</strong>: answer your requests and publish your reviews if you wish. <em>Basis: legitimate interest, consent.</em></li>
<li><strong>Security</strong> (technical logs, fraud prevention): protect the site and your payments. <em>Basis: legitimate interest.</em></li>
</ul>
<h2>Recipients</h2>
<p>Your data is never sold. It is accessible to our team and to our providers, as far as necessary: hosting and database (Vercel, Render, Neon, Cloudflare), payment (Stripe), email delivery, carriers${c.carriers.length ? ` (${c.carriers.map(esc).join(', ')})` : ''}. Some are located outside the European Union (United States): transfers are covered by standard contractual clauses or the Data Privacy Framework.</p>
<h2>Retention</h2>
<ul>
<li>Customer account: while active, then 3 years after the last contact.</li>
<li>Invoices and accounting records: 10 years (legal obligation).</li>
<li>Newsletter: until you unsubscribe or 3 years without interaction.</li>
<li>Technical logs: 12 months at most.</li>
</ul>
<h2>Your rights</h2>
<p>You can request access, rectification, erasure, restriction or portability of your data, object to its processing and set post-mortem directives, by writing to ${mail}. We reply within one month. You may also lodge a complaint with the CNIL (<a href="https://www.cnil.fr" target="_blank" rel="noopener noreferrer">cnil.fr</a>) or your local data protection authority.</p>
<h2>Security</h2>
<p>Encrypted connection (HTTPS), protected passwords, restricted access. Payment is handled by Stripe: we do not store any card data.</p>
<h2>Minors</h2>
<p>The site is intended for adults; under-15s may not create an account without the consent of their legal guardian.</p>
<h2>Cookies</h2>
<p>See our <a href="/cookies">cookie policy</a>.</p>`;

    // ── Cookies ─────────────────────────────────────────────────────────────────
    const cookies = fr
      ? `${updated}
<p>Un cookie (ou un stockage local) est un petit fichier enregistré sur votre appareil. <strong>Ce site n’utilise ni cookie publicitaire, ni outil de suivi ou de mesure d’audience.</strong></p>
<h2>Ce que nous utilisons</h2>
<ul>
<li><strong>Connexion</strong> : un cookie sécurisé, inaccessible aux scripts, vous garde connecté(e) à votre compte.</li>
<li><strong>Panier</strong> : un identifiant mémorisé dans votre navigateur retrouve votre panier d’une visite à l’autre.</li>
<li><strong>Préférences</strong> : langue, thème clair ou sombre, rappel d’installation de l’application.</li>
<li><strong>Paiement</strong> : notre prestataire Stripe peut déposer des cookies de sécurité lors du paiement, pour prévenir la fraude.</li>
</ul>
<p>Ces éléments sont strictement nécessaires au fonctionnement du site ou à un service que vous demandez : ils ne requièrent pas votre consentement.</p>
<h2>Réseaux sociaux</h2>
<p>Les icônes de réseaux sociaux sont de simples liens : aucun cookie de ces services n’est déposé tant que vous ne cliquez pas dessus.</p>
<h2>Vos choix</h2>
<p>Vous pouvez supprimer ou bloquer les cookies depuis les réglages de votre navigateur ; certaines fonctions (connexion, panier) ne marcheront alors plus. Si nous ajoutons un jour un outil de mesure d’audience ou de publicité, nous vous demanderons votre accord avant tout dépôt.</p>
<p>Pour en savoir plus : <a href="/confidentialite">politique de confidentialité</a>.</p>`
      : `${updated}
<p>A cookie (or local storage) is a small file saved on your device. <strong>This site uses no advertising cookies and no tracking or analytics tools.</strong></p>
<h2>What we use</h2>
<ul>
<li><strong>Sign-in</strong>: a secure cookie, not readable by scripts, keeps you signed in to your account.</li>
<li><strong>Basket</strong>: an identifier stored in your browser finds your basket again from one visit to the next.</li>
<li><strong>Preferences</strong>: language, light or dark theme, app installation reminder.</li>
<li><strong>Payment</strong>: our provider Stripe may set security cookies during payment to prevent fraud.</li>
</ul>
<p>These items are strictly necessary for the site to work or for a service you request: they do not require your consent.</p>
<h2>Social networks</h2>
<p>Social network icons are plain links: no cookie from those services is set until you click them.</p>
<h2>Your choices</h2>
<p>You can delete or block cookies in your browser settings; some features (sign-in, basket) will then stop working. If we ever add an analytics or advertising tool, we will ask for your consent before anything is set.</p>
<p>Learn more: <a href="/confidentialite">privacy policy</a>.</p>`;

    // ── Livraisons et retours ───────────────────────────────────────────────────
    const zones = c.zones
      .map((z) => {
        const rates = z.rates
          .map((r) => {
            const free = r.freeAboveCents ? (fr ? `, offerte dès ${eur(r.freeAboveCents)}` : `, free from ${eur(r.freeAboveCents)}`) : '';
            const est = L(r.estimate) ? ` — ${L(r.estimate)}` : '';
            return `<li>${L(r.name)} : ${eur(r.priceCents)}${free}${est}</li>`;
          })
          .join('');
        return `<li><strong>${L(z.name)}</strong><ul>${rates}</ul></li>`;
      })
      .join('');
    const freeLine = c.freeShippingCents
      ? fr ? `<p>Livraison offerte dès <strong>${eur(c.freeShippingCents)}</strong> d’achat (selon le mode de livraison choisi).</p>` : `<p>Free delivery from <strong>${eur(c.freeShippingCents)}</strong> spent (depending on the delivery method chosen).</p>`
      : '';
    const shipping = fr
      ? `${updated}
<h2>Livraison</h2>
${zones ? `<ul>${zones}</ul>` : ''}${freeLine}
<p>Les tarifs et délais définitifs sont affichés avant le paiement. ${c.carriers.length ? `Nous expédions avec ${c.carriers.map(esc).join(', ')}. ` : ''}Dès l’expédition, vous recevez un e-mail avec votre <strong>numéro de suivi</strong>.</p>
<p><strong>Colis abîmé ou incomplet ?</strong> Émettez des réserves auprès du transporteur à la réception et prévenez-nous sous 48 h avec une photo. <strong>Colis perdu ?</strong> Nous ouvrons une enquête et vous renvoyons votre commande ou vous remboursons. Une adresse erronée peut entraîner des frais de réexpédition.</p>
<h2>Rétractation et retours</h2>
<p>Vous pouvez vous rétracter, sans motif, dans un délai de <strong>${days} jours</strong> à compter de la réception de votre commande.</p>
<ol>
<li>Écrivez-nous à ${mail} avec votre numéro de commande (vous pouvez utiliser le modèle ci-dessous).</li>
<li>Nous vous indiquons l’adresse de retour. Renvoyez le colis sous ${days} jours après votre demande, dans son emballage d’origine.</li>
<li>Les frais de retour sont à votre charge, sauf produit erroné ou défectueux.</li>
</ol>
<p><strong>Produits non retournables :</strong> pour des raisons d’hygiène et de protection de la santé, les produits dont le scellé a été retiré après la livraison ne peuvent être ni repris ni remboursés (article L.221-28 5° du Code de la consommation). Les produits scellés, intacts, peuvent être retournés.</p>
<h2>Remboursement</h2>
<p>Nous vous remboursons au plus tard <strong>14 jours</strong> après avoir été informés de votre rétractation, par le moyen de paiement utilisé, y compris les frais de livraison standard. Nous pouvons attendre la réception des produits (ou la preuve de leur expédition). Les délais bancaires peuvent ajouter quelques jours.</p>
<h2>Produit défectueux ou erroné</h2>
<p>Contactez-nous avec une photo : nous vous échangeons le produit ou vous remboursons, frais de retour à notre charge. En cas de réaction cutanée, cessez l’utilisation et consultez un professionnel de santé.</p>
<h2>Prestations (rendez-vous)</h2>
<p>Annulation et remboursement de l’acompte : voir les <a href="/conditions-rendez-vous">conditions de rendez-vous</a>.</p>
<h2>Modèle de demande de rétractation</h2>
<blockquote>À l’attention de ${legalName} — ${mail}<br/>Je vous notifie ma rétractation du contrat portant sur la commande n° … passée le … et reçue le … .<br/>Nom : … — Adresse : … — Date : … — Signature (si papier).</blockquote>`
      : `${updated}
<h2>Delivery</h2>
${zones ? `<ul>${zones}</ul>` : ''}${freeLine}
<p>Final prices and lead times are shown before payment. ${c.carriers.length ? `We ship with ${c.carriers.map(esc).join(', ')}. ` : ''}As soon as your order ships, you receive an email with your <strong>tracking number</strong>.</p>
<p><strong>Damaged or incomplete parcel?</strong> Note your reservations with the carrier on receipt and tell us within 48 hours with a photo. <strong>Lost parcel?</strong> We open an investigation and resend your order or refund you. A wrong address may result in re-delivery fees.</p>
<h2>Withdrawal and returns</h2>
<p>You may withdraw, without giving a reason, within <strong>${days} days</strong> of receiving your order.</p>
<ol>
<li>Write to us at ${mail} with your order number (you may use the template below).</li>
<li>We give you the return address. Send the parcel back within ${days} days of your request, in its original packaging.</li>
<li>Return costs are at your expense, unless the product is wrong or faulty.</li>
</ol>
<p><strong>Non-returnable products:</strong> for hygiene and health protection reasons, products whose seal has been removed after delivery cannot be taken back or refunded (article L.221-28 5° of the French Consumer Code). Sealed, intact products can be returned.</p>
<h2>Refunds</h2>
<p>We refund you no later than <strong>14 days</strong> after being informed of your withdrawal, using the payment method you used, including standard delivery costs. We may wait until we receive the products (or proof of shipment). Bank processing may add a few days.</p>
<h2>Faulty or wrong product</h2>
<p>Contact us with a photo: we will exchange the product or refund you, return costs at our expense. If you have a skin reaction, stop using the product and consult a health professional.</p>
<h2>Services (appointments)</h2>
<p>Cancellation and deposit refunds: see the <a href="/conditions-rendez-vous">appointment terms</a>.</p>
<h2>Withdrawal request template</h2>
<blockquote>To ${legalName} — ${mail}<br/>I hereby notify you of my withdrawal from the contract for order no. … placed on … and received on … .<br/>Name: … — Address: … — Date: … — Signature (if on paper).</blockquote>`;

    return {
      'mentions-legales': legal,
      cgv,
      'conditions-rendez-vous': appt,
      confidentialite: privacy,
      cookies,
      'livraison-retours': shipping,
    } as Record<string, string>;
  };

  const frPages = make('fr');
  const enPages = make('en');
  const pages: Record<string, { fr: string; en: string }> = {};
  for (const slug of Object.keys(frPages)) pages[slug] = { fr: frPages[slug], en: enPages[slug] };
  return { pages, missing: [...missing] };
}
