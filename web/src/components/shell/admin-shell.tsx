'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Building2, CalendarDays, ClipboardList, Command, FileText, Gauge, Globe, Handshake, Image as ImageIcon, LogOut, Mail, Megaphone, MessageSquare, Menu, Package, Palette, Percent, Search, Settings, ShieldAlert, ShoppingBag, ShoppingCart, Sparkles, Star, Tags, Truck, UserCog, Users, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cx, fullName } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { Avatar, LangSwitch, Logo, ThemeToggle } from '@/components/brand/brand';
import { PageLoader } from '@/components/ui/feedback';
import { InstallButton } from '@/components/site/install-prompt';
import { NavLinks, type NavGroup, type NavItem } from './nav';
import { ResellerAlertBar } from '@/components/admin/reseller-alert';
import { NotificationBell } from './notification-bell';

interface ToProcess {
  ordersToShip: number;
  returnRequests: number;
  appointmentsToApprove: number;
  appointmentsToClose?: number;
  reviewsToModerate: number;
  unreadMessages: number;
  resellerRequests?: number;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { status, user, logout, can, isAdmin, isSuperAdmin } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    if (status === 'anonymous') router.replace(`/admin/connexion?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);

  useEffect(() => setMenuOpen(false), [pathname]);

  // Raccourci Ctrl/Cmd + K : navigation rapide
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const staffOk = !!user && ['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(user.role);
  const { data: todo } = useQuery({
    queryKey: ['admin', 'to-process'],
    queryFn: () => api.get<ToProcess>('/admin/dashboard/to-process'),
    enabled: staffOk && can('orders'),
    refetchInterval: 60_000,
    retry: false,
  });

  // Pastille sur l'icône de l'application installée : nombre de choses à traiter
  const badgeTotal = todo ? todo.ordersToShip + todo.returnRequests + todo.appointmentsToApprove + todo.reviewsToModerate + todo.unreadMessages + (todo.resellerRequests ?? 0) : 0;
  useEffect(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!todo) return;
    if (badgeTotal > 0) nav.setAppBadge?.(badgeTotal).catch(() => undefined);
    else nav.clearAppBadge?.().catch(() => undefined);
  }, [todo, badgeTotal]);

  const allGroups: NavGroup[] = useMemo(
    () => [
      { items: [{ href: '/admin', label: t('Tableau de bord', 'Dashboard'), icon: Gauge, exact: true, perm: 'reports' }] },
      {
        title: t('Boutique', 'Shop'),
        items: [
          { href: '/admin/commandes', label: t('Commandes', 'Orders'), icon: ShoppingBag, perm: 'orders', badge: todo?.ordersToShip },
          { href: '/admin/produits', label: t('Produits', 'Products'), icon: Package, perm: 'catalog' },
          { href: '/admin/categories', label: t('Catégories', 'Categories'), icon: Tags, perm: 'catalog' },
          { href: '/admin/mediatheque', label: t('Studio photo', 'Photo studio'), icon: ImageIcon, perm: 'catalog' },
          { href: '/admin/avis', label: t('Avis clientes', 'Reviews'), icon: Star, perm: 'catalog', badge: todo?.reviewsToModerate },
        ],
      },
      {
        title: t('Rendez-vous', 'Appointments'),
        items: [
          { href: '/admin/agenda', label: t('Agenda', 'Agenda'), icon: CalendarDays, perm: 'agenda', badge: todo?.appointmentsToApprove },
          { href: '/admin/rendez-vous', label: t('Historique & suivi', 'History & tracking'), icon: ClipboardList, perm: 'agenda', badge: todo?.appointmentsToClose },
          { href: '/admin/prestations', label: t('Prestations', 'Services'), icon: Sparkles, perm: 'agenda' },
        ],
      },
      {
        title: t('Relation clientes', 'Customers'),
        items: [
          { href: '/admin/clientes', label: t('Clientes', 'Customers'), icon: Users, perm: 'customers' },
          { href: '/admin/revendeurs', label: t('Revendeurs', 'Resellers'), icon: Handshake, perm: 'customers', badge: todo?.resellerRequests },
          { href: '/admin/messages', label: t('Messages', 'Messages'), icon: MessageSquare, perm: 'customers', badge: todo?.unreadMessages },
          { href: '/admin/newsletter', label: t('Newsletter', 'Newsletter'), icon: Megaphone, perm: 'marketing' },
          { href: '/admin/paniers', label: t('Paniers abandonnés', 'Abandoned carts'), icon: ShoppingCart, perm: 'marketing' },
          { href: '/admin/promotions', label: t('Codes promo', 'Promo codes'), icon: Percent, perm: 'marketing' },
        ],
      },
      {
        title: t('Site et livraison', 'Site and delivery'),
        items: [
          { href: '/admin/contenu', label: t('Contenu du site', 'Site content'), icon: FileText, perm: 'content' },
          { href: '/admin/livraison', label: t('Livraison', 'Delivery'), icon: Truck, perm: 'shipping' },
        ],
      },
      {
        title: t('Configuration', 'Configuration'),
        items: [
          { href: '/admin/emails', label: t('E-mails', 'Emails'), icon: Mail, perm: 'settings' },
          { href: '/admin/reglages', label: t('Réglages', 'Settings'), icon: Settings, perm: 'settings' },
          { href: '/admin/equipe', label: t('Équipe', 'Team'), icon: UserCog, adminOnly: true },
          { href: '/admin/plateforme', label: t('Plateforme', 'Platform'), icon: Building2, superOnly: true },
        ],
      },
    ],
    [t, todo],
  );

  const allowed = (item: NavItem) => {
    if (item.superOnly) return isSuperAdmin;
    if (item.adminOnly) return isAdmin && user?.role !== 'STAFF';
    return !item.perm || can(item.perm);
  };

  const groups = useMemo(() => allGroups.map((g) => ({ ...g, items: g.items.filter(allowed) })).filter((g) => g.items.length), // eslint-disable-next-line react-hooks/exhaustive-deps
    [allGroups, user]);
  const flat = useMemo(() => allGroups.flatMap((g) => g.items), [allGroups]);

  if (status !== 'authenticated' || !user) return <PageLoader />;

  if (!isAdmin) {
    return (
      <main className="grid min-h-dvh place-items-center px-4">
        <div className="card-soft max-w-md p-10 text-center">
          <ShieldAlert className="mx-auto mb-3 h-12 w-12 text-bad" />
          <h1 className="text-2xl font-semibold">{t('Accès réservé', 'Restricted access')}</h1>
          <p className="mt-2 text-muted">{t("Ce compte n'a pas accès à l'espace d'administration.", 'This account has no access to the admin area.')}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link href="/compte" className="btn btn-primary">
              {t('Mon espace', 'My account')}
            </Link>
            <button type="button" className="btn btn-outline" onClick={() => logout().then(() => router.replace('/admin/connexion'))}>
              {t('Changer de compte', 'Switch account')}
            </button>
          </div>
        </div>
      </main>
    );
  }

  // Droit nécessaire pour la page courante (plus long préfixe de menu qui correspond)
  const current = [...flat].sort((a, b) => b.href.length - a.href.length).find((i) => (i.exact ? pathname === i.href : pathname === i.href || pathname.startsWith(`${i.href}/`)));
  const forbidden = current ? !allowed(current) : false;
  const name = fullName(user);

  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-2 pb-5">
        <Logo href="/admin" />
      </div>
      <button type="button" onClick={() => { setPaletteOpen(true); onNavigate?.(); }} className="mb-5 flex items-center gap-2 rounded-2xl border border-line bg-canvas px-3.5 py-2.5 text-sm text-muted transition hover:border-primary/50">
        <Search className="h-4 w-4" />
        <span className="flex-1 text-left">{t('Aller à…', 'Jump to…')}</span>
        <kbd className="hidden items-center gap-0.5 rounded-md border border-line px-1.5 py-0.5 text-[10px] sm:flex">
          <Command className="h-2.5 w-2.5" />K
        </kbd>
      </button>
      <div className="-mr-2 flex-1 overflow-y-auto pr-2">
        <NavLinks groups={groups} id="admin" onNavigate={onNavigate} />
      </div>
      <div className="mt-4 space-y-3 border-t border-line pt-4">
        {/* Chargement complet : l'administration et le site sont deux applications, on repart toujours de la dernière version du site */}
        <a href="/" data-full-reload onClick={onNavigate} className="btn btn-primary w-full">
          <Globe className="h-4 w-4" />
          {t('Retour au site', 'Back to the site')}
        </a>
        <Link href="/admin/profil" onClick={onNavigate} className="flex items-center gap-3 rounded-2xl p-2 transition hover:bg-soft/70">
          <Avatar name={name} className="h-9 w-9 text-xs" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{name}</span>
            <span className="block truncate text-xs text-muted">{user.role === 'STAFF' ? t('Collaboratrice', 'Staff') : user.role === 'SUPER_ADMIN' ? 'Super admin' : 'Admin'}</span>
          </span>
        </Link>
        <InstallButton className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line px-3 py-2 text-xs text-muted transition hover:border-primary hover:text-primary" />
        <div className="flex items-center justify-between">
          <LangSwitch />
          <ThemeToggle />
          <button type="button" onClick={() => logout().then(() => router.replace('/admin/connexion'))} className="btn btn-ghost btn-icon text-muted hover:text-bad" aria-label={t('Se déconnecter', 'Sign out')}>
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="sticky top-0 hidden h-dvh border-r border-line bg-surface/60 p-5 lg:block">{sidebar()}</aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-canvas/85 px-4 py-2.5 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setMenuOpen(true)} className="btn btn-ghost btn-icon lg:hidden" aria-label="Menu">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <Logo href="/admin" compact />
            </div>
            <p className="hidden items-center gap-2 text-sm text-muted lg:flex">
              <Palette className="h-4 w-4" />
              {t("Espace d'administration", 'Admin area')}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setPaletteOpen(true)} className="btn btn-ghost btn-icon lg:hidden" aria-label={t('Rechercher', 'Search')}>
              <Search className="h-5 w-5" />
            </button>
            <a href="/" data-full-reload className="btn btn-ghost btn-sm" aria-label={t('Retour au site', 'Back to the site')}>
              <Globe className="h-4 w-4" />
              <span className="hidden min-[400px]:inline">{t('Voir le site', 'View site')}</span>
            </a>
            <div className="lg:hidden">
              <ThemeToggle />
            </div>
            <NotificationBell allHref="/admin/notifications" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {forbidden ? (
            <div className="card-soft mx-auto mt-10 max-w-md p-10 text-center">
              <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-warn" />
              <h1 className="text-xl font-semibold">{t("Vous n'avez pas accès à cette section", "You don't have access to this section")}</h1>
              <p className="mt-2 text-sm text-muted">{t("Demandez à l'administratrice de vous accorder ce droit.", 'Ask the administrator to grant you this permission.')}</p>
            </div>
          ) : (
            <>
            {can('customers') && pathname !== '/admin' && !pathname.startsWith('/admin/revendeurs') && <ResellerAlertBar count={todo?.resellerRequests ?? 0} />}
            <AnimatePresence mode="wait">
              <motion.div key={pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
                {children}
              </motion.div>
            </AnimatePresence>
            </>
          )}
        </main>
      </div>

      {/* Menu mobile */}
      <AnimatePresence>
        {menuOpen && (
          <div className="fixed inset-0 z-[70] lg:hidden">
            <motion.div className="absolute inset-0 bg-ink/45 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenuOpen(false)} />
            <motion.aside className="absolute inset-y-0 left-0 w-[86%] max-w-sm bg-surface p-5 shadow-2xl" initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 360, damping: 38 }}>
              <button type="button" onClick={() => setMenuOpen(false)} className="btn btn-ghost btn-icon absolute right-3 top-3" aria-label="Fermer">
                <X className="h-5 w-5" />
              </button>
              {sidebar(() => setMenuOpen(false))}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} items={groups.flatMap((g) => g.items)} />
    </div>
  );
}

function CommandPalette({ open, onClose, items }: { open: boolean; onClose: () => void; items: NavItem[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [index, setIndex] = useState(0);
  const results = items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase()));

  useEffect(() => {
    if (open) {
      setQ('');
      setIndex(0);
    }
  }, [open]);
  useEffect(() => setIndex(0), [q]);

  const go = (item?: NavItem) => {
    if (!item) return;
    onClose();
    router.push(item.href);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-start justify-center p-4 pt-[12vh]">
          <motion.div className="absolute inset-0 bg-ink/45 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div initial={{ opacity: 0, y: -16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -16 }} className="card relative w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="h-4 w-4 text-muted" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('Aller à une page…', 'Go to a page…')}
                className="w-full bg-transparent py-4 text-sm outline-none"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setIndex((i) => Math.min(i + 1, results.length - 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setIndex((i) => Math.max(i - 1, 0));
                  } else if (e.key === 'Enter') go(results[index]);
                  else if (e.key === 'Escape') onClose();
                }}
              />
            </div>
            <ul className="max-h-80 overflow-y-auto p-2">
              {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{t('Aucun résultat', 'No results')}</li>}
              {results.map((item, i) => (
                <li key={item.href}>
                  <button type="button" onMouseEnter={() => setIndex(i)} onClick={() => go(item)} className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm', i === index ? 'bg-primary/12 text-primary' : 'hover:bg-soft/60')}>
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
