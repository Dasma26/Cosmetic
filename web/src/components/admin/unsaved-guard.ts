'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { useConfirm } from '@/components/ui/overlay';

/**
 * Protège un formulaire non enregistré :
 * - fermeture / rechargement de l'onglet ou lien « Retour au site » → alerte native du navigateur ;
 * - clic sur un lien interne de l'administration → confirmation « Quitter sans enregistrer ? ».
 */
export function useUnsavedGuard(dirty: boolean) {
  const { t } = useI18n();
  const confirm = useConfirm();
  const router = useRouter();
  const ref = useRef({ dirty, t, confirm, router });
  ref.current = { dirty, t, confirm, router };

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      // Lien « page complète » (ex. Retour au site) : l'alerte native du navigateur prend le relais
      if (a.dataset.fullReload !== undefined) return;
      e.preventDefault();
      e.stopPropagation();
      const { t: tr, confirm: ask, router: r } = ref.current;
      void ask({
        title: tr('Quitter sans enregistrer ?', 'Leave without saving?'),
        message: tr('Vos modifications (textes, photos, vidéos) seront perdues. Cliquez sur « Enregistrer » avant de partir pour les publier.', 'Your changes will be lost. Click “Save” before leaving to publish them.'),
        confirmLabel: tr('Quitter', 'Leave'),
        danger: true,
      }).then((ok) => {
        if (ok) r.push(url.pathname + url.search + url.hash);
      });
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);
}
