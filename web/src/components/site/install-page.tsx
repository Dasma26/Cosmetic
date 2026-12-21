'use client';

import Link from 'next/link';
import { useState } from 'react';
import { motion } from 'framer-motion';
import { BellRing, Check, Copy, Download, Share2, Smartphone, Zap } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { usePwa } from '@/lib/pwa';
import { useSite } from '@/lib/theme';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { installSteps, StepsList } from './install-prompt';
import { usePageMeta } from './use-page-meta';

/**
 * Page /installer : lien à partager (WhatsApp, Instagram, carte de visite, QR code…).
 * Elle reconnaît l'appareil et affiche le bon geste : bouton direct, ou étapes pas à pas.
 */
export function InstallPage() {
  const { t } = useI18n();
  const site = useSite();
  const pwa = usePwa();
  const toast = useToast();
  const [done, setDone] = useState(false);
  const name = site?.shop?.name ?? site?.tenant.name ?? '';
  usePageMeta(t('Installer l’application', 'Install the app'), t(`Installez ${name} sur votre écran d’accueil en quelques secondes.`, `Install ${name} on your home screen in seconds.`));

  const { title, steps } = installSteps(pwa.env, pwa.mode, t);
  const link = typeof window === 'undefined' ? '' : `${window.location.origin}/installer`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('Lien copié', 'Link copied'));
    } catch {
      toast.error(t('Copie impossible : copiez l’adresse dans la barre du navigateur.', 'Could not copy: copy the address from the browser bar.'));
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: name, url: link });
    } catch {
      /* partage annulé */
    }
  };

  const perks = [
    { icon: Zap, text: t('Ouverture en un geste, comme une vraie application', 'One tap to open, like a real app') },
    { icon: Smartphone, text: t('Plein écran, rapide, même avec une connexion lente', 'Full screen and fast, even on a slow connection') },
    { icon: BellRing, text: t('Suivez vos commandes et vos rendez-vous', 'Follow your orders and appointments') },
  ];

  return (
    <div className="mx-auto max-w-xl px-4 py-8 sm:py-14">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card space-y-6 p-6 text-center sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pwa/icon?size=192" alt="" width={88} height={88} className="mx-auto h-22 w-22 rounded-3xl shadow-lg" style={{ height: 88, width: 88 }} />
        <div>
          <h1 className="font-heading text-2xl font-semibold sm:text-3xl">{t('Installez', 'Install')} {name}</h1>
          <p className="mt-2 text-sm text-muted">{t('Gratuit, sans passer par un magasin d’applications. Une dizaine de secondes.', 'Free, no app store needed. It takes about ten seconds.')}</p>
        </div>

        <ul className="space-y-2.5 text-left">
          {perks.map((p) => (
            <li key={p.text} className="flex items-center gap-3 rounded-2xl bg-soft px-3.5 py-3 text-sm">
              <p.icon className="h-4.5 w-4.5 shrink-0 text-primary" style={{ height: 18, width: 18 }} />
              {p.text}
            </li>
          ))}
        </ul>

        {pwa.mode === 'installed' || done ? (
          <div className="space-y-3">
            <p className="inline-flex items-center gap-2 rounded-full bg-ok/12 px-4 py-2 text-sm font-medium text-ok">
              <Check className="h-4 w-4" />
              {t('L’application est installée', 'The app is installed')}
            </p>
            <div>
              <Link href="/" className="btn btn-primary">{t('Ouvrir la boutique', 'Open the shop')}</Link>
            </div>
          </div>
        ) : pwa.mode === 'native' ? (
          <Button
            className="w-full !py-3.5 !text-base"
            icon={Download}
            onClick={async () => {
              const r = await pwa.install();
              if (r === 'accepted') setDone(true);
            }}
          >
            {t('Installer maintenant', 'Install now')}
          </Button>
        ) : pwa.mode === 'none' ? (
          <p className="rounded-2xl bg-soft px-4 py-3 text-sm text-muted">{t('Ouvrez ce lien depuis votre téléphone pour installer l’application.', 'Open this link on your phone to install the app.')}</p>
        ) : (
          <div className="space-y-4 rounded-3xl border border-line p-4 text-left sm:p-5">
            <p className="font-heading text-lg font-semibold">{title}</p>
            <StepsList steps={steps} />
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-2 border-t border-line pt-5">
          <button type="button" onClick={copy} className="inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2 text-xs text-muted transition hover:border-primary hover:text-primary">
            <Copy className="h-3.5 w-3.5" />
            {t('Copier le lien', 'Copy link')}
          </button>
          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <button type="button" onClick={share} className="inline-flex items-center gap-2 rounded-full border border-line px-3.5 py-2 text-xs text-muted transition hover:border-primary hover:text-primary">
              <Share2 className="h-3.5 w-3.5" />
              {t('Partager', 'Share')}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
