'use client';

import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, ExternalLink, Info } from 'lucide-react';
import { SocialIcon } from '@/components/brand/social-icons';
import { EditableSection } from '@/components/ui/editable-section';
import { Input } from '@/components/ui/form';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { SOCIAL_KEYS, SOCIAL_META, normalizeSocial, socialStatus, type SocialKey } from '@/lib/socials';
import { useSection, type Obj } from './settings-sections';

const TINT: Record<SocialKey, string> = {
  instagram: 'bg-gradient-to-tr from-[#f9a03f] via-[#e4405f] to-[#8a3ab9]',
  tiktok: 'bg-[#111]',
  facebook: 'bg-[#1877f2]',
  linkedin: 'bg-[#0a66c2]',
  youtube: 'bg-[#ff0000]',
  whatsapp: 'bg-[#25d366]',
};

/** Onglet « Réseaux sociaux » : liens affichés dans le pied de page, le menu mobile et la page Contact. */
export function SocialsSection({ base }: { base: Obj | undefined }) {
  const { t } = useI18n();
  const s = useSection('shop', base);
  const soc = (s.draft.socials ?? {}) as Record<string, string | null>;
  const setLink = (k: SocialKey, v: string) => s.set({ socials: { ...soc, [k]: v } });

  const save = () => {
    const out: Record<string, string | null> = {};
    for (const k of SOCIAL_KEYS) {
      if (socialStatus(k, soc[k]) === 'invalid') throw new Error(t(`${SOCIAL_META[k].label} : lien invalide, vérifiez l’adresse.`, `${SOCIAL_META[k].label}: invalid link, please check the address.`));
      out[k] = normalizeSocial(k, soc[k]);
    }
    return s.save({ socials: out });
  };

  const active = SOCIAL_KEYS.filter((k) => !!(soc[k] ?? '').trim());

  return (
    <EditableSection
      title={t('Réseaux sociaux', 'Social networks')}
      description={t('Collez l’adresse de chaque compte : un clic sur l’icône y envoie vos clientes. Laissez vide pour masquer un réseau.', 'Paste each account address: one tap on the icon sends your customers there. Leave empty to hide a network.')}
      onSave={save}
      onCancel={s.cancel}
    >
      <div className="space-y-3">
        {SOCIAL_KEYS.map((k, i) => {
          const meta = SOCIAL_META[k];
          const value = soc[k] ?? '';
          const status = socialStatus(k, value);
          const url = normalizeSocial(k, value);
          const full = url && /^https?:\/\//i.test(url) ? url : k === 'whatsapp' && url ? `https://wa.me/${url.replace(/\D/g, '')}` : null;
          return (
            <motion.div key={k} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="flex items-start gap-3 rounded-2xl border border-line p-3 sm:p-4">
              <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-white shadow-sm', TINT[k], status === 'empty' && 'opacity-45 grayscale')}>
                <SocialIcon name={k} mono className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`social-${k}`} className="text-sm font-semibold">{meta.label}</label>
                  {full && status !== 'invalid' && (
                    <a href={full} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                      {t('Tester le lien', 'Test link')} <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
                <Input id={`social-${k}`} inputMode={k === 'whatsapp' ? 'tel' : 'url'} value={value} onChange={(e) => setLink(k, e.target.value)} placeholder={meta.placeholder} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                {status === 'ok' && (
                  <p className="flex items-start gap-1.5 text-xs text-ok">
                    <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 break-all">{value.trim() !== url ? t(`Sera enregistré : ${url}`, `Will be saved as: ${url}`) : t('Lien valide', 'Valid link')}</span>
                  </p>
                )}
                {status === 'mismatch' && (
                  <p className="flex items-start gap-1.5 text-xs text-warn">
                    <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                    <span>{t(`Cette adresse ne ressemble pas à un lien ${meta.label}. Vérifiez-la avant d’enregistrer.`, `This doesn’t look like a ${meta.label} link. Please double-check it.`)}</span>
                  </p>
                )}
                {status === 'invalid' && (
                  <p className="flex items-start gap-1.5 text-xs text-bad">
                    <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                    <span>{k === 'whatsapp' ? t('Saisissez un numéro (ex. +33 6 12 34 56 78).', 'Enter a number (e.g. +33 6 12 34 56 78).') : t('Adresse invalide.', 'Invalid address.')}</span>
                  </p>
                )}
                {status === 'empty' && <p className="text-xs text-muted">{k === 'whatsapp' ? t('Numéro avec indicatif : un clic ouvre une conversation WhatsApp.', 'Number with country code: one tap opens a WhatsApp chat.') : t(`Adresse complète ou pseudo, par exemple ${meta.example}`, `Full address or username, e.g. ${meta.example}`)}</p>}
              </div>
            </motion.div>
          );
        })}

        <div className="rounded-2xl bg-soft p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted"><Info className="h-3.5 w-3.5" />{t('Aperçu sur le site', 'Preview on the site')}</p>
          {active.length ? (
            <div className="flex flex-wrap gap-2">
              {active.map((k) => (
                <span key={k} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-canvas" title={SOCIAL_META[k].label}>
                  <SocialIcon name={k} className="h-[1.15rem] w-[1.15rem]" />
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">{t('Aucun réseau renseigné : rien n’est affiché pour l’instant.', 'No network set: nothing is shown yet.')}</p>
          )}
          <p className="mt-3 text-xs text-muted">{t('Affichés dans le pied de page, le menu mobile et la page Contact, et déclarés à Google (référencement).', 'Shown in the footer, the mobile menu and the Contact page, and declared to Google (SEO).')}</p>
        </div>
      </div>
    </EditableSection>
  );
}
