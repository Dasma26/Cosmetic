'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { usePwa } from '@/lib/pwa';
import { useSite } from '@/lib/theme';
import { Modal } from '@/components/ui/overlay';

/** Étapes d'installation sur iPhone / iPad (Safari n'a pas de bouton d'installation automatique) */
function IosSteps({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const steps = [
    { icon: Share, text: t('Touchez le bouton Partager de Safari', 'Tap the Share button in Safari') },
    { icon: PlusSquare, text: t('Choisissez « Sur l’écran d’accueil »', 'Choose “Add to Home Screen”') },
    { icon: Download, text: t('Validez avec « Ajouter » : l’application apparaît sur votre écran', 'Confirm with “Add”: the app appears on your home screen') },
  ];
  return (
    <Modal open={open} onClose={onClose} title={t('Installer sur iPhone', 'Install on iPhone')}>
      <ol className="space-y-4">
        {steps.map((s, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.1 }} className="flex items-center gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/12 text-primary"><s.icon className="h-5 w-5" /></span>
            <span className="text-sm leading-snug">{s.text}</span>
          </motion.li>
        ))}
      </ol>
    </Modal>
  );
}

/** Bouton « Installer l'application » (pied de page, compte…) : visible seulement si l'installation est possible */
export function InstallButton({ className }: { className?: string }) {
  const { t } = useI18n();
  const pwa = usePwa();
  const [steps, setSteps] = useState(false);
  if (!pwa.installable) return null;
  return (
    <>
      <button
        type="button"
        className={className ?? 'inline-flex items-center gap-2 text-sm text-muted transition hover:text-primary'}
        onClick={async () => {
          const r = await pwa.install();
          if (r === 'ios') setSteps(true);
        }}
      >
        <Download className="h-4 w-4" />
        {t('Installer l’application', 'Install the app')}
      </button>
      <IosSteps open={steps} onClose={() => setSteps(false)} />
    </>
  );
}

/** Invitation flottante : apparaît après quelques secondes de visite, mémorise « plus tard » 14 jours */
export function InstallPrompt() {
  const { t } = useI18n();
  const site = useSite();
  const pwa = usePwa();
  const [ready, setReady] = useState(false);
  const [steps, setSteps] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setReady(true), 20_000);
    return () => clearTimeout(id);
  }, []);

  const show = ready && pwa.installable && !pwa.snoozed;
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
            <button type="button" aria-label={t('Plus tard', 'Not now')} onClick={pwa.snooze} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-muted transition hover:bg-soft">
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
              <button type="button" onClick={pwa.snooze} className="btn btn-outline flex-1">{t('Plus tard', 'Not now')}</button>
              <button
                type="button"
                className="btn btn-primary flex-1"
                onClick={async () => {
                  const r = await pwa.install();
                  if (r === 'ios') setSteps(true);
                  else pwa.snooze();
                }}
              >
                <Download className="h-4 w-4" />
                {t('Installer', 'Install')}
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
      <IosSteps open={steps} onClose={() => { setSteps(false); pwa.snooze(); }} />
    </>
  );
}
