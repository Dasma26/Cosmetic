/**
 * Catalogue réel « Les Soins Dasma » : textes FR / EN, prix, photos.
 * Importé par prisma/seed-catalogue.ts  (npm run db:catalogue).
 *
 * ⚠ Prix, stocks et durée de la prestation : valeurs PROVISOIRES à ajuster dans Admin → Produits / Prestations.
 *    Composition (INCI) et durée de conservation après ouverture : à renseigner depuis les emballages.
 */

type L = { fr: string; en: string };

export interface CatalogueProduct {
  slug: string;
  image: string;
  category: 'lavage' | 'baumes-masques' | 'coiffage-pousse';
  name: L;
  subtitle: L;
  shortDescription: L;
  description: L;
  benefits: L;
  usage: L;
  alt: L;
  seo: { title: L; description: L };
  hairTypes: string[];
  benefitTags: string[];
  volume: string;
  sku: string;
  priceCents: number;
  weightGrams: number;
  featured: boolean;
  /** slugs des produits complémentaires (« Complétez votre routine ») */
  complements: string[];
}

export const CATEGORIES: { slug: string; name: L; description: L; coverProduct: string }[] = [
  {
    slug: 'lavage',
    name: { fr: 'Lavage', en: 'Cleansing' },
    description: { fr: 'Des shampooings doux qui nettoient sans dessécher, pour partir sur de bonnes bases.', en: 'Gentle shampoos that cleanse without drying out, for a healthy start.' },
    coverProduct: 'shampooing-doux-hydratant',
  },
  {
    slug: 'baumes-masques',
    name: { fr: 'Baumes & masques', en: 'Balms & masks' },
    description: { fr: 'Hydratation, nutrition, réparation : les soins riches qui font la différence.', en: 'Hydration, nutrition, repair: the rich treatments that make the difference.' },
    coverProduct: 'baume-reparateur',
  },
  {
    slug: 'coiffage-pousse',
    name: { fr: 'Leave-in, sprays & sérums', en: 'Leave-ins, sprays & serums' },
    description: { fr: 'Démêler, hydrater au quotidien, accompagner la pousse : les gestes qui facilitent le coiffage.', en: 'Detangle, hydrate daily and support growth: the steps that make styling easier.' },
    coverProduct: 'spray-hydratant-demelant',
  },
];

export const PRECAUTIONS: L = {
  fr: '<p>Usage externe uniquement. Évitez le contact avec les yeux ; en cas de contact, rincez abondamment à l’eau claire. En cas d’irritation, interrompez l’utilisation.</p><p>Si vous avez la peau sensible ou sujette aux allergies, faites un essai sur une petite zone avant la première utilisation. Tenir hors de portée des enfants. Conserver à l’abri de la chaleur et de la lumière directe.</p>',
  en: '<p>For external use only. Avoid contact with eyes; if contact occurs, rinse thoroughly with clean water. Stop use if irritation occurs.</p><p>If you have sensitive or allergy-prone skin, test on a small area before first use. Keep out of reach of children. Store away from heat and direct sunlight.</p>',
};

export const PRODUCTS: CatalogueProduct[] = [
  // ───────────────────────────── LAVAGE ─────────────────────────────
  {
    slug: 'shampooing-doux-hydratant',
    image: 'shampooing-doux-hydratant.jpg',
    category: 'lavage',
    name: { fr: 'Shampooing doux & hydratant', en: 'Gentle & moisturizing shampoo' },
    subtitle: { fr: 'À l’aloe vera et aux huiles naturelles', en: 'With aloe vera and natural oils' },
    shortDescription: {
      fr: 'Un shampooing tout en douceur qui nettoie vos cheveux, les hydrate intensément et les laisse souples, nourris et protégés dès le premier lavage.',
      en: 'A shampoo that is all softness: it cleanses your hair, hydrates it deeply and leaves it supple, nourished and protected from the very first wash.',
    },
    description: {
      fr: '<p><strong>Un lavage qui respecte vos cheveux.</strong> Le Shampooing doux &amp; hydratant Les Soins Dasma nettoie sans agresser et prépare la fibre à recevoir tous les soins qui suivent.</p><p>Enrichi à l’<strong>aloe vera</strong> et aux <strong>huiles naturelles</strong>, il laisse une sensation de fraîcheur et de confort au toucher : les cheveux sont plus souples, plus faciles à démêler et visiblement plus brillants.</p><p>Sa formule douce s’adapte aux routines régulières, y compris avant et après une coiffure protectrice : un point de départ idéal pour des cheveux crépus, bouclés ou frisés qui ont soif d’hydratation.</p>',
      en: '<p><strong>A wash that respects your hair.</strong> Les Soins Dasma Gentle &amp; Moisturizing Shampoo cleanses without being harsh and prepares the hair for every treatment that follows.</p><p>Enriched with <strong>aloe vera</strong> and <strong>natural oils</strong>, it leaves a fresh, comfortable feel: hair is softer, easier to detangle and visibly shinier.</p><p>Its gentle formula suits regular routines, including before and after a protective style: the ideal starting point for coily, curly or kinky hair that craves moisture.</p>',
    },
    benefits: {
      fr: '<ul><li>Nettoie en douceur, sans dessécher</li><li>Hydrate intensément</li><li>Nourrit et protège la fibre</li><li>Facilite le démêlage et laisse les cheveux brillants</li><li>Format pratique de 250 ml</li></ul>',
      en: '<ul><li>Cleanses gently without drying</li><li>Deeply hydrates</li><li>Nourishes and protects the hair fibre</li><li>Makes detangling easier and leaves hair shiny</li><li>Handy 250 ml bottle</li></ul>',
    },
    usage: {
      fr: '<ol><li>Mouillez abondamment les cheveux et le cuir chevelu.</li><li>Versez une petite quantité de shampooing dans la paume, émulsionnez avec un peu d’eau.</li><li>Massez le cuir chevelu du bout des doigts, sans frotter les longueurs ; laissez la mousse descendre le long des mèches.</li><li>Rincez longuement à l’eau tiède, puis enchaînez avec votre soin (baume, masque ou leave-in).</li></ol>',
      en: '<ol><li>Thoroughly wet your hair and scalp.</li><li>Pour a small amount of shampoo into your palm and emulsify with a little water.</li><li>Massage the scalp with your fingertips without rubbing the lengths; let the lather run down the strands.</li><li>Rinse well with lukewarm water, then follow with your treatment (balm, mask or leave-in).</li></ol>',
    },
    alt: { fr: 'Flacon de shampooing doux et hydratant Les Soins Dasma, 250 ml, à l’aloe vera et aux huiles naturelles', en: 'Les Soins Dasma gentle and moisturizing shampoo, 250 ml bottle, with aloe vera and natural oils' },
    seo: {
      title: { fr: 'Shampooing doux & hydratant à l’aloe vera — Les Soins Dasma', en: 'Gentle & moisturizing aloe vera shampoo — Les Soins Dasma' },
      description: { fr: 'Shampooing doux à l’aloe vera et aux huiles naturelles : nettoie, hydrate et nourrit vos cheveux. Flacon 250 ml.', en: 'Gentle shampoo with aloe vera and natural oils: cleanses, hydrates and nourishes your hair. 250 ml bottle.' },
    },
    hairTypes: ['crépus', 'bouclés', 'frisés', 'secs'],
    benefitTags: ['nettoyer', 'hydrater', 'nourrir'],
    volume: '250 ml',
    sku: 'SHA-DH-250',
    priceCents: 1490,
    weightGrams: 330,
    featured: true,
    complements: ['masque-nourrissant-reparateur', 'leave-in-demelant-douceurs'],
  },
  {
    slug: 'shampooing-boucles-proteine-de-mais',
    image: 'shampooing-boucles-mais.jpg',
    category: 'lavage',
    name: { fr: 'Shampooing boucles', en: 'Curl shampoo' },
    subtitle: { fr: 'À la protéine de maïs', en: 'With corn protein' },
    shortDescription: {
      fr: 'Le shampooing pensé pour les boucles : il nettoie en respectant la fibre et s’appuie sur la protéine de maïs pour des boucles plus fortes, plus souples et mieux dessinées.',
      en: 'The shampoo designed for curls: it cleanses while respecting the hair fibre and relies on corn protein for stronger, softer, better-defined curls.',
    },
    description: {
      fr: '<p><strong>Des boucles qui se tiennent, un lavage qui les respecte.</strong> Ce shampooing a été formulé pour les cheveux bouclés et frisés, plus fragiles aux frottements et au dessèchement.</p><p>À la <strong>protéine de maïs</strong>, il aide à fortifier la fibre capillaire tout en nettoyant en douceur le cuir chevelu et les longueurs. Résultat : des boucles plus régulières, moins sujettes aux frisottis et prêtes à recevoir vos soins hydratants.</p><p>Associez-le à un baume ou à un leave-in Dasma pour une routine boucles complète, du lavage à la finition.</p>',
      en: '<p><strong>Curls that hold, a wash that respects them.</strong> This shampoo was formulated for curly and kinky hair, which is more fragile when it comes to friction and dryness.</p><p>With <strong>corn protein</strong>, it helps strengthen the hair fibre while gently cleansing scalp and lengths. The result: more even curls, less frizz, ready to receive your moisturizing treatments.</p><p>Pair it with a Dasma balm or leave-in for a complete curl routine, from wash day to finish.</p>',
    },
    benefits: {
      fr: '<ul><li>Spécialement pensé pour les boucles</li><li>Protéine de maïs pour fortifier la fibre</li><li>Nettoie en douceur, sans alourdir</li><li>Aide à limiter les frisottis et à définir les boucles</li><li>Format pratique de 250 ml</li></ul>',
      en: '<ul><li>Specially designed for curls</li><li>Corn protein to strengthen the fibre</li><li>Cleanses gently without weighing hair down</li><li>Helps tame frizz and define curls</li><li>Handy 250 ml bottle</li></ul>',
    },
    usage: {
      fr: '<ol><li>Mouillez abondamment cheveux et cuir chevelu.</li><li>Faites mousser une noix de shampooing entre les mains avec un peu d’eau.</li><li>Massez le cuir chevelu du bout des doigts ; laissez la mousse nettoyer les longueurs sans les frotter.</li><li>Rincez abondamment à l’eau tiède. Poursuivez avec un baume ou un masque, puis un leave-in.</li></ol>',
      en: '<ol><li>Thoroughly wet hair and scalp.</li><li>Lather a small amount of shampoo in your hands with a little water.</li><li>Massage the scalp with your fingertips; let the lather cleanse the lengths without rubbing them.</li><li>Rinse thoroughly with lukewarm water. Follow with a balm or mask, then a leave-in.</li></ol>',
    },
    alt: { fr: 'Flacon de shampooing boucles à la protéine de maïs, 250 ml, étiquette rose Dasma', en: 'Curl shampoo with corn protein, 250 ml bottle with pink Dasma label' },
    seo: {
      title: { fr: 'Shampooing boucles à la protéine de maïs — Les Soins Dasma', en: 'Curl shampoo with corn protein — Les Soins Dasma' },
      description: { fr: 'Shampooing pour cheveux bouclés à la protéine de maïs : nettoie en douceur et fortifie la fibre. Flacon 250 ml.', en: 'Shampoo for curly hair with corn protein: gently cleanses and strengthens the fibre. 250 ml bottle.' },
    },
    hairTypes: ['bouclés', 'frisés', 'crépus'],
    benefitTags: ['nettoyer', 'fortifier', 'définir'],
    volume: '250 ml',
    sku: 'SHA-BM-250',
    priceCents: 1590,
    weightGrams: 330,
    featured: false,
    complements: ['baume-hydratant', 'leave-in-demelant-douceurs'],
  },

  // ───────────────────────────── BAUMES & MASQUES ─────────────────────────────
  {
    slug: 'masque-nourrissant-reparateur',
    image: 'masque-nourrissant-reparateur.jpg',
    category: 'baumes-masques',
    name: { fr: 'Masque nourrissant & réparateur', en: 'Nourishing & repairing mask' },
    subtitle: { fr: 'Nourrit, répare et fortifie', en: 'Nourishes, repairs and strengthens' },
    shortDescription: {
      fr: 'Le soin intensif de votre routine : un masque riche qui nourrit en profondeur, répare les longueurs fatiguées et redonne force et souplesse à la fibre.',
      en: 'The intensive step of your routine: a rich mask that nourishes deeply, repairs tired lengths and restores strength and softness to the fibre.',
    },
    description: {
      fr: '<p><strong>Le rendez-vous bien-être de vos cheveux.</strong> Chaleur des outils, colorations, coiffures protectrices, météo : vos cheveux encaissent beaucoup. Le Masque nourrissant &amp; réparateur Les Soins Dasma leur offre la pause dont ils ont besoin.</p><p>Sa texture riche s’applique facilement et enveloppe la fibre pour <strong>nourrir, réparer et fortifier</strong>. Dès les premières utilisations, les cheveux retrouvent de la souplesse, de la douceur et un éclat plus profond.</p><p>À utiliser en cure chaque semaine ou avant une coiffure protectrice, pour partir avec des cheveux préparés et protégés. Le grand pot de 250 ml accompagne plusieurs semaines de routine.</p>',
      en: '<p><strong>Your hair’s wellness appointment.</strong> Heat tools, colouring, protective styles, weather: your hair takes a lot. Les Soins Dasma Nourishing &amp; Repairing Mask gives it the break it needs.</p><p>Its rich texture is easy to apply and wraps the fibre to <strong>nourish, repair and strengthen</strong>. From the first uses, hair regains softness, smoothness and a deeper shine.</p><p>Use it as a weekly treatment or before a protective style to start with prepared, protected hair. The generous 250 ml jar lasts several weeks of routine.</p>',
    },
    benefits: {
      fr: '<ul><li>Nourrit en profondeur</li><li>Répare les longueurs abîmées</li><li>Fortifie la fibre capillaire</li><li>Redonne souplesse, douceur et brillance</li><li>Grand pot de 250 ml, parfait en cure hebdomadaire</li></ul>',
      en: '<ul><li>Deeply nourishes</li><li>Repairs damaged lengths</li><li>Strengthens the hair fibre</li><li>Restores softness, smoothness and shine</li><li>Generous 250 ml jar, ideal for a weekly treatment</li></ul>',
    },
    usage: {
      fr: '<ol><li>Après le shampooing, essorez doucement les cheveux avec une serviette.</li><li>Appliquez le masque mèche par mèche, des longueurs aux pointes, en vous aidant d’un peigne à dents larges.</li><li>Coiffez les cheveux en gros chignon ou couvrez-les d’un bonnet, et laissez poser 10 à 20 minutes.</li><li>Rincez abondamment à l’eau tiède, puis terminez par un leave-in.</li></ol><p><em>Astuce : sur cheveux très secs, laissez poser plus longtemps avec une source de chaleur douce (bonnet chauffant ou serviette chaude).</em></p>',
      en: '<ol><li>After shampooing, gently squeeze the water out with a towel.</li><li>Apply the mask strand by strand, from lengths to ends, using a wide-tooth comb.</li><li>Pile hair into a loose bun or cover with a cap and leave on for 10 to 20 minutes.</li><li>Rinse thoroughly with lukewarm water, then finish with a leave-in.</li></ol><p><em>Tip: for very dry hair, leave on longer with gentle warmth (heating cap or warm towel).</em></p>',
    },
    alt: { fr: 'Pot de masque nourrissant et réparateur Les Soins Dasma, 250 ml, entouré d’aloe vera', en: 'Les Soins Dasma nourishing and repairing hair mask jar, 250 ml, surrounded by aloe vera' },
    seo: {
      title: { fr: 'Masque nourrissant & réparateur cheveux — Les Soins Dasma', en: 'Nourishing & repairing hair mask — Les Soins Dasma' },
      description: { fr: 'Masque capillaire qui nourrit, répare et fortifie les cheveux secs et abîmés. Pot de 250 ml.', en: 'Hair mask that nourishes, repairs and strengthens dry, damaged hair. 250 ml jar.' },
    },
    hairTypes: ['secs', 'abîmés', 'crépus', 'bouclés', 'frisés'],
    benefitTags: ['nourrir', 'réparer', 'fortifier'],
    volume: '250 ml',
    sku: 'MAS-NR-250',
    priceCents: 2290,
    weightGrams: 420,
    featured: true,
    complements: ['shampooing-doux-hydratant', 'leave-in-demelant-douceurs'],
  },
  {
    slug: 'baume-reparateur',
    image: 'baume-reparateur.jpg',
    category: 'baumes-masques',
    name: { fr: 'Baume réparateur', en: 'Repairing balm' },
    subtitle: { fr: 'Répare • Fortifie • Sublime', en: 'Repairs • Strengthens • Enhances' },
    shortDescription: {
      fr: 'Un baume crémeux à la texture fondante qui aide à réparer les fibres fragilisées, fortifie les cheveux et les enveloppe d’une brillance toute en douceur.',
      en: 'A creamy balm with a melting texture that helps repair weakened fibres, strengthens hair and wraps it in a soft, silky shine.',
    },
    description: {
      fr: '<p><strong>Quand vos cheveux ont besoin d’être remis en force.</strong> Le Baume réparateur Les Soins Dasma a été imaginé pour les longueurs fatiguées par les coiffages, la chaleur et le quotidien.</p><p>Sa texture crémeuse et fondante, aux accents d’<strong>hibiscus</strong> et de <strong>karité</strong>, se travaille facilement et enrobe chaque mèche. La fibre est <strong>protégée et renforcée</strong>, les pointes paraissent plus lisses et les cheveux gagnent en brillance et en douceur.</p><p>Un allié idéal pour les cheveux crépus, bouclés et frisés qui ont besoin de solidité, en routine hebdomadaire comme en rattrapage express.</p>',
      en: '<p><strong>When your hair needs its strength back.</strong> Les Soins Dasma Repairing Balm was designed for lengths tired by styling, heat and everyday life.</p><p>Its creamy, melting texture with notes of <strong>hibiscus</strong> and <strong>shea</strong> is easy to work through and coats every strand. The fibre is <strong>protected and reinforced</strong>, ends look smoother and hair gains shine and softness.</p><p>An ideal ally for coily, curly and kinky hair that needs resilience, in a weekly routine or as an express rescue.</p>',
    },
    benefits: {
      fr: '<ul><li>Protège les cheveux au quotidien</li><li>Renforce la fibre capillaire</li><li>Apporte brillance et douceur</li><li>Texture crémeuse, facile à répartir</li><li>Pot de 150 ml</li></ul>',
      en: '<ul><li>Protects hair day to day</li><li>Reinforces the hair fibre</li><li>Brings shine and softness</li><li>Creamy texture, easy to spread</li><li>150 ml jar</li></ul>',
    },
    usage: {
      fr: '<ol><li>Sur cheveux propres et humides, prélevez une noix de baume.</li><li>Réchauffez-la entre les paumes, puis appliquez-la mèche par mèche, des longueurs aux pointes.</li><li>Massez délicatement pour bien répartir, puis coiffez comme d’habitude.</li></ol><p><em>Astuce : pour un soin plus intense, appliquez généreusement, couvrez d’un bonnet 20 minutes puis rincez.</em></p>',
      en: '<ol><li>On clean, damp hair, take a small scoop of balm.</li><li>Warm it between your palms, then apply strand by strand, from lengths to ends.</li><li>Massage gently to distribute, then style as usual.</li></ol><p><em>Tip: for a more intense treatment, apply generously, cover with a cap for 20 minutes, then rinse.</em></p>',
    },
    alt: { fr: 'Pot de baume réparateur Les Soins Dasma, 150 ml, texture crémeuse violette et fleur d’hibiscus', en: 'Les Soins Dasma repairing balm jar, 150 ml, creamy purple texture and hibiscus flower' },
    seo: {
      title: { fr: 'Baume réparateur cheveux — Les Soins Dasma', en: 'Repairing hair balm — Les Soins Dasma' },
      description: { fr: 'Baume crémeux qui répare, fortifie et sublime les cheveux. Protège la fibre, apporte brillance et douceur. Pot de 150 ml.', en: 'Creamy balm that repairs, strengthens and enhances hair. Protects the fibre, adds shine and softness. 150 ml jar.' },
    },
    hairTypes: ['crépus', 'bouclés', 'frisés', 'abîmés'],
    benefitTags: ['réparer', 'fortifier', 'sublimer'],
    volume: '150 ml',
    sku: 'BAU-REP-150',
    priceCents: 1990,
    weightGrams: 260,
    featured: true,
    complements: ['shampooing-doux-hydratant', 'serum-croissance'],
  },
  {
    slug: 'baume-hydratant',
    image: 'baume-hydratant.jpg',
    category: 'baumes-masques',
    name: { fr: 'Baume hydratant', en: 'Moisturizing balm' },
    subtitle: { fr: 'Hydrate • Assouplit • Sublime', en: 'Hydrates • Softens • Enhances' },
    shortDescription: {
      fr: 'Une bulle de fraîcheur pour vos cheveux : ce baume léger et rafraîchissant hydrate, assouplit et laisse des cheveux souples et brillants.',
      en: 'A burst of freshness for your hair: this light, refreshing balm hydrates, softens and leaves hair supple and shiny.',
    },
    description: {
      fr: '<p><strong>La soif de vos cheveux, enfin étanchée.</strong> Le Baume hydratant Les Soins Dasma apporte l’eau et le confort qui manquent aux cheveux secs, pour une souplesse qui dure.</p><p>Sa texture légère et rafraîchissante, d’un joli bleu aquatique, se fond dans les cheveux sans les alourdir. Les mèches sont <strong>assouplies</strong>, plus faciles à coiffer et reprennent un éclat naturel.</p><p>À glisser dans votre routine après chaque lavage, ou à appliquer en cours de semaine pour raviver l’hydratation de vos boucles.</p>',
      en: '<p><strong>Your hair’s thirst, finally quenched.</strong> Les Soins Dasma Moisturizing Balm brings the water and comfort that dry hair is missing, for lasting suppleness.</p><p>Its light, refreshing texture in a pretty aquatic blue melts into hair without weighing it down. Strands are <strong>softened</strong>, easier to style and regain a natural glow.</p><p>Slip it into your routine after every wash, or apply mid-week to revive the hydration of your curls.</p>',
    },
    benefits: {
      fr: '<ul><li>Hydrate et assouplit la fibre</li><li>Texture légère qui n’alourdit pas</li><li>Cheveux souples, faciles à coiffer et brillants</li><li>Idéal pour raviver les boucles</li><li>Pot de 150 ml</li></ul>',
      en: '<ul><li>Hydrates and softens the fibre</li><li>Light texture that doesn’t weigh hair down</li><li>Supple, shiny hair that’s easy to style</li><li>Ideal for reviving curls</li><li>150 ml jar</li></ul>',
    },
    usage: {
      fr: '<ol><li>Sur cheveux propres et humides, prélevez une petite quantité de baume.</li><li>Répartissez-la entre les paumes, puis appliquez des longueurs aux pointes en lissant mèche par mèche.</li><li>Laissez sécher à l’air libre ou coiffez comme d’habitude.</li></ol><p><em>Astuce : en cours de semaine, humidifiez légèrement les cheveux avec un spray avant d’appliquer le baume.</em></p>',
      en: '<ol><li>On clean, damp hair, take a small amount of balm.</li><li>Spread it between your palms, then apply from lengths to ends, smoothing strand by strand.</li><li>Air-dry or style as usual.</li></ol><p><em>Tip: mid-week, lightly dampen hair with a spray before applying the balm.</em></p>',
    },
    alt: { fr: 'Pot de baume hydratant Les Soins Dasma, 150 ml, texture bleue fraîche et rose bleue', en: 'Les Soins Dasma moisturizing balm jar, 150 ml, fresh blue texture and blue rose' },
    seo: {
      title: { fr: 'Baume hydratant cheveux secs — Les Soins Dasma', en: 'Moisturizing balm for dry hair — Les Soins Dasma' },
      description: { fr: 'Baume léger qui hydrate et assouplit pour des cheveux souples et brillants. Pot de 150 ml.', en: 'Light balm that hydrates and softens for supple, shiny hair. 150 ml jar.' },
    },
    hairTypes: ['secs', 'bouclés', 'crépus', 'frisés'],
    benefitTags: ['hydrater', 'assouplir', 'sublimer'],
    volume: '150 ml',
    sku: 'BAU-HYD-150',
    priceCents: 1890,
    weightGrams: 260,
    featured: false,
    complements: ['shampooing-boucles-proteine-de-mais', 'spray-hydratant-demelant'],
  },
  {
    slug: 'baume-nourrissant',
    image: 'baume-nourrissant.jpg',
    category: 'baumes-masques',
    name: { fr: 'Baume nourrissant', en: 'Nourishing balm' },
    subtitle: { fr: 'Nourrit • Répare • Sublime', en: 'Nourishes • Repairs • Enhances' },
    shortDescription: {
      fr: 'Le réconfort des cheveux secs et abîmés : un baume rose, riche et onctueux qui nourrit en profondeur, répare et redonne de l’éclat.',
      en: 'Comfort for dry, damaged hair: a rich, velvety pink balm that nourishes deeply, repairs and restores shine.',
    },
    description: {
      fr: '<p><strong>Un cocon de douceur pour les cheveux secs et abîmés.</strong> Le Baume nourrissant Les Soins Dasma enveloppe les longueurs d’une texture riche et onctueuse pour leur redonner de la vie.</p><p>Il <strong>nourrit</strong> les fibres desséchées, <strong>répare</strong> l’aspect des pointes malmenées et <strong>sublime</strong> la chevelure d’une brillance saine et naturelle. Les cheveux deviennent plus doux, plus maniables et plus agréables au toucher.</p><p>Un incontournable de l’hiver, après une coloration ou entre deux coiffures protectrices.</p>',
      en: '<p><strong>A cocoon of softness for dry, damaged hair.</strong> Les Soins Dasma Nourishing Balm wraps the lengths in a rich, velvety texture to bring them back to life.</p><p>It <strong>nourishes</strong> parched fibres, <strong>repairs</strong> the look of battered ends and <strong>enhances</strong> your hair with a healthy, natural shine. Hair becomes softer, more manageable and lovelier to the touch.</p><p>A winter essential, after colouring or between protective styles.</p>',
    },
    benefits: {
      fr: '<ul><li>Nourrit les cheveux secs et abîmés</li><li>Répare l’aspect des longueurs et des pointes</li><li>Apporte douceur et brillance naturelle</li><li>Texture onctueuse et réconfortante</li><li>Pot de 150 ml</li></ul>',
      en: '<ul><li>Nourishes dry and damaged hair</li><li>Repairs the look of lengths and ends</li><li>Brings softness and natural shine</li><li>Velvety, comforting texture</li><li>150 ml jar</li></ul>',
    },
    usage: {
      fr: '<ol><li>Sur cheveux propres et humides, prélevez une noix de baume.</li><li>Réchauffez-la entre les mains et appliquez-la mèche par mèche, en insistant sur les pointes.</li><li>Peignez délicatement avec un peigne à dents larges pour bien répartir.</li><li>Coiffez comme d’habitude, ou laissez poser sous un bonnet 15 à 20 minutes pour un soin plus intense avant de rincer.</li></ol>',
      en: '<ol><li>On clean, damp hair, take a small scoop of balm.</li><li>Warm it in your hands and apply strand by strand, focusing on the ends.</li><li>Gently comb with a wide-tooth comb to distribute evenly.</li><li>Style as usual, or leave on under a cap for 15 to 20 minutes for a more intense treatment before rinsing.</li></ol>',
    },
    alt: { fr: 'Pot de baume nourrissant Les Soins Dasma, 150 ml, texture rose onctueuse et rose', en: 'Les Soins Dasma nourishing balm jar, 150 ml, velvety pink texture and rose' },
    seo: {
      title: { fr: 'Baume nourrissant cheveux secs et abîmés — Les Soins Dasma', en: 'Nourishing balm for dry, damaged hair — Les Soins Dasma' },
      description: { fr: 'Baume riche qui nourrit, répare et sublime les cheveux secs et abîmés. Pot de 150 ml.', en: 'Rich balm that nourishes, repairs and enhances dry, damaged hair. 150 ml jar.' },
    },
    hairTypes: ['secs', 'abîmés', 'crépus', 'bouclés'],
    benefitTags: ['nourrir', 'réparer', 'sublimer'],
    volume: '150 ml',
    sku: 'BAU-NOU-150',
    priceCents: 1890,
    weightGrams: 260,
    featured: false,
    complements: ['masque-nourrissant-reparateur', 'serum-croissance'],
  },

  // ───────────────────────────── LEAVE-IN, SPRAYS & SÉRUMS ─────────────────────────────
  {
    slug: 'leave-in-demelant-douceurs',
    image: 'leave-in-demelant-douceurs.jpg',
    category: 'coiffage-pousse',
    name: { fr: 'Leave-in démêlant & douceur', en: 'Detangling & softening leave-in' },
    subtitle: { fr: 'Hydrate • Facilite le coiffage', en: 'Hydrates • Makes styling easier' },
    shortDescription: {
      fr: 'Le soin sans rinçage qui hydrate, démêle en douceur et facilite le coiffage : des cheveux plus doux et plus maniables, jour après jour.',
      en: 'The leave-in treatment that hydrates, detangles gently and makes styling easier: softer, more manageable hair, day after day.',
    },
    description: {
      fr: '<p><strong>Fini les nœuds, place à la douceur.</strong> Le Leave-in démêlant &amp; douceur Les Soins Dasma s’applique sur les cheveux après le lavage et ne se rince pas : il travaille toute la journée pour garder les cheveux souples.</p><p>Il <strong>hydrate</strong> la fibre, aide à <strong>démêler en douceur</strong> et rend le coiffage plus fluide, que ce soit pour un wash-and-go, des twists ou la préparation d’une coiffure protectrice.</p><p>Son flacon pompe de 250 ml se dose facilement, sans gaspillage : un geste simple pour des cheveux plus doux et plus faciles à coiffer.</p>',
      en: '<p><strong>No more knots, hello softness.</strong> Les Soins Dasma Detangling &amp; Softening Leave-in goes on after washing and is not rinsed out: it works all day to keep hair supple.</p><p>It <strong>hydrates</strong> the fibre, helps <strong>detangle gently</strong> and makes styling smoother, whether for a wash-and-go, twists or prepping a protective style.</p><p>The 250 ml pump bottle dispenses easily with no waste: one simple step for softer, easier-to-style hair.</p>',
    },
    benefits: {
      fr: '<ul><li>Hydrate sans rinçage</li><li>Démêle en douceur</li><li>Facilite le coiffage et les coiffures protectrices</li><li>Cheveux plus souples et plus maniables</li><li>Flacon pompe de 250 ml</li></ul>',
      en: '<ul><li>Hydrates with no rinsing</li><li>Detangles gently</li><li>Makes styling and protective styles easier</li><li>Softer, more manageable hair</li><li>250 ml pump bottle</li></ul>',
    },
    usage: {
      fr: '<ol><li>Après le lavage, essorez légèrement les cheveux : ils doivent rester humides.</li><li>Faites une à deux pressions de pompe dans la paume et répartissez mèche par mèche, des longueurs aux pointes.</li><li>Démêlez délicatement avec les doigts ou un peigne à dents larges.</li><li>Ne rincez pas ; coiffez ou laissez sécher à l’air libre. Peut aussi s’utiliser en cours de semaine pour rafraîchir les cheveux.</li></ol>',
      en: '<ol><li>After washing, squeeze out excess water: hair should stay damp.</li><li>Dispense one or two pumps into your palm and spread strand by strand, from lengths to ends.</li><li>Gently detangle with your fingers or a wide-tooth comb.</li><li>Do not rinse; style or air-dry. Can also be used mid-week to refresh hair.</li></ol>',
    },
    alt: { fr: 'Flacon pompe de leave-in démêlant et douceur Les Soins Dasma, 250 ml, avec aloe vera', en: 'Les Soins Dasma detangling and softening leave-in pump bottle, 250 ml, with aloe vera' },
    seo: {
      title: { fr: 'Leave-in démêlant & douceur — Les Soins Dasma', en: 'Detangling & softening leave-in — Les Soins Dasma' },
      description: { fr: 'Soin sans rinçage qui hydrate, démêle et facilite le coiffage. Flacon pompe 250 ml.', en: 'Leave-in treatment that hydrates, detangles and makes styling easier. 250 ml pump bottle.' },
    },
    hairTypes: ['crépus', 'bouclés', 'frisés', 'secs'],
    benefitTags: ['hydrater', 'démêler', 'coiffer'],
    volume: '250 ml',
    sku: 'LEA-DD-250',
    priceCents: 1790,
    weightGrams: 360,
    featured: true,
    complements: ['shampooing-doux-hydratant', 'baume-hydratant'],
  },
  {
    slug: 'spray-hydratant-demelant',
    image: 'spray-hydratant-demelant.jpg',
    category: 'coiffage-pousse',
    name: { fr: 'Spray hydratant & démêlant', en: 'Moisturizing & detangling spray' },
    subtitle: { fr: 'À l’aloès vera et aux extraits végétaux', en: 'With aloe vera and plant extracts' },
    shortDescription: {
      fr: 'Le geste fraîcheur du quotidien : un spray à l’aloès vera et aux extraits végétaux qui hydrate, nourrit, démêle et protège vos cheveux.',
      en: 'The everyday freshness step: a spray with aloe vera and plant extracts that hydrates, nourishes, detangles and protects your hair.',
    },
    description: {
      fr: '<p><strong>Un coup de fraîcheur pour des cheveux souples et brillants.</strong> Le Spray hydratant &amp; démêlant Les Soins Dasma s’invite dans votre routine matin, soir ou à tout moment pour ranimer vos mèches.</p><p>Sa brume fine à l’<strong>aloès vera</strong> et aux <strong>extraits végétaux</strong> <strong>hydrate et nourrit</strong>, <strong>démêle en douceur</strong> et facilite le coiffage, tout en <strong>protégeant</strong> les cheveux.</p><p>Parfait pour rafraîchir des boucles ou des twists, préparer un cheveu avant la coiffure ou démêler sans douleur. Le flacon spray de 250 ml se glisse partout.</p>',
      en: '<p><strong>A burst of freshness for supple, shiny hair.</strong> Les Soins Dasma Moisturizing &amp; Detangling Spray fits into your routine morning, evening or any time you want to revive your strands.</p><p>Its fine mist with <strong>aloe vera</strong> and <strong>plant extracts</strong> <strong>hydrates and nourishes</strong>, <strong>detangles gently</strong> and makes styling easier, while <strong>protecting</strong> the hair.</p><p>Perfect for refreshing curls or twists, prepping hair before styling or detangling without pain. The 250 ml spray bottle goes anywhere.</p>',
    },
    benefits: {
      fr: '<ul><li>Hydrate et nourrit</li><li>Facilite le coiffage</li><li>Démêle en douceur</li><li>Protège les cheveux</li><li>Flacon spray de 250 ml</li></ul>',
      en: '<ul><li>Hydrates and nourishes</li><li>Makes styling easier</li><li>Detangles gently</li><li>Protects hair</li><li>250 ml spray bottle</li></ul>',
    },
    usage: {
      fr: '<ol><li>Agitez légèrement le flacon, puis vaporisez à 15–20 cm des cheveux, mèche par mèche.</li><li>Démêlez avec les doigts ou un peigne à dents larges, des pointes vers les racines.</li><li>Coiffez comme d’habitude. Ne rincez pas.</li></ol><p><em>Astuce : vaporisez avant votre baume ou votre leave-in pour sceller l’hydratation.</em></p>',
      en: '<ol><li>Shake the bottle lightly, then spray 15–20 cm from your hair, strand by strand.</li><li>Detangle with your fingers or a wide-tooth comb, from ends to roots.</li><li>Style as usual. Do not rinse.</li></ol><p><em>Tip: spray before your balm or leave-in to lock in moisture.</em></p>',
    },
    alt: { fr: 'Flacon spray hydratant et démêlant Les Soins Dasma, 250 ml, à l’aloès vera', en: 'Les Soins Dasma moisturizing and detangling spray bottle, 250 ml, with aloe vera' },
    seo: {
      title: { fr: 'Spray hydratant & démêlant à l’aloès vera — Les Soins Dasma', en: 'Moisturizing & detangling aloe vera spray — Les Soins Dasma' },
      description: { fr: 'Spray à l’aloès vera et aux extraits végétaux : hydrate, démêle, protège et facilite le coiffage. 250 ml.', en: 'Spray with aloe vera and plant extracts: hydrates, detangles, protects and makes styling easier. 250 ml.' },
    },
    hairTypes: ['crépus', 'bouclés', 'frisés', 'secs'],
    benefitTags: ['hydrater', 'démêler', 'protéger'],
    volume: '250 ml',
    sku: 'SPR-HD-250',
    priceCents: 1590,
    weightGrams: 340,
    featured: true,
    complements: ['baume-hydratant', 'leave-in-demelant-douceurs'],
  },
  {
    slug: 'serum-croissance',
    image: 'serum-croissance.jpg',
    category: 'coiffage-pousse',
    name: { fr: 'Sérum croissance', en: 'Growth serum' },
    subtitle: { fr: 'Aux 10 huiles • Force • Longueur • Brillance', en: 'With 10 oils • Strength • Length • Shine' },
    shortDescription: {
      fr: 'Le sérum aux 10 huiles qui accompagne la pousse : il nourrit en profondeur, renforce les cheveux et révèle une brillance éclatante.',
      en: 'The 10-oil serum that supports growth: it nourishes deeply, strengthens hair and reveals a dazzling shine.',
    },
    description: {
      fr: '<p><strong>Dix huiles, un seul geste.</strong> Le Sérum croissance Les Soins Dasma réunit un cocktail d’huiles végétales pour prendre soin du cuir chevelu et de la fibre capillaire, et accompagner des cheveux plus forts, plus longs et plus brillants.</p><p>Sa pipette précise permet de <strong>cibler le cuir chevelu</strong> et les zones fragiles, par exemple le long des raies et des bordures. Massé du bout des doigts, il <strong>accompagne votre routine pousse</strong>, <strong>renforce les cheveux</strong> et <strong>nourrit en profondeur</strong>, pour une brillance saine et une douceur durable.</p><p>À adopter en cure régulière, pendant les coiffures protectrices ou en finition sur les pointes. Flacon en verre ambré de 100 ml, pensé pour protéger les huiles de la lumière.</p>',
      en: '<p><strong>Ten oils, one simple step.</strong> Les Soins Dasma Growth Serum brings together a blend of plant oils to care for the scalp and the hair fibre and support stronger, longer, shinier hair.</p><p>Its precise dropper lets you <strong>target the scalp</strong> and fragile areas, such as along parts and edges. Massaged in with your fingertips, it <strong>supports your growth routine</strong>, <strong>strengthens hair</strong> and <strong>nourishes deeply</strong> for healthy shine and lasting softness.</p><p>Adopt it as a regular treatment, during protective styles or as a finishing touch on the ends. 100 ml amber glass bottle, designed to protect the oils from light.</p>',
    },
    benefits: {
      fr: '<ul><li>Accompagne la pousse (force, longueur, brillance)</li><li>Renforce les cheveux</li><li>Nourrit en profondeur</li><li>Apporte brillance et douceur</li><li>Pipette précise, flacon verre ambré de 100 ml</li></ul>',
      en: '<ul><li>Supports growth (strength, length, shine)</li><li>Strengthens hair</li><li>Nourishes deeply</li><li>Adds shine and softness</li><li>Precise dropper, 100 ml amber glass bottle</li></ul>',
    },
    usage: {
      fr: '<ol><li>Sur cheveux propres, séparez-les en sections.</li><li>Déposez quelques gouttes de sérum directement sur le cuir chevelu, le long des raies.</li><li>Massez du bout des doigts par petits mouvements circulaires pendant 2 à 3 minutes.</li><li>Étirez le surplus sur les longueurs et les pointes. Ne rincez pas.</li></ol><p><em>Usage conseillé : 3 à 4 fois par semaine, en cure de 3 mois pour apprécier les résultats.</em></p>',
      en: '<ol><li>On clean hair, divide it into sections.</li><li>Place a few drops of serum directly on the scalp along the parts.</li><li>Massage with your fingertips in small circular motions for 2 to 3 minutes.</li><li>Smooth any excess over the lengths and ends. Do not rinse.</li></ol><p><em>Suggested use: 3 to 4 times a week, as a 3-month course to appreciate results.</em></p>',
    },
    alt: { fr: 'Flacon en verre ambré de sérum croissance Les Soins Dasma, 100 ml, avec pipette, entouré d’hibiscus et de noix', en: 'Les Soins Dasma growth serum amber glass dropper bottle, 100 ml, with hibiscus and nuts' },
    seo: {
      title: { fr: 'Sérum croissance aux 10 huiles — Les Soins Dasma', en: '10-oil growth serum — Les Soins Dasma' },
      description: { fr: 'Sérum capillaire aux 10 huiles : accompagne la pousse, renforce et fait briller les cheveux. Flacon 100 ml.', en: '10-oil hair serum: supports growth, strengthens and adds shine. 100 ml bottle.' },
    },
    hairTypes: ['crépus', 'bouclés', 'frisés', 'secs'],
    benefitTags: ['pousse', 'fortifier', 'nourrir'],
    volume: '100 ml',
    sku: 'SER-CRO-100',
    priceCents: 2490,
    weightGrams: 210,
    featured: true,
    complements: ['baume-reparateur', 'shampooing-doux-hydratant'],
  },
];

export const SERVICE = {
  slug: 'installation-microlocks',
  image: 'installation-microlocks.jpg',
  name: { fr: 'Installation microlocks', en: 'Microlocks installation' } as L,
  description: {
    fr: 'Adoptez des microlocks fines, légères et soignées. Votre experte installe chaque mèche avec précision, du tracé des raies jusqu’à la finition, pour un résultat net, confortable et durable.\n\nLe prix total est fixé selon la longueur et la densité de vos cheveux : il vous est confirmé lors de la prise de rendez-vous.',
    en: 'Embrace fine, light and neat microlocks. Your expert installs each strand with precision, from parting to finishing, for a clean, comfortable and long-lasting result.\n\nThe total price depends on the length and density of your hair and is confirmed when you book.',
  } as L,
  instructions: {
    fr: 'Venez avec les cheveux propres, bien démêlés et sans produit (huile, gel ou crème). Prévoyez une longue séance : la durée exacte dépend de la longueur et de la densité.',
    en: 'Please arrive with clean, well-detangled hair free of products (oil, gel or cream). Plan for a long session: the exact duration depends on length and density.',
  } as L,
  alt: { fr: 'Installation de microlocks en vue arrière : raies nettes et chignons', en: 'Back view of a microlocks installation: neat parts and buns' } as L,
  /** provisoires — à ajuster dans Admin → Prestations */
  durationMinutes: 420,
  priceCents: 15000,
};
