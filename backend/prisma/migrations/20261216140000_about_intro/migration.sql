-- Page « À propos » : nouveau texte d'introduction (suggestion de la cliente), seulement si l'ancien texte n'a pas été modifié
UPDATE "Page"
SET blocks = jsonb_set(
      jsonb_set(blocks, '{0,data,intro,fr}', to_jsonb($fr$Derrière Dasma se cache une histoire de passion, de rencontres et de détermination. Née d’un déclic pendant le confinement, cette aventure a commencé par la découverte de mes cheveux naturels, puis s’est transformée en un véritable projet : créer des soins capillaires, ouvrir mon salon et apprendre à formuler mes propres produits. Des premiers soins fabriqués en laboratoire à mon petit laboratoire personnel, chaque étape a contribué à construire Dasma, une marque qui porte aujourd’hui une partie de mon histoire.$fr$::text)),
      '{0,data,intro,en}', to_jsonb($en$Behind Dasma lies a story of passion, encounters and determination. Born from a spark during lockdown, this adventure began with the discovery of my natural hair, then grew into a real project: creating hair care, opening my salon and learning to formulate my own products. From the first care products made in a laboratory to my own little laboratory, every step helped build Dasma, a brand that today carries a part of my story.$en$::text)),
    "updatedAt" = now()
WHERE slug = 'a-propos'
  AND blocks->0->>'id' = 'story'
  AND blocks->0->'data'->'intro'->>'fr' LIKE 'Tout a commencé par une rencontre dans un train%';
