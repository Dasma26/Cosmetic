/**
 * Conditions de vente revendeurs : texte de départ, ensuite modifiable dans Admin → Contenu → Pages.
 * Les quantités et remises ne sont volontairement pas écrites ici : elles sont réglables dans l'admin
 * et affichées sur la page « Devenir revendeur » et dans l'espace revendeur.
 */
export const RESELLER_TERMS_SLUG = 'conditions-revendeur';
export const RESELLER_TERMS_TITLE = { fr: 'Conditions de vente revendeurs', en: 'Reseller terms of sale' };

export function resellerTermsHtml(seller = 'Les Soins Dasma'): { fr: string; en: string } {
  return {
    fr: [
      `<p>Les présentes conditions encadrent les ventes de ${seller} à des professionnels qui revendent ses produits. Elles complètent les conditions générales de vente.</p>`,
      '<h2>1. Accès au programme</h2><p>Le programme est réservé aux professionnels disposant d’une immatriculation (SIRET ou équivalent). L’accès est accordé après étude de la demande. La boutique peut refuser ou suspendre un accès, notamment en cas d’impayé, d’informations inexactes ou de manquement aux présentes conditions.</p>',
      '<h2>2. Quantités minimales et prix revendeur</h2><p>La première commande et les suivantes doivent atteindre les quantités minimales en vigueur pour bénéficier du tarif revendeur. Le prix revendeur est celui affiché sur chaque fiche produit dans l’espace revendeur au jour de la commande ; des paliers de remise supplémentaire, selon la quantité commandée, peuvent s’y ajouter : ils sont ceux affichés sur la page « Devenir revendeur » et dans l’espace revendeur au jour de la commande. Sauf indication contraire, la remise ne se cumule pas avec un code promotionnel.</p>',
      '<h2>3. Prix de revente</h2><p>Le revendeur fixe librement ses prix de revente. Les prix publics communiqués par la boutique sont de simples prix conseillés.</p>',
      '<h2>4. Paiement, livraison et réception</h2><p>La commande est payée en ligne avant expédition. Le revendeur vérifie les colis à la réception et signale toute avarie ou erreur sans délai, photos à l’appui.</p>',
      '<h2>5. Conservation et traçabilité</h2><p>Les produits cosmétiques sont conservés dans leur emballage d’origine, à l’abri de la chaleur et de la lumière. Le revendeur ne modifie ni le contenu, ni l’étiquetage, ni le numéro de lot, et coopère à tout retrait ou rappel. Il transmet sans délai à la boutique tout effet indésirable signalé par ses clients.</p>',
      '<h2>6. Marque et visuels</h2><p>Les photos et fiches fournies servent uniquement à la promotion des produits de la marque. Elles ne doivent pas être détournées.</p>',
      '<h2>7. Retours</h2><p>Le droit de rétractation des consommateurs ne s’applique pas aux achats professionnels. Seuls les produits non conformes ou endommagés à la livraison sont repris, après accord de la boutique.</p>',
      '<h2>8. Fin de la relation</h2><p>Chaque partie peut mettre fin au programme par écrit, avec un préavis raisonnable. Les commandes déjà payées sont honorées.</p>',
    ].join(''),
    en: [
      `<p>These terms govern sales by ${seller} to businesses that resell its products. They supplement the general terms of sale.</p>`,
      '<h2>1. Access</h2><p>The programme is reserved for registered businesses. Access is granted after review and may be refused or suspended, in particular for non-payment, inaccurate information or a breach of these terms.</p>',
      '<h2>2. Minimum quantities and trade prices</h2><p>Orders must reach the minimum quantities in force to receive trade pricing. The trade price is the one shown on each product page in the reseller area on the day of the order; extra discount tiers based on the quantity ordered may apply on top: they are those shown on the “Become a reseller” page and in the reseller area on the day of the order. Unless stated otherwise, the discount cannot be combined with promo codes.</p>',
      '<h2>3. Resale prices</h2><p>Resellers set their own resale prices. Public prices provided by the shop are recommendations only.</p>',
      '<h2>4. Payment and delivery</h2><p>Orders are paid online before shipping. Parcels must be checked on receipt and any damage or error reported without delay, with photos.</p>',
      '<h2>5. Storage and traceability</h2><p>Products are kept in their original packaging, away from heat and light. Content, labels and batch numbers must not be altered. Resellers cooperate with any withdrawal or recall and report adverse effects without delay.</p>',
      '<h2>6. Brand and visuals</h2><p>Photos and product sheets may only be used to promote the brand’s products.</p>',
      '<h2>7. Returns</h2><p>Consumer withdrawal rights do not apply to business purchases. Only non-conforming or damaged goods are taken back, with the shop’s agreement.</p>',
      '<h2>8. Termination</h2><p>Either party may end the programme in writing with reasonable notice. Paid orders are honoured.</p>',
    ].join(''),
  };
}
