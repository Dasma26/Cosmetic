/**
 * Efface les données de test pour un vrai démarrage : clientes, revendeurs, commandes, factures, avis…
 *
 *   npm run db:clean-test                       → APERÇU : compte ce qui serait effacé, ne supprime rien
 *   npm run db:clean-test -- --execute          → efface (après confirmation en tapant le nom de la base)
 *   npm run db:clean-test -- --execute --keep=reviews,newsletter
 *
 * Utilise la base désignée par DATABASE_URL (celle de Neon pour la production : voir backend/.env).
 *
 * CONSERVÉ : comptes d'équipe (administratrices, collaboratrices), produits, catégories, services, stocks,
 *            réglages, pages, bannières, codes promo (leur compteur d'utilisation repart à 0), règles et paliers revendeurs.
 * EFFACÉ   : voir GROUPES ci-dessous. Chaque groupe peut être conservé avec --keep=nom1,nom2.
 * NUMÉROTATION : les compteurs de commandes, factures, avoirs et rendez-vous repartent à 1.
 * STRIPE   : rien n'est supprimé chez Stripe (paiements et remboursements restent dans votre tableau de bord Stripe).
 * STOCKS   : les stocks ne sont pas remis à jour (les commandes de test les ont déjà diminués) : vérifiez-les ensuite.
 */
import { PrismaClient } from '@prisma/client';
import * as readline from 'node:readline/promises';

const prisma = new PrismaClient();

const GROUPS = {
  orders: 'commandes (articles, livraisons, remboursements, factures), paniers, utilisations de codes promo, compteurs « ventes » des produits',
  customers: 'comptes clientes et revendeurs (et leurs sessions, adresses, favoris, notifications)',
  resellers: 'dossiers revendeurs (demandes, comptes actifs)',
  appointments: 'rendez-vous et listes d’attente',
  reviews: 'avis clients (les notes moyennes des produits repartent à 0)',
  messages: 'messages du formulaire de contact',
  newsletter: 'inscrits à la newsletter et campagnes envoyées',
  logs: 'journal d’activité, journal des e-mails envoyés, notifications',
} as const;
type Group = keyof typeof GROUPS;

const COUNTER_PREFIXES = ['order-', 'invoice-', 'credit-note-', 'appointment-'];
const TEAM_ROLES = ['SUPER_ADMIN', 'ADMIN', 'STAFF'] as const;

function parseArgs() {
  const args = process.argv.slice(2);
  const keepArg = args.find((a) => a.startsWith('--keep='));
  const keep = new Set((keepArg ? keepArg.slice(7).split(',') : []).map((s) => s.trim()).filter(Boolean));
  const unknown = [...keep].filter((k) => !(k in GROUPS));
  if (unknown.length) throw new Error(`Groupe inconnu dans --keep : ${unknown.join(', ')}. Groupes possibles : ${Object.keys(GROUPS).join(', ')}`);
  const extra = args.filter((a) => a !== '--execute' && !a.startsWith('--keep='));
  if (extra.length) throw new Error(`Option inconnue : ${extra.join(' ')}. Options : --execute, --keep=groupe1,groupe2`);
  return { execute: args.includes('--execute'), keep };
}

/** Base réellement connectée (nom interrogé auprès du serveur) et serveur, sans le mot de passe */
async function databaseInfo() {
  const [row] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  let host = '(serveur inconnu)';
  try {
    host = new URL(process.env.DATABASE_URL ?? '').host || host;
  } catch {
    /* DATABASE_URL absente de l'environnement : le nom de la base suffit à confirmer */
  }
  return { host, name: row?.db ?? '(inconnu)' };
}

async function counts(keep: Set<string>) {
  const on = (g: Group) => !keep.has(g);
  const customerWhere = { role: 'CUSTOMER' as const };
  const rows: [Group, string, number][] = [];
  if (on('orders')) {
    rows.push(['orders', 'Commandes', await prisma.order.count()]);
    rows.push(['orders', 'Factures et avoirs', await prisma.invoice.count()]);
    rows.push(['orders', 'Paniers', await prisma.cart.count()]);
  }
  if (on('customers')) rows.push(['customers', 'Comptes clientes / revendeurs', await prisma.user.count({ where: customerWhere })]);
  if (on('resellers')) rows.push(['resellers', 'Dossiers revendeurs', await prisma.resellerProfile.count()]);
  if (on('appointments')) rows.push(['appointments', 'Rendez-vous', await prisma.appointment.count()]);
  if (on('reviews')) rows.push(['reviews', 'Avis', await prisma.review.count()]);
  if (on('messages')) rows.push(['messages', 'Messages de contact', await prisma.contactMessage.count()]);
  if (on('newsletter')) {
    rows.push(['newsletter', 'Inscrits newsletter', await prisma.newsletterSubscriber.count()]);
    rows.push(['newsletter', 'Campagnes', await prisma.campaign.count()]);
  }
  if (on('logs')) {
    rows.push(['logs', 'Journal d’activité', await prisma.auditLog.count()]);
    rows.push(['logs', 'Journal des e-mails', await prisma.emailLog.count()]);
    rows.push(['logs', 'Notifications', await prisma.notification.count()]);
  }
  return rows;
}

async function main() {
  const { execute, keep } = parseArgs();
  const db = await databaseInfo();

  console.log(`\nBase visée : ${db.name} sur ${db.host}`);
  const team = await prisma.user.findMany({ where: { role: { in: [...TEAM_ROLES] }, deletedAt: null }, select: { email: true, role: true } });
  console.log('\nComptes d’équipe CONSERVÉS :');
  for (const u of team) console.log(`   • ${u.email} (${u.role})`);
  if (!team.length) throw new Error('Aucun compte d’équipe trouvé : par prudence, rien n’est effacé.');

  const rows = await counts(keep);
  console.log(`\n${execute ? 'À EFFACER' : 'APERÇU — serait effacé'} :`);
  for (const [, label, n] of rows) console.log(`   • ${label.padEnd(32)} ${n}`);
  if (keep.size) console.log(`\nGroupes conservés (--keep) : ${[...keep].join(', ')}`);
  console.log('\nGroupes :');
  for (const [g, d] of Object.entries(GROUPS)) console.log(`   ${keep.has(g) ? '✘ conservé' : '✔ effacé  '}  ${g.padEnd(13)} ${d}`);

  if (!execute) {
    console.log('\nAperçu seulement : rien n’a été supprimé. Pour effacer, ajoutez --execute');
    return;
  }

  // Dernière protection : il faut retaper le nom de la base pour confirmer
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`\nCette suppression est DÉFINITIVE. Tapez le nom de la base (${db.name}) pour confirmer : `)).trim();
  rl.close();
  if (answer !== db.name) {
    console.log('Nom différent : annulé, rien n’a été supprimé.');
    return;
  }

  const on = (g: Group) => !keep.has(g);
  await prisma.$transaction(
    async (tx) => {
      if (on('resellers')) await tx.resellerProfile.deleteMany({});
      if (on('orders')) {
        await tx.order.deleteMany({}); // articles, suivis, livraisons, remboursements et factures suivent (cascade)
        await tx.cart.deleteMany({});
        await tx.promoRedemption.deleteMany({});
        await tx.promoCode.updateMany({ data: { usedCount: 0 } });
        await tx.product.updateMany({ data: { soldCount: 0 } });
        await tx.counter.deleteMany({ where: { OR: [{ key: { startsWith: 'order-' } }, { key: { startsWith: 'invoice-' } }, { key: { startsWith: 'credit-note-' } }] } });
      }
      if (on('appointments')) {
        await tx.waitlistEntry.deleteMany({});
        await tx.appointment.deleteMany({});
        await tx.counter.deleteMany({ where: { key: { startsWith: 'appointment-' } } });
      }
      if (on('reviews')) {
        await tx.review.deleteMany({});
        await tx.product.updateMany({ data: { averageRating: 0, reviewCount: 0 } });
      }
      if (on('customers')) await tx.user.deleteMany({ where: { role: 'CUSTOMER' } });
      if (on('messages')) await tx.contactMessage.deleteMany({});
      if (on('newsletter')) {
        await tx.campaign.deleteMany({});
        await tx.newsletterSubscriber.deleteMany({});
      }
      if (on('logs')) {
        await tx.auditLog.deleteMany({});
        await tx.emailLog.deleteMany({});
        await tx.notification.deleteMany({});
      }
    },
    { timeout: 120_000, maxWait: 20_000 },
  );

  console.log('\n✔ Données de test effacées. Contrôlez ensuite :');
  console.log('   • les stocks de vos produits (Admin → Produits) : ils n’ont pas été remis à jour ;');
  console.log('   • Stripe : les paiements de test restent visibles dans votre tableau de bord Stripe.');
  if (on('orders') || on('appointments')) console.log(`   • la numérotation repart à 1 (${COUNTER_PREFIXES.join(' ')}).`);
}

main()
  .catch((e) => {
    console.error('\n✘', e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
