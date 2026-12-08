-- Les Soins Dasma : coordonnées de la boutique (page Contact, pied de page, e-mails) et menu sans « Galerie »

-- Coordonnées professionnelles
UPDATE "TenantSettings" AS ts
SET "shop" = ts."shop"
  || jsonb_build_object('email', 'contact@lessoinsdasma.fr', 'phone', '+33 6 46 31 18 42')
  || jsonb_build_object(
       'address',
       COALESCE(ts."shop"->'address', '{}'::jsonb)
         || jsonb_build_object('line1', '4 Rue de la Verger', 'postalCode', '78440', 'city', 'Jambville', 'country', 'FR')
     )
FROM "Tenant" AS t
WHERE t."id" = ts."tenantId" AND t."slug" = 'dasma';

-- Menu principal : retrait de l'onglet « Galerie » (la page reste accessible depuis l'accueil)
UPDATE "Menu" AS m
SET "items" = (
  SELECT COALESCE(jsonb_agg(x.e ORDER BY x.i), '[]'::jsonb)
  FROM jsonb_array_elements(m."items") WITH ORDINALITY AS x(e, i)
  WHERE x.e->>'href' IS DISTINCT FROM '/galerie'
)
FROM "Tenant" AS t
WHERE t."id" = m."tenantId" AND t."slug" = 'dasma' AND m."key" = 'header' AND jsonb_typeof(m."items") = 'array';
