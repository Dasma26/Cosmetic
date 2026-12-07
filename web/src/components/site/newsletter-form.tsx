'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Send } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { cx } from '@/lib/format';

/** Inscription à la newsletter (double opt-in : un e-mail de confirmation est envoyé) */
export function NewsletterForm({ className, tone = 'light', compact = false }: { className?: string; tone?: 'light' | 'primary'; compact?: boolean }) {
  const { t, locale } = useI18n();
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setState('loading');
    try {
      await api.post('/site/newsletter', { email: email.trim(), locale, website });
      setState('done');
    } catch (err) {
      setError(errorMessage(err));
      setState('idle');
    }
  };

  return (
    <div className={className}>
      <AnimatePresence mode="wait" initial={false}>
        {state === 'done' ? (
          <motion.div key="ok" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className={cx('flex items-start gap-3 rounded-2xl p-4 text-sm', tone === 'primary' ? 'bg-white/15' : 'bg-soft')}>
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <p>{t('Merci ! Consultez votre boîte mail pour confirmer votre inscription.', 'Thank you! Check your inbox to confirm your subscription.')}</p>
          </motion.div>
        ) : (
          <motion.form key="form" onSubmit={submit} exit={{ opacity: 0 }} className="flex gap-2">
            {/* Champ piège pour les robots */}
            <input type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" aria-hidden />
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('Votre adresse e-mail', 'Your email address')} aria-label={t('Adresse e-mail', 'Email address')} className={cx('input min-w-0 flex-1', compact && '!py-2 text-sm')} />
            <button type="submit" disabled={state === 'loading'} className={cx('btn shrink-0', compact && '!px-3 !py-2 text-sm', tone === 'primary' ? 'bg-canvas text-primary hover:opacity-90' : 'btn-primary')}>
              <Send className="h-4 w-4" />
              <span className={cx(compact && 'hidden min-[380px]:inline')}>{t("S'inscrire", 'Subscribe')}</span>
            </button>
          </motion.form>
        )}
      </AnimatePresence>
      {error && <p className="mt-2 text-sm text-bad">{error}</p>}
      <p className={cx('mt-1 text-[0.65rem] sm:mt-2 sm:text-xs', tone === 'primary' ? 'opacity-80' : 'text-muted')}>{t('Désinscription possible à tout moment.', 'Unsubscribe at any time.')}</p>
    </div>
  );
}
