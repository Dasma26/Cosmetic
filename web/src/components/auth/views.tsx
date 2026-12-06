'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, KeyRound, MailCheck, ShieldAlert, XCircle } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { ADMIN_ROLES } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, PASSWORD_RULE, PasswordInput, PasswordStrength, Select } from '@/components/ui/form';
import { Spinner } from '@/components/ui/feedback';
import { AuthShell } from './auth-shell';
import { GoogleButton } from './google-button';

type Audience = 'customer' | 'admin';

/** Redirection interne uniquement (évite les redirections ouvertes) */
function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

function FormError({ message }: { message: string | null }) {
  return (
    <AnimatePresence>
      {message && (
        <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-2xl border border-bad/30 bg-bad/10 px-4 py-3 text-sm text-bad" role="alert">
          {message}
        </motion.p>
      )}
    </AnimatePresence>
  );
}

// ─── Connexion ──────────────────────────────────────────────────────────────

export function LoginView({ audience }: { audience: Audience }) {
  const { t } = useI18n();
  const { login, loginWithGoogle, verifyTwoFactor, logout, status, user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  const destination = (isAdmin: boolean) => (isAdmin ? (next?.startsWith('/admin') ? next : '/admin') : next && !next.startsWith('/admin') ? next : '/compte');

  // Déjà connectée : on redirige
  useEffect(() => {
    if (status === 'authenticated' && user && !loading) router.replace(destination(ADMIN_ROLES.includes(user.role)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, user]);

  useEffect(() => {
    if (challenge) codeRef.current?.focus();
  }, [challenge]);

  const finish = async (role: string) => {
    const isAdmin = ADMIN_ROLES.includes(role as never);
    if (audience === 'admin' && !isAdmin) {
      await logout();
      setError(t("Ce compte n'a pas accès à l'espace d'administration.", 'This account has no access to the admin area.'));
      setChallenge(null);
      return;
    }
    router.replace(destination(isAdmin));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (challenge) {
        const u = await verifyTwoFactor(challenge, code.trim());
        await finish(u.role);
      } else {
        const res = await login(email.trim(), password);
        if ('twoFactor' in res) setChallenge(res.challengeToken);
        else await finish(res.user.role);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const google = async (idToken: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await loginWithGoogle(idToken);
      if ('twoFactor' in res) setChallenge(res.challengeToken);
      else await finish(res.user.role);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const isAdmin = audience === 'admin';
  const forgot = isAdmin ? '/admin/mot-de-passe-oublie' : '/mot-de-passe-oublie';

  return (
    <AuthShell
      audience={audience}
      title={challenge ? t('Vérification en deux étapes', 'Two-step verification') : isAdmin ? t('Espace administration', 'Admin area') : t('Bon retour parmi nous', 'Welcome back')}
      subtitle={challenge ? t("Saisissez le code à 6 chiffres de votre application d'authentification.", 'Enter the 6-digit code from your authenticator app.') : isAdmin ? t('Connectez-vous pour gérer la boutique.', 'Sign in to manage the shop.') : t('Connectez-vous pour suivre vos commandes et vos rendez-vous.', 'Sign in to follow your orders and appointments.')}
    >
      <form onSubmit={submit} className="space-y-4">
        <FormError message={error} />
        <AnimatePresence mode="wait" initial={false}>
          {challenge ? (
            <motion.div key="2fa" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} className="space-y-4">
              <Field label={t('Code de sécurité', 'Security code')} htmlFor="code">
                <input
                  id="code"
                  ref={codeRef}
                  className="input text-center font-mono text-2xl tracking-[0.5em]"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="······"
                />
              </Field>
              <Button type="submit" className="w-full" loading={loading} disabled={code.length !== 6} icon={ShieldAlert}>
                {t('Valider', 'Verify')}
              </Button>
              <button type="button" className="mx-auto block text-sm text-muted hover:text-primary" onClick={() => { setChallenge(null); setCode(''); setError(null); }}>
                {t('← Revenir', '← Go back')}
              </button>
            </motion.div>
          ) : (
            <motion.div key="credentials" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} className="space-y-4">
              <Field label={t('Adresse e-mail', 'Email address')} htmlFor="email">
                <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@exemple.fr" />
              </Field>
              <Field label={t('Mot de passe', 'Password')} htmlFor="password">
                <PasswordInput id="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              <div className="flex justify-end">
                <Link href={forgot} className="text-sm text-primary hover:underline">
                  {t('Mot de passe oublié ?', 'Forgot your password?')}
                </Link>
              </div>
              <Button type="submit" className="w-full" loading={loading} icon={KeyRound}>
                {t('Se connecter', 'Sign in')}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </form>
      {!isAdmin && !challenge && (
        <div className="mt-6">
          <GoogleButton onToken={google} disabled={loading} text="signin_with" />
        </div>
      )}
      {!isAdmin && !challenge && (
        <p className="mt-8 text-center text-sm text-muted">
          {t('Pas encore de compte ?', 'No account yet?')}{' '}
          <Link href={next ? `/inscription?next=${encodeURIComponent(next)}` : '/inscription'} className="font-medium text-primary hover:underline">
            {t('Créer mon compte', 'Create my account')}
          </Link>
        </p>
      )}
    </AuthShell>
  );
}

// ─── Inscription ────────────────────────────────────────────────────────────

export function RegisterView() {
  const { t } = useI18n();
  const { register, loginWithGoogle, status, user } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [f, setF] = useState({ civility: '', firstName: '', lastName: '', email: '', phone: '', password: '', confirm: '', marketing: false, terms: false });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  useEffect(() => {
    if (status === 'authenticated' && user && !loading) router.replace(ADMIN_ROLES.includes(user.role) ? '/admin' : (next ?? '/compte'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, user]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!PASSWORD_RULE.test(f.password)) return setError(t('Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.', 'The password needs at least 8 characters, one uppercase, one lowercase and one digit.'));
    if (f.password !== f.confirm) return setError(t('Les deux mots de passe ne correspondent pas.', 'The two passwords do not match.'));
    if (!f.terms) return setError(t("Veuillez accepter les conditions d'utilisation.", 'Please accept the terms of use.'));
    setLoading(true);
    try {
      await register({ email: f.email.trim(), password: f.password, firstName: f.firstName.trim(), lastName: f.lastName.trim(), civility: f.civility || undefined, phone: f.phone.trim() || undefined, marketingConsent: f.marketing });
      router.replace(next ?? '/compte?bienvenue=1');
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  const google = async (idToken: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await loginWithGoogle(idToken);
      if ('twoFactor' in res) router.replace(`/connexion${next ? `?next=${encodeURIComponent(next)}` : ''}`);
      else router.replace(ADMIN_ROLES.includes(res.user.role) ? '/admin' : (next ?? '/compte?bienvenue=1'));
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  return (
    <AuthShell title={t('Créer mon compte', 'Create my account')} subtitle={t('Un compte pour suivre vos commandes, réserver et retrouver vos favoris.', 'One account to track orders, book and keep your favourites.')}>
      <form onSubmit={submit} className="space-y-4">
        <FormError message={error} />
        <div className="grid grid-cols-[110px_1fr] gap-3">
          <Field label={t('Civilité', 'Title')}>
            <Select value={f.civility} onChange={(e) => set('civility', e.target.value)}>
              <option value="">—</option>
              <option value="Mme">Mme</option>
              <option value="M.">M.</option>
              <option value="Mx">Mx</option>
            </Select>
          </Field>
          <Field label={t('Prénom', 'First name')} required>
            <Input required autoComplete="given-name" value={f.firstName} onChange={(e) => set('firstName', e.target.value)} />
          </Field>
        </div>
        <Field label={t('Nom', 'Last name')} required>
          <Input required autoComplete="family-name" value={f.lastName} onChange={(e) => set('lastName', e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Adresse e-mail', 'Email address')} required>
            <Input type="email" required autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
          </Field>
          <Field label={t('Téléphone', 'Phone')}>
            <Input type="tel" autoComplete="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+33 6 00 00 00 00" />
          </Field>
        </div>
        <Field label={t('Mot de passe', 'Password')} required>
          <PasswordInput required autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} />
          {f.password && <PasswordStrength value={f.password} />}
        </Field>
        <Field label={t('Confirmer le mot de passe', 'Confirm password')} required error={f.confirm && f.confirm !== f.password ? t('Les mots de passe ne correspondent pas', 'Passwords do not match') : undefined}>
          <PasswordInput required autoComplete="new-password" value={f.confirm} onChange={(e) => set('confirm', e.target.value)} />
        </Field>
        <div className="space-y-3 pt-1">
          <Checkbox checked={f.terms} onChange={(v) => set('terms', v)} label={t("J'accepte les conditions générales et la politique de confidentialité.", 'I accept the terms and the privacy policy.')} />
          <Checkbox checked={f.marketing} onChange={(v) => set('marketing', v)} label={t('Je souhaite recevoir les nouveautés et offres de la boutique (facultatif).', 'I would like to receive news and offers (optional).')} />
        </div>
        <Button type="submit" className="w-full" loading={loading} icon={ArrowRight}>
          {t('Créer mon compte', 'Create my account')}
        </Button>
      </form>
      <div className="mt-6">
        <GoogleButton onToken={google} disabled={loading} text="signup_with" />
      </div>
      <p className="mt-8 text-center text-sm text-muted">
        {t('Déjà un compte ?', 'Already have an account?')}{' '}
        <Link href={next ? `/connexion?next=${encodeURIComponent(next)}` : '/connexion'} className="font-medium text-primary hover:underline">
          {t('Me connecter', 'Sign in')}
        </Link>
      </p>
    </AuthShell>
  );
}

// ─── Mot de passe oublié ────────────────────────────────────────────────────

export function ForgotPasswordView({ audience }: { audience: Audience }) {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const back = audience === 'admin' ? '/admin/connexion' : '/connexion';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell audience={audience} title={t('Mot de passe oublié', 'Forgot password')} subtitle={t('Nous vous envoyons un lien pour en choisir un nouveau.', "We'll email you a link to choose a new one.")}>
      {sent ? (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="card-soft p-6 text-center">
          <MailCheck className="mx-auto mb-3 h-10 w-10 text-primary" />
          <p className="font-medium">{t('Vérifiez votre boîte e-mail', 'Check your inbox')}</p>
          <p className="mt-1 text-sm text-muted">{t("Si un compte existe pour cette adresse, un lien de réinitialisation vient d'être envoyé. Il est valable une heure.", 'If an account exists for this address, a reset link has just been sent. It is valid for one hour.')}</p>
          <Link href={back} className="btn btn-outline mt-5">
            {t('Retour à la connexion', 'Back to sign in')}
          </Link>
        </motion.div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <FormError message={error} />
          <Field label={t('Adresse e-mail', 'Email address')}>
            <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" loading={loading} icon={MailCheck}>
            {t('Envoyer le lien', 'Send the link')}
          </Button>
          <Link href={back} className="block text-center text-sm text-muted hover:text-primary">
            {t('← Retour à la connexion', '← Back to sign in')}
          </Link>
        </form>
      )}
    </AuthShell>
  );
}

// ─── Nouveau mot de passe (réinitialisation ou invitation) ──────────────────

export function ResetPasswordView({ audience }: { audience: Audience }) {
  const { t } = useI18n();
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const invite = params.get('invite') === '1';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const login = audience === 'admin' ? '/admin/connexion' : '/connexion';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!PASSWORD_RULE.test(password)) return setError(t('Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.', 'The password needs at least 8 characters, one uppercase, one lowercase and one digit.'));
    if (password !== confirm) return setError(t('Les deux mots de passe ne correspondent pas.', 'The two passwords do not match.'));
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell audience={audience} title={invite ? t('Bienvenue dans l’équipe', 'Welcome to the team') : t('Nouveau mot de passe', 'New password')} subtitle={invite ? t('Choisissez votre mot de passe pour activer votre accès.', 'Choose your password to activate your access.') : t('Choisissez un mot de passe solide que vous n’utilisez nulle part ailleurs.', 'Pick a strong password you don’t use anywhere else.')}>
      {!token ? (
        <FormError message={t('Lien invalide ou incomplet. Demandez un nouveau lien.', 'Invalid or incomplete link. Please request a new one.')} />
      ) : done ? (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="card-soft p-6 text-center">
          <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-ok" />
          <p className="font-medium">{t('Mot de passe enregistré', 'Password saved')}</p>
          <p className="mt-1 text-sm text-muted">{t('Vous pouvez maintenant vous connecter.', 'You can now sign in.')}</p>
          <Link href={login} className="btn btn-primary mt-5">
            {t('Me connecter', 'Sign in')}
          </Link>
        </motion.div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <FormError message={error} />
          <Field label={t('Nouveau mot de passe', 'New password')}>
            <PasswordInput required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            {password && <PasswordStrength value={password} />}
          </Field>
          <Field label={t('Confirmer', 'Confirm')} error={confirm && confirm !== password ? t('Les mots de passe ne correspondent pas', 'Passwords do not match') : undefined}>
            <PasswordInput required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" loading={loading} icon={KeyRound}>
            {t('Enregistrer', 'Save')}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

// ─── Vérification de l'e-mail ───────────────────────────────────────────────

export function VerifyEmailView() {
  const { t } = useI18n();
  const params = useSearchParams();
  const token = params.get('token');
  const { reload, status } = useAuth();
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    if (!token) {
      setState('error');
      setMessage(t('Lien invalide.', 'Invalid link.'));
      return;
    }
    api
      .post('/auth/verify-email', { token })
      .then(() => {
        setState('ok');
        reload();
      })
      .catch((e) => {
        setState('error');
        setMessage(errorMessage(e));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <AuthShell title={t('Vérification de votre e-mail', 'Email verification')}>
      <div className="card-soft p-8 text-center">
        {state === 'loading' && <Spinner className="mx-auto h-8 w-8" />}
        {state === 'ok' && (
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
            <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-ok" />
            <p className="text-lg font-medium">{t('Adresse e-mail confirmée', 'Email address confirmed')}</p>
            <p className="mt-1 text-sm text-muted">{t('Merci ! Votre compte est pleinement activé.', 'Thank you! Your account is fully activated.')}</p>
            <Link href={status === 'authenticated' ? '/compte' : '/connexion'} className="btn btn-primary mt-5">
              {status === 'authenticated' ? t('Aller à mon compte', 'Go to my account') : t('Me connecter', 'Sign in')}
            </Link>
          </motion.div>
        )}
        {state === 'error' && (
          <>
            <XCircle className="mx-auto mb-3 h-12 w-12 text-bad" />
            <p className="text-lg font-medium">{t('Lien expiré ou invalide', 'Link expired or invalid')}</p>
            <p className="mt-1 text-sm text-muted">{message}</p>
            <Link href="/compte" className="btn btn-outline mt-5">
              {t('Demander un nouveau lien depuis mon compte', 'Request a new link from my account')}
            </Link>
          </>
        )}
      </div>
    </AuthShell>
  );
}
