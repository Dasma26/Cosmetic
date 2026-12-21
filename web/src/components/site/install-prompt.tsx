'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, ExternalLink, Menu, MoreVertical, PlusSquare, Share, X, type LucideIcon } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { usePwa, type PwaEnv, type PwaMode } from '@/lib/pwa';
import { useSite } from '@/lib/theme';
import { Modal } from '@/components/ui/overlay';

export interface InstallStep {
  icon: LucideIcon;
  text: string;
}

/**
 * Étapes d'installation adaptées à l'appareil et au navigateur de la visiteuse.
 * (Safari, Firefox, Opera… n'ont pas de bouton d'installation automatique ; les navigateurs intégrés à
 * Facebook, Instagram, TikTok… ne savent pas installer du tout : il faut d'abord ouvrir le vrai navigateur.)
 */
export function installSteps(env: PwaEnv | null, mode: PwaMode, t: (fr: string, en: string) => string): { title: string; steps: InstallStep[] } {
  if (mode === 'inapp') {
    return {
      title: t('Ouvrez d’abord dans votre navigateur', 'First open in your browser'),
      steps: [
        { icon: MoreVertical, text: t('Touchez les trois points (⋯) ou l’icône de menu, en haut ou en bas de l’écran', 'Tap the three dots (⋯) or the menu icon, at the top or bottom of the screen') },
        { icon: ExternalLink, text: t('Choisissez « Ouvrir dans le navigateur » (Safari ou Chrome)', 'Choose “Open in browser” (Safari or Chrome)') },
        { icon: Download, text: t('Une fois le site ouvert, touchez de nouveau « Installer »', 'Once the site is open, tap “Install” again') },
      ],
    };
  }
  if (env?.os === 'ios') {
    const safari = env.browser === 'safari';
    return {
      title: t('Installer sur iPhone', 'Install on iPhone'),
      steps: [
        { icon: Share, text: safari ? t('Touchez le bouton Partager, en bas de Safari', 'Tap the Share button at the bottom of Safari') : t('Touchez le bouton Partager, à côté de la barre d’adresse', 'Tap the Share button next to the address bar') },
        { icon: PlusSquare, text: t('Choisissez « Sur l’écran d’accueil » (faites défiler la liste si besoin)', 'Choose “Add to Home Screen” (scroll the list if needed)') },
        { icon: Download, text: t('Validez avec « Ajouter » : l’application apparaît sur votre écran', 'Confirm with “Add”: the app appears on your home screen') },
      ],
    };
  }
  if (env?.os === 'android') {
    if (env.browser === 'samsung') {
      return {
        title: t('Installer sur Android', 'Install on Android'),
        steps: [
          { icon: Menu, text: t('Touchez le menu ☰ en bas à droite de Samsung Internet', 'Tap the ☰ menu at the bottom right of Samsung Internet') },
          { icon: PlusSquare, text: t('Choisissez « Ajouter la page à », puis « Écran d’accueil »', 'Choose “Add page to”, then “Home screen”') },
          { icon: Download, text: t('Validez avec « Ajouter »', 'Confirm with “Add”') },
        ],
      };
    }
    return {
      title: t('Installer sur Android', 'Install on Android'),
      steps: [
        { icon: MoreVertical, text: t('Touchez le menu ⋮ de votre navigateur (en haut à droite)', 'Tap your browser’s ⋮ menu (top right)') },
        { icon: PlusSquare, text: t('Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil »', 'Choose “Install app” or “Add to Home screen”') },
        { icon: Download, text: t('Validez : l’application apparaît avec vos autres applications', 'Confirm: the app appears with your other apps') },
      ],
    };
  }
  return {
    title: t('Installer sur ce Mac', 'Install on this Mac'),
    steps: [
      { icon: Share, text: t('Cliquez sur Partager dans la barre d’outils de Safari', 'Click Share in Safari’s toolbar') },
      { icon: PlusSquare, text: t('Choisissez « Ajouter au Dock »', 'Choose “Add to Dock”') },
      { icon: Download, text: t('Validez avec « Ajouter » : l’application s’ouvre dans sa propre fenêtre', 'Confirm with “Add”: the app opens in its own window') },
    ],
  };
}

/** Liste animée des étapes (fenêtre d'aide et page /installer) */
export function StepsList({ steps }: { steps: InstallStep[] }) {
  return (
    <ol className="space-y-4">
      {steps.map((s, i) => (
        <motion.li key={i} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.1 }} className="flex items-center gap-4">
          <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary">
            <s.icon className="h-5 w-5" />
            <span className="absolute -left-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-primary text-[11px] font-semibold text-white">{i + 1}</span>
          </span>
          <span className="text-sm leading-snug">{s.text}</span>
        </motion.li>
      ))}
    </ol>
  );
}

/** Fenêtre d'aide à l'installation, adaptée à l'appareil */
function InstallGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { env, mode } = usePwa();
  const { title, steps } = installSteps(env, mode, t);
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <StepsList steps={steps} />
    </Modal>
  );
}

/** Bouton « Installer l'application » (pied de page, compte…) : visible seulement si l'installation est possible */
export function InstallButton({ className }: { className?: string }) {
  const { t } = useI18n();
  const pwa = usePwa();
  const [guide, setGuide] = useState(false);
  if (!pwa.installable) return null;
  return (
    <>
      <button
        type="button"
        className={className ?? 'inline-flex items-center gap-2 text-sm text-muted transition hover:text-primary'}
        onClick={async () => {
          const r = await pwa.install();
          if (r === 'guide') setGuide(true);
        }}
      >
        <Download className="h-4 w-4" />
        {t('Installer l’application', 'Install the app')}
      </button>
      <InstallGuide open={guide} onClose={() => setGuide(false)} />
    </>
  );
}

/**
 * Invitation flottante : apparaît vite (dès que la visiteuse commence à parcourir le site, ou après 8 s),
 * sur tous les téléphones. « Plus tard » la masque quelques jours, pas des semaines.
 */
export function InstallPrompt() {
  const { t } = useI18n();
  const site = useSite();
  const pwa = usePwa();
  const [ready, setReady] = useState(false);
  const [guide, setGuide] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      window.removeEventListener('scroll', arm);
      window.removeEventListener('pointerdown', arm);
      // un court instant après le premier geste : la visiteuse a commencé à regarder, elle n'est pas dérangée à l'arrivée
      timer = setTimeout(() => setReady(true), 3_500);
    };
    window.addEventListener('scroll', arm, { passive: true, once: true });
    window.addEventListener('pointerdown', arm, { once: true });
    const fallback = setTimeout(() => setReady(true), 8_000);
    return () => {
      window.removeEventListener('scroll', arm);
      window.removeEventListener('pointerdown', arm);
      clearTimeout(fallback);
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Sur ordinateur, seulement quand le navigateur sait installer en un clic (sinon le bouton du pied de page suffit)
  const relevant = pwa.installable && (pwa.canInstall || pwa.env?.os !== 'desktop');
  const show = ready && relevant && !pwa.snoozed;
  const name = site?.shop?.name ?? site?.tenant.name ?? '';

  return (
    <>
      <AnimatePresence>
        {show && (
          <motion.aside
            role="dialog"
            aria-label={t('Installer l’application', 'Install the app')}
            initial={{ y: 120, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 120, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 240, damping: 24 }}
            className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-md rounded-3xl border border-line bg-canvas/95 p-4 shadow-2xl backdrop-blur sm:bottom-5 sm:left-auto sm:right-5 sm:mx-0"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
          >
            <button type="button" aria-label={t('Plus tard', 'Not now')} onClick={() => pwa.snooze()} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-soft">
              <X className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-4 pr-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/pwa/icon?size=192" alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-2xl shadow-md" />
              <div className="min-w-0">
                <p className="font-heading text-lg font-semibold leading-tight">{t('Installez', 'Install')} {name}</p>
                <p className="mt-0.5 text-sm text-muted">{t('Accès direct depuis votre écran d’accueil, même avec une connexion lente.', 'One tap from your home screen, even on a slow connection.')}</p>
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => pwa.snooze()} className="btn btn-outline flex-1">{t('Plus tard', 'Not now')}</button>
              <button
                type="button"
                className="btn btn-primary flex-1"
                onClick={async () => {
                  const r = await pwa.install();
                  if (r === 'guide') setGuide(true);
                }}
              >
                <Download className="h-4 w-4" />
                {t('Installer', 'Install')}
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
      <InstallGuide
        open={guide}
        onClose={() => {
          setGuide(false);
          pwa.snooze(10);
        }}
      />
    </>
  );
}
