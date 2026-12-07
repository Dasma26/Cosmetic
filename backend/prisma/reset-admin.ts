/**
 * Remet à zéro le mot de passe d'un compte (administratrice ou super-administrateur) :
 *
 *   npm run admin:reset -- adresse@exemple.fr "NouveauMotDePasse"
 *
 * Utilise la base désignée par DATABASE_URL (celle de Neon pour la production : voir backend/.env).
 * Débloque aussi le compte : sessions fermées, double authentification retirée.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  const [emailArg, password] = process.argv.slice(2);
  if (!emailArg || !password) throw new Error('Usage : npm run admin:reset -- adresse@exemple.fr "NouveauMotDePasse"');
  if (password.length < 10) throw new Error('Choisissez un mot de passe d’au moins 10 caractères');
  const email = emailArg.trim().toLowerCase();

  const users = await prisma.user.findMany({ where: { email, role: { in: ['ADMIN', 'STAFF', 'SUPER_ADMIN'] }, deletedAt: null } });
  if (!users.length) {
    const any = await prisma.user.findMany({ where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] } }, select: { email: true, role: true } });
    console.error(`\n✘ Aucun compte d’équipe avec l’adresse ${email}. Comptes admin existants :`);
    for (const u of any) console.error(`   • ${u.email} (${u.role})`);
    process.exit(1);
  }
  for (const u of users) {
    await prisma.user.update({
      where: { id: u.id },
      data: { passwordHash: await argon2.hash(password, { type: argon2.argon2id }), emailVerifiedAt: u.emailVerifiedAt ?? new Date(), twoFactorEnabled: false, twoFactorSecret: null },
    });
    await prisma.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
    console.log(`✔ Mot de passe réinitialisé pour ${u.email} (${u.role})`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
