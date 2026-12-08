/**
 * Passe l'accueil déjà en ligne au nouveau format en 3 parties (voir DEFAULT_HOME_BLOCKS) :
 *
 *   npm run home:v2              → applique les changements
 *   npm run home:v2 -- --dry-run → affiche ce qui changerait, sans rien enregistrer
 *
 * Sans risque pour les textes personnalisés : un texte n'est remplacé que s'il est encore
 * identique au texte d'origine. Les blocs Prestations et Newsletter sont seulement MASQUÉS
 * (réactivables dans Admin › Contenu › Pages › Accueil, icône « œil »).
 * Une copie de l'ancien accueil est enregistrée dans prisma/backups/ avant toute modification.
 * Utilise la base désignée par DATABASE_URL.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

const prisma = new PrismaClient();
const dryRun = process.argv.includes('--dry-run');

type Loc = Record<string, string>;
interface Block {
  id: string;
  type: string;
  visible: boolean;
  data: Record<string, any>;
}

const fr = (v: unknown) => (v && typeof v === 'object' ? String((v as Loc).fr ?? '') : typeof v === 'string' ? v : '');

/** Remplace une valeur localisée seulement si elle vaut encore l'ancien texte par défaut */
function swap(holder: Record<string, any>, key: string, oldFr: string, next: Loc, log: string[], label: string) {
  if (fr(holder[key]).trim() === oldFr) {
    holder[key] = next;
    log.push(`${label} : « ${oldFr} » → « ${next.fr} »`);
  }
}

const OLD_HIGHLIGHTS = ['Naturellement efficace', 'Qualité irréprochable', 'Beauté au naturel'];
const ORDER = ['hero', 'benefits', 'collection', 'ritual', 'reassurance'];

function migrate(blocks: Block[], log: string[]): Block[] {
  for (const b of blocks) {
    b.data = b.data ?? {};
    const d = b.data;
    if (b.type === 'hero') {
      if (d.cta) swap(d.cta, 'label', 'Découvrir la collection', { fr: 'Découvrir nos produits', en: 'Discover our products' }, log, 'Bandeau › bouton');
      if (!('videoUrl' in d)) d.videoUrl = null;
      if (!d.videoFormat) d.videoFormat = 'vertical';
    } else if (b.type === 'collection') {
      swap(d, 'title', 'Notre collection de soins', { fr: 'Notre sélection de soins', en: 'Our selection of treatments' }, log, 'Collection › titre');
    } else if (b.type === 'ritual') {
      swap(d, 'text', 'Des formulations douces, riches en actifs naturels, pour une beauté capillaire durable.', { fr: 'Chez Les Soins Dasma, chaque chevelure mérite une attention particulière.', en: 'At Les Soins Dasma, every head of hair deserves special attention.' }, log, 'Rituel › texte');
      if (d.cta) swap(d.cta, 'label', 'En savoir plus', { fr: 'Découvrir notre histoire', en: 'Discover our story' }, log, 'Rituel › bouton');
      const hl: unknown[] = Array.isArray(d.highlights) ? d.highlights : [];
      if (hl.length && hl.every((h) => OLD_HIGHLIGHTS.includes(fr((h as Record<string, unknown>)?.label).trim()))) {
        d.highlights = [];
        log.push('Rituel › points forts d’origine retirés');
      }
      if (!('videoUrl' in d)) d.videoUrl = null;
      if (!d.videoFormat) d.videoFormat = 'horizontal';
    } else if ((b.type === 'services' || b.type === 'newsletter') && b.visible) {
      b.visible = false;
      log.push(`Bloc « ${b.type === 'services' ? 'Prestations (tresses)' : 'Newsletter'} » masqué`);
    }
  }
  // Ordre dans l'administration identique à l'ordre affiché : les 5 blocs de l'accueil d'abord
  const rank = (b: Block) => {
    const i = ORDER.indexOf(b.type);
    return i === -1 ? ORDER.length + (b.visible ? 0 : 1) : i;
  };
  return blocks.map((b, i) => ({ b, i })).sort((x, y) => rank(x.b) - rank(y.b) || x.i - y.i).map((x) => x.b);
}

async function main() {
  const pages = await prisma.page.findMany({ where: { type: 'HOME' }, include: { tenant: { select: { slug: true } } } });
  if (!pages.length) {
    console.log('Aucune page d’accueil trouvée.');
    return;
  }
  const dir = join(__dirname, 'backups');
  for (const page of pages) {
    const before = (page.blocks as unknown as Block[]) ?? [];
    const log: string[] = [];
    const after = migrate(JSON.parse(JSON.stringify(before)) as Block[], log);
    const reordered = before.map((b) => b.id).join(',') !== after.map((b) => b.id).join(',');
    if (reordered) log.push('Blocs remis dans l’ordre : bandeau, bienfaits, sélection, rituel, réassurance');

    console.log(`\n■ Boutique « ${page.tenant.slug} » — ${log.length ? `${log.length} changement(s)` : 'déjà à jour'}`);
    for (const l of log) console.log(`   • ${l}`);
    if (!log.length || dryRun) continue;

    mkdirSync(dir, { recursive: true });
    const file = join(dir, `accueil-${page.tenant.slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(file, JSON.stringify(before, null, 2));
    await prisma.page.update({ where: { id: page.id }, data: { blocks: after as unknown as Prisma.InputJsonValue } });
    console.log(`   ✔ Enregistré (copie de l’ancien accueil : ${file})`);
  }
  if (dryRun) console.log('\n(Simulation : rien n’a été enregistré. Relancez sans --dry-run pour appliquer.)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
