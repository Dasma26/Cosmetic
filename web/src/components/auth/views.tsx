'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { getBrowserCapabilities } from '@simplewebauthn/browser';
import { ArrowRight, CheckCircle2, Fingerprint, KeyRound, Loader2, MailCheck, ScanFace, ShieldAlert, UserRoundX, XCircle } from 'lucide-react';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { cx } from '@/lib/format';
import {
  biometricLabel,
  cancelPasskeyRequest,
  createPasskey,
  forgetRememberedLogin,
  forgetUnknownCredential,
  isPasskeyCancel,
  passkeyErrorMessage,
  passkeysSupported,
  readRememberedLogin,
  rememberLogin,
  supportsAutofill,
  type RememberedLogin,
} from '@/lib/passkey';
import { useTheme } from '@/lib/theme';
import { ADMIN_ROLES, type PublicUser } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, PASSWORD_RULE, PasswordInput, PasswordStrength, Select } from '@/components/ui/form';
import { Spinner } from '@/components/ui/feedback';
import { AuthShell } from './auth-shell';
import { useToast } from '@/components/ui/toast';
import { AppleButton } from './apple-button';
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

type Method = RememberedLogin['method'];

/** Séparateur « ou » discret */
function OrDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 text-[0.7rem] uppercase tracking-[0.16em] text-muted">
      <span className="h-px flex-1 bg-line" />
      {label}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** Google + Apple, empilés (affichés seulement si la boutique les a configurés) */
function SocialButtons({ onGoogle, onApple, onError, disabled, text }: { onGoogle: (idToken: string) => void; onApple: (idToken: string, name?: { firstName?: string; lastName?: string }) => void; onError: (m: string) => void; disabled: boolean; text: 'signin_with' | 'signup_with' }) {
  const { t } = useI18n();
  const { site } = useTheme();
  if (!site?.googleClientId && !site?.appleClientId) return null;
  return (
    <div className="space-y-3">
      <OrDivider label={t('ou', 'or')} />
      <div className="space-y-2.5">
        <GoogleButton onToken={onGoogle} disabled={disabled} text={text} />
        <AppleButton onToken={onApple} onError={onError} disabled={disabled} />
      </div>
    </div>
  );
}

/** Bouton Face ID / empreinte, animé (balayage lumineux) quand c'est la méthode habituelle */
function PasskeyButton({ onClick, loading, disabled, featured, label }: { onClick: () => void; loading: boolean; disabled?: boolean; featured: boolean; label: string }) {
  const Icon = /Face ID/.test(label) ? ScanFace : Fingerprint;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      whileTap={{ scale: 0.98 }}
      className={cx(
        'relative flex h-12 w-full items-center justify-center gap-2.5 overflow-hidden rounded-full font-medium transition disabled:opacity-60',
        featured ? 'bg-primary text-on-primary shadow-lg shadow-primary/25' : 'border border-line bg-surface text-ink hover:border-primary hover:text-primary',
      )}
    >
      {featured && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-20deg] bg-white/25 blur-sm"
          animate={{ x: ['0%', '420%'] }}
          transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 2.5, ease: 'easeInOut' }}
        />
      )}
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Icon className="h-5 w-5" />}
      {label}
    </motion.button>
  );
}

export function LoginView({ audience }: { audience: Audience }) {
  const { t, locale } = useI18n();
  const { login, loginWithGoogle, loginWithApple, loginWithPasskey, verifyTwoFactor, logout, status, user } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const isAdmin = audience === 'admin';
  const [remembered, setRemembered] = useState<RememberedLogin | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<Method | '2fa' | null>(null);
  const [passkeys, setPasskeys] = useState(false);
  const [bioLabel, setBioLabel] = useState('');
  const codeRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const [autofillKey, setAutofillKey] = useState(0);
  const pendingMethod = useRef<Method>('password');
  const busy = loading !== null;
  busyRef.current = busy;

  const destination = (admin: boolean) => (admin ? (next?.startsWith('/admin') ? next : '/admin') : next && !next.startsWith('/admin') ? next : '/compte');

  // Dernier compte utilisé sur cet appareil + capacités du téléphone (Face ID, empreinte…)
  useEffect(() => {
    const r = readRememberedLogin(audience);
    if (r) {
      setRemembered(r);
      setEmail(r.email);
    }
    setPasskeys(passkeysSupported());
    setBioLabel(biometricLabel(locale));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience]);

  // Déjà connectée : on redirige
  useEffect(() => {
    if (status === 'authenticated' && user && !busy) router.replace(destination(ADMIN_ROLES.includes(user.role)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, user]);

  useEffect(() => {
    if (challenge) codeRef.current?.focus();
  }, [challenge]);

  const finish = async (u: PublicUser, method: Method) => {
    const admin = ADMIN_ROLES.includes(u.role);
    if (isAdmin && !admin) {
      await logout();
      setError(t("Ce compte n'a pas accès à l'espace d'administration.", 'This account has no access to the admin area.'));
      setChallenge(null);
      return;
    }
    const hadPasskey = method === 'passkey' || (remembered?.email === u.email && !!remembered.hasPasskey);
    rememberLogin(audience, { email: u.email, firstName: u.firstName, method, hasPasskey: hadPasskey });
    // Connexion par mot de passe enregistré : le téléphone peut créer la clé Face ID tout seul (iOS 18+, Chrome récent)
    if (method === 'password' && !hadPasskey) {
      void autoUpgrade().then((ok) => {
        if (!ok) return;
        rememberLogin(audience, { email: u.email, firstName: u.firstName, method, hasPasskey: true });
        toast.success(t(`${biometricLabel(locale)} activé : la prochaine fois, connectez-vous sans mot de passe.`, `${biometricLabel(locale)} enabled: next time, sign in without a password.`));
      });
    }
    router.replace(destination(admin));
  };

  const fail = (err: unknown) => {
    if (isPasskeyCancel(err)) return;
    forgetUnknownCredential(err);
    setError(err instanceof ApiError ? errorMessage(err) : passkeyErrorMessage(err, t));
  };

  const run = async (method: Method, action: () => Promise<{ user: PublicUser } | { twoFactor: true; challengeToken: string } | PublicUser>) => {
    setError(null);
    setLoading(method);
    pendingMethod.current = method;
    try {
      const res = await action();
      if ('twoFactor' in res) setChallenge(res.challengeToken);
      else await finish('user' in res ? res.user : res, method);
    } catch (err) {
      fail(err);
      // La fenêtre Face ID a interrompu l'attente dans le champ e-mail : on la relance
      if (method === 'passkey') setAutofillKey((k) => k + 1);
    } finally {
      setLoading(null);
    }
  };

  // Les passkeys apparaissent aussi directement dans les suggestions du champ e-mail (sans fenêtre).
  // Le défi expire au bout de 5 min : on renouvelle discrètement l'attente toutes les 4 min.
  useEffect(() => {
    if (challenge || remembered) return;
    let stop = false;
    let timer: number | undefined;
    const listen = async () => {
      if (stop || !(await supportsAutofill())) return;
      timer = window.setTimeout(() => {
        if (busyRef.current) return; // une connexion est en cours : ne pas l'interrompre
        cancelPasskeyRequest();
        void listen();
      }, 4 * 60_000);
      try {
        const u = await loginWithPasskey(true);
        if (!stop) await finish(u, 'passkey');
      } catch (err) {
        // Attente en arrière-plan : on n'affiche que le refus d'une clé réellement choisie (API qui se réveille, etc. : silence)
        if (!stop && err instanceof ApiError && (err.status === 400 || err.status === 401)) fail(err);
      }
    };
    void listen();
    return () => {
      stop = true;
      window.clearTimeout(timer);
      cancelPasskeyRequest();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge, remembered, autofillKey]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (challenge) {
      setError(null);
      setLoading('2fa');
      try {
        await finish(await verifyTwoFactor(challenge, code.trim()), pendingMethod.current);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(null);
      }
      return;
    }
    await run('password', () => login(email.trim(), password));
  };

  const notYou = () => {
    forgetRememberedLogin(audience);
    setRemembered(null);
    setEmail('');
    setPassword('');
    setError(null);
  };

  const forgot = isAdmin ? '/admin/mot-de-passe-oublie' : '/mot-de-passe-oublie';
  const featuredPasskey = passkeys && !!remembered?.hasPasskey;
  const greeting = remembered?.firstName ? t(`Bonjour ${remembered.firstName}`, `Hello ${remembered.firstName}`) : t('Bon retour parmi nous', 'Welcome back');

  return (
    <AuthShell
      audience={audience}
      title={challenge ? t('Vérification en deux étapes', 'Two-step verification') : isAdmin ? t('Espace administration', 'Admin area') : remembered ? greeting : t('Bon retour parmi nous', 'Welcome back')}
      subtitle={challenge ? t("Saisissez le code à 6 chiffres de votre application d'authentification.", 'Enter the 6-digit code from your authenticator app.') : isAdmin ? t('Connectez-vous pour gérer la boutique.', 'Sign in to manage the shop.') : t('Suivez vos commandes et vos rendez-vous.', 'Follow your orders and appointments.')}
    >
      <div className="space-y-4">
        <FormError message={error} />

        <AnimatePresence mode="wait" initial={false}>
          {challenge ? (
            <motion.form key="2fa" onSubmit={submit} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} className="space-y-4">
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
              <Button type="submit" className="w-full" loading={loading === '2fa'} disabled={code.length !== 6} icon={ShieldAlert}>
                {t('Valider', 'Verify')}
              </Button>
              <button type="button" className="mx-auto block text-sm text-muted hover:text-primary" onClick={() => { setChallenge(null); setCode(''); setError(null); }}>
                {t('← Revenir', '← Go back')}
              </button>
            </motion.form>
          ) : (
            <motion.div key="credentials" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} className="space-y-4">
              {/* Compte reconnu : carte « C'est bien vous ? » */}
              <AnimatePresence initial={false}>
                {remembered && (
                  <motion.div
                    key="me"
                    initial={{ opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, height: 0, marginBottom: -16 }}
                    className="card-soft flex items-center gap-3 overflow-hidden rounded-2xl p-3"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary font-heading text-lg font-semibold uppercase text-on-primary">
                      {(remembered.firstName || remembered.email).charAt(0)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{remembered.firstName ?? t('Votre compte', 'Your account')}</p>
                      <p className="truncate text-xs text-muted">{remembered.email}</p>
                    </div>
                    <button type="button" onClick={notYou} className="flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-primary transition hover:bg-primary/10">
                      <UserRoundX className="h-3.5 w-3.5" />
                      {t("Ce n'est pas vous ?", 'Not you?')}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {featuredPasskey && (
                <>
                  <PasskeyButton featured label={t(`Continuer avec ${bioLabel}`, `Continue with ${bioLabel}`)} loading={loading === 'passkey'} disabled={busy} onClick={() => run('passkey', () => loginWithPasskey())} />
                  <OrDivider label={t('ou mot de passe', 'or password')} />
                </>
              )}

              <form onSubmit={submit} className="space-y-3">
                {remembered ? (
                  // Champ caché : les gestionnaires de mots de passe savent ainsi pour quel compte remplir
                  <input type="email" name="email" autoComplete="username" value={email} readOnly className="sr-only" tabIndex={-1} aria-hidden />
                ) : (
                  <Field label={t('Adresse e-mail', 'Email address')} htmlFor="email">
                    <Input id="email" name="email" type="email" inputMode="email" autoComplete="username webauthn" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@exemple.fr" />
                  </Field>
                )}
                <div>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <label className="label mb-0" htmlFor="password">
                      {t('Mot de passe', 'Password')}
                    </label>
                    <Link href={remembered ? `${forgot}?email=${encodeURIComponent(remembered.email)}` : forgot} className="text-xs font-medium text-primary hover:underline">
                      {t('Oublié ?', 'Forgot?')}
                    </Link>
                  </div>
                  <PasswordInput id="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} autoFocus={!!remembered && !featuredPasskey} />
                </div>
                <Button type="submit" className="w-full" loading={loading === 'password'} disabled={busy && loading !== 'password'} icon={KeyRound}>
                  {t('Se connecter', 'Sign in')}
                </Button>
              </form>

              {passkeys && !featuredPasskey && (
                <PasskeyButton featured={false} label={t(`Se connecter avec ${bioLabel || "une clé d'accès"}`, `Sign in with ${bioLabel || 'a passkey'}`)} loading={loading === 'passkey'} disabled={busy} onClick={() => run('passkey', () => loginWithPasskey())} />
              )}

              {!isAdmin && (
                <SocialButtons
                  text="signin_with"
                  disabled={busy}
                  onError={setError}
                  onGoogle={(idToken) => run('google', () => loginWithGoogle(idToken))}
                  onApple={(idToken, name) => run('apple', () => loginWithApple(idToken, name))}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {!isAdmin && !challenge && (
          <p className="pt-1 text-center text-sm text-muted">
            {t('Pas encore de compte ?', 'No account yet?')}{' '}
            <Link href={next ? `/inscription?next=${encodeURIComponent(next)}` : '/inscription'} className="font-medium text-primary hover:underline">
              {t('Créer mon compte', 'Create my account')}
            </Link>
          </p>
        )}
      </div>
    </AuthShell>
  );
}

/** Création silencieuse d'une passkey après une connexion par mot de passe enregistré (si le navigateur le permet) */
async function autoUpgrade(): Promise<boolean> {
  try {
    if (!passkeysSupported()) return false;
    const caps = await getBrowserCapabilities().catch(() => null);
    if (caps?.conditionalCreate !== 'supported') return false;
    await createPasskey({ auto: true });
    return true;
  } catch {
    return false;
  }
}

// ─── Inscription ────────────────────────────────────────────────────────────

export function RegisterView() {
  const { t } = useI18n();
  const { register, loginWithGoogle, loginWithApple, status, user } = useAuth();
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
      const u = await register({ email: f.email.trim(), password: f.password, firstName: f.firstName.trim(), lastName: f.lastName.trim(), civility: f.civility || undefined, phone: f.phone.trim() || undefined, marketingConsent: f.marketing });
      rememberLogin('customer', { email: u.email, firstName: u.firstName, method: 'password' });
      router.replace(next ?? '/compte?bienvenue=1');
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  const social = async (method: 'google' | 'apple', action: () => Promise<{ user: PublicUser } | { twoFactor: true; challengeToken: string }>) => {
    setError(null);
    setLoading(true);
    try {
      const res = await action();
      if ('twoFactor' in res) return router.replace(`/connexion${next ? `?next=${encodeURIComponent(next)}` : ''}`);
      rememberLogin('customer', { email: res.user.email, firstName: res.user.firstName, method });
      router.replace(ADMIN_ROLES.includes(res.user.role) ? '/admin' : (next ?? '/compte?bienvenue=1'));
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
      <div className="mt-5">
        <SocialButtons text="signup_with" disabled={loading} onError={setError} onGoogle={(idToken) => social('google', () => loginWithGoogle(idToken))} onApple={(idToken, name) => social('apple', () => loginWithApple(idToken, name))} />
      </div>
      <p className="mt-6 text-center text-sm text-muted">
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
  const params = useSearchParams();
  // Pré-rempli depuis la page de connexion (compte reconnu sur cet appareil)
  const [email, setEmail] = useState(() => params.get('email') ?? '');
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
  const reseller = params.get('reseller') === '1';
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
    <AuthShell audience={audience} title={reseller ? t('Bienvenue parmi nos revendeurs', 'Welcome, reseller') : invite ? t('Bienvenue dans l’équipe', 'Welcome to the team') : t('Nouveau mot de passe', 'New password')} subtitle={invite ? t('Choisissez votre mot de passe pour activer votre accès.', 'Choose your password to activate your access.') : t('Choisissez un mot de passe solide que vous n’utilisez nulle part ailleurs.', 'Pick a strong password you don’t use anywhere else.')}>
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
