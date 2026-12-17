-- Prix vendeur unique par déclinaison (remplace les paliers de remise selon la quantité)
ALTER TABLE "ProductVariant" ADD COLUMN "resellerPriceCents" INTEGER;

-- Conditions de vente revendeurs : le texte ne parle plus de paliers de remise
UPDATE "Page"
SET blocks = replace(replace(replace(replace(blocks::text,
      'Quantités minimales et remises', 'Quantités minimales et prix revendeur'),
      'Les paliers de remise sont ceux affichés sur la page « Devenir revendeur » et dans l’espace revendeur au jour de la commande.', 'Le prix revendeur est celui affiché sur chaque fiche produit dans l’espace revendeur au jour de la commande ; il ne dépend pas de la quantité commandée.'),
      'Minimum quantities and discounts', 'Minimum quantities and trade prices'),
      'Discount tiers are those shown on the “Become a reseller” page and in the reseller area on the day of the order.', 'The trade price is the one shown on each product page in the reseller area on the day of the order; it does not depend on the quantity ordered.')::jsonb
WHERE slug = 'conditions-revendeur' AND blocks::text LIKE '%Les paliers de remise%';

-- Règles revendeurs déjà enregistrées : on retire les paliers et on met à jour le texte de l'avantage « tarifs dégressifs »
UPDATE "TenantSettings"
SET "reseller" = replace(
      replace(
        replace(
          replace(("reseller" - 'tiers')::text,
            'Tarifs dégressifs', 'Prix vendeur'),
          'Volume pricing', 'Trade prices'),
        'Plus vous commandez, plus la remise est forte. Factures professionnelles.', 'Un prix vendeur fixe sur chaque produit, quelle que soit la quantité. Factures professionnelles.'),
      'The more you order, the bigger the discount. Business invoices.', 'A fixed trade price on every product, whatever the quantity. Business invoices.')::jsonb
WHERE "reseller" ? 'tiers' OR "reseller"::text LIKE '%Tarifs dégressifs%';
