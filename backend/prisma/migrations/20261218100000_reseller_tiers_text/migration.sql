-- Paliers de remise selon la quantité : réglés par l'administratrice (Admin → Revendeurs → Règles), aucun n'est créé ici.
-- On met seulement à jour les textes d'origine qui affirmaient que le prix ne dépend jamais de la quantité.

-- Conditions de vente revendeurs
UPDATE "Page"
SET blocks = replace(replace(blocks::text,
      'il ne dépend pas de la quantité commandée.',
      'des paliers de remise supplémentaire, selon la quantité commandée, peuvent s’y ajouter : ils sont ceux affichés sur la page « Devenir revendeur » et dans l’espace revendeur au jour de la commande.'),
      'it does not depend on the quantity ordered.',
      'extra discount tiers based on the quantity ordered may apply on top: they are those shown on the “Become a reseller” page and in the reseller area on the day of the order.')::jsonb
WHERE slug = 'conditions-revendeur' AND blocks::text LIKE '%il ne dépend pas de la quantité commandée%';

-- Avantage affiché sur la page « Devenir revendeur » (uniquement s'il porte encore le texte d'origine)
UPDATE "TenantSettings"
SET "reseller" = replace(replace("reseller"::text,
      'Un prix vendeur fixe sur chaque produit, quelle que soit la quantité. Factures professionnelles.',
      'Un prix vendeur sur chaque produit, et des remises supplémentaires quand vous commandez plus. Factures professionnelles.'),
      'A fixed trade price on every product, whatever the quantity. Business invoices.',
      'A trade price on every product, plus extra discounts when you order more. Business invoices.')::jsonb
WHERE "reseller"::text LIKE '%quelle que soit la quantité%';
