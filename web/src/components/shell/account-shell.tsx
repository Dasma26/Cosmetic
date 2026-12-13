'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { Bell, Calendar, Globe, Handshake, Heart, Home, LogOut, MailWarning, MapPin, Menu, Package, ShieldCheck, SlidersHorizontal, User } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';
import { CartDrawer } from '@/components/site/cart-drawer';
import { cx, fullName } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { Avatar, LangSwitch, Logo, ThemeToggle } from '@/components/brand/brand';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/feedback';
import { Modal } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { NavLinks, isActive, type NavGroup, type NavItem } from './nav';
import { NotificationBell } from './notification-bell';

export function AccountShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { status, user, logout, isAdmin } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (status === 'anonymous') router.replace(`/connexion?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);

  // L'entrée « Revendeur » n'apparaît qu'aux personnes qui ont une fiche
  const { data: reseller } = useQuery({
    queryKey: ['account', 'reseller', 'me'],
    queryFn: () => api.get<{ profile: { status: string } | null }>('/account/reseller'),
    enabled: status === 'authenticated' && !isAdmin,
    retry: false,
  });
  const isReseller = !!reseller?.profile;

  const items: NavItem[] = useMemo(
    () => [
      { href: '/compte', label: t("Vue d'ensemble", 'Overview'), short: t('Accueil', 'Home'), icon: Home, exact: true },
      { href: '/compte/commandes', label: t('Mes commandes', 'My orders'), short: t('Commandes', 'Orders'), icon: Package },
      ...(isReseller ? [{ href: '/compte/revendeur', label: t('Espace revendeur', 'Reseller area'), short: t('Revendeur', 'Reseller'), icon: Handshake }] : []),
      { href: '/compte/rendez-vous', label: t('Mes rendez-vous', 'My appointments'), short: t('RDV', 'Bookings'), icon: Calendar },
      { href: '/compte/favoris', label: t('Mes favoris', 'My favourites'), short: t('Favoris', 'Favourites'), icon: Heart },
      { href: '/compte/adresses', label: t('Mes adresses', 'My addresses'), icon: MapPin },
      { href: '/compte/profil', label: t('Mon profil', 'My profile'), icon: User },
      { href: '/compte/notifications', label: t('Notifications', 'Notifications'), icon: Bell },
      { href: '/compte/preferences', label: t('Préférences', 'Preferences'), icon: SlidersHorizontal },
      { href: '/compte/securite', label: t('Sécurité & données', 'Security & data'), icon: ShieldCheck },
    ],
    [t, isReseller],
  );
  const groups: NavGroup[] = [{ items }];
  const bottom = items.slice(0, 4);

  if (status !== 'authenticated' || !user) return <PageLoader />;

  const resend = async () => {
    setResending(true);
    try {
      await api.post('/auth/resend-verification');
      toast.success(t('E-mail de vérification envoyé', 'Verification email sent'));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setResending(false);
    }
  };

  const doLogout = async () => {
    await logout();
    router.replace('/connexion');
  };

  const name = fullName(user);

  return (
    <CartProvider>
    <div className="min-h-dvh lg:grid lg:grid-cols-[288px_1fr]">
      {/* Barre latérale (ordinateur) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface/60 p-5 lg:flex">
        <Logo href="/compte" className="mb-8 px-2" />
        <Link href="/compte/profil" className="card mb-6 flex items-center gap-3 p-3 transition hover:border-primary/40">
          <Avatar name={name} />
          <div className="min-w-0">
            <p className="truncate font-medium">{name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
        </Link>
        <div className="-mr-2 flex-1 overflow-y-auto pr-2">
          <NavLinks groups={groups} id="account" />
        </div>
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <Link href="/" className="btn btn-primary w-full">
            <Globe className="h-4 w-4" />
            {t('Retour au site', 'Back to the site')}
          </Link>
          {isAdmin && (
            <Link href="/admin" className="btn btn-outline w-full">
              {t("Espace d'administration", 'Admin area')}
            </Link>
          )}
          <div className="flex items-center justify-between">
            <LangSwitch />
            <ThemeToggle />
          </div>
          <button type="button" onClick={doLogout} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-bad/10 hover:text-bad">
            <LogOut className="h-[18px] w-[18px]" />
            {t('Se déconnecter', 'Sign out')}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col pb-24 lg:pb-0">
        {/* Barre du haut */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-canvas/85 px-4 py-2.5 backdrop-blur-xl sm:px-6 lg:px-10">
          <div className="lg:hidden">
            <Logo href="/compte" compact />
          </div>
          <p className="hidden text-sm text-muted lg:block">
            {t('Bonjour', 'Hello')}, <span className="font-medium text-ink">{user.firstName ?? user.email}</span>
          </p>
          <div className="flex items-center gap-1">
            <Link href="/" className="btn btn-ghost btn-sm" aria-label={t('Retour au site', 'Back to the site')}>
              <Globe className="h-4 w-4" />
              <span className="hidden min-[400px]:inline">{t('Le site', 'Site')}</span>
            </Link>
            <div className="lg:hidden">
              <ThemeToggle />
            </div>
            <NotificationBell allHref="/compte/notifications" />
          </div>
        </header>

        {!user.emailVerifiedAt && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 bg-warn/12 px-4 py-2.5 text-sm sm:px-6 lg:px-10">
              <MailWarning className="h-4 w-4 shrink-0 text-warn" />
              <span className="flex-1">{t('Confirmez votre adresse e-mail pour sécuriser votre compte.', 'Confirm your email address to secure your account.')}</span>
              <Button size="sm" variant="outline" loading={resending} onClick={resend}>
                {t('Renvoyer le lien', 'Resend the link')}
              </Button>
            </div>
          </motion.div>
        )}

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          <AnimatePresence mode="wait">
            <motion.div key={pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Barre de navigation mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {bottom.map((item) => {
            const active = isActive(pathname, item);
            return (
              <li key={item.href}>
                <Link href={item.href} className={cx('relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium', active ? 'text-primary' : 'text-muted')}>
                  {active && <motion.span layoutId="bottom-dot" className="absolute -top-px h-0.5 w-8 rounded-full bg-primary" />}
                  <item.icon className="h-5 w-5" />
                  <span className="max-w-full truncate px-1">{item.short ?? item.label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setMenuOpen(true)} className="flex w-full flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium text-muted">
              <Menu className="h-5 w-5" />
              {t('Plus', 'More')}
            </button>
          </li>
        </ul>
      </nav>

      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title={name} description={user.email}>
        <NavLinks groups={groups} id="account-sheet" onNavigate={() => setMenuOpen(false)} />
        <div className="mt-5 space-y-3 border-t border-line pt-4">
          <Link href="/" onClick={() => setMenuOpen(false)} className="btn btn-primary w-full">
            <Globe className="h-4 w-4" />
            {t('Retour au site', 'Back to the site')}
          </Link>
          {isAdmin && (
            <Link href="/admin" className="btn btn-outline w-full">
              {t("Espace d'administration", 'Admin area')}
            </Link>
          )}
          <div className="flex items-center justify-between">
            <LangSwitch />
            <button type="button" onClick={doLogout} className="btn btn-ghost text-bad">
              <LogOut className="h-4 w-4" />
              {t('Se déconnecter', 'Sign out')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
    <CartDrawer />
    </CartProvider>
  );
}
