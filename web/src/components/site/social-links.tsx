'use client';

import { motion } from 'framer-motion';
import { SocialIcon } from '@/components/brand/social-icons';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { publicSocials } from '@/lib/socials';
import { useSite } from '@/lib/theme';

/** Pastilles des réseaux sociaux : un clic ouvre le compte dans un nouvel onglet. N'affiche que les liens renseignés dans l'administration. */
export function SocialLinks({ className, size = 'md' }: { className?: string; size?: 'sm' | 'md' }) {
  const { t } = useI18n();
  const site = useSite();
  const links = publicSocials(site?.shop?.socials);
  if (!links.length) return null;
  return (
    <div className={cx('flex flex-wrap gap-2', className)}>
      {links.map((l, i) => (
        <motion.a
          key={l.key}
          href={l.href}
          target="_blank"
          rel="noopener noreferrer me"
          aria-label={`${l.label} — ${t('s’ouvre dans un nouvel onglet', 'opens in a new tab')}`}
          title={l.label}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.05 * i, type: 'spring', stiffness: 320, damping: 20 }}
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.92 }}
          className={cx('grid place-items-center rounded-full border border-line transition-colors hover:border-primary hover:bg-primary hover:text-on-primary', size === 'sm' ? 'h-9 w-9' : 'h-11 w-11')}
        >
          <SocialIcon name={l.key} className={size === 'sm' ? 'h-4 w-4' : 'h-[1.15rem] w-[1.15rem]'} />
        </motion.a>
      ))}
    </div>
  );
}
