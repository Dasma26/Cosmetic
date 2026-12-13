'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Handshake, Mail, MapPin, Palmtree, Phone, Search, User, X, ChevronDown } from 'lucide-react';
import { Logo, LangSwitch, ThemeToggle } from '@/components/brand/brand';
import { Drawer } from '@/components/ui/overlay';
import { useAuth } from '@/lib/auth';
import { CartProvider } from '@/lib/cart';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSite } from '@/lib/theme';
import type { MenuItem } from '@/lib/types';
import { CartButton, CartDrawer } from './cart-drawer';
import { InstallButton, InstallPrompt } from './install-prompt';
import { NewsletterForm } from './newsletter-form';
import { SocialLinks } from './social-links';
import { useJsonLd } from './use-page-meta';
import { publicSocials } from '@/lib/socials';
import { SearchOverlay } from './search-overlay';
import { mapsUrl } from '@/lib/maps';

function useMenu(key: string, fallback: MenuItem[]): MenuItem[] {
  const site = useSite();
  const items = site?.menus?.[key];
  return Array.isArray(items) && items.length ? items : fallback;
}

function useHeaderMenu(): MenuItem[] {
  const { t } = useI18n();
  const site = useSite();
  const modules = site?.tenant.modules ?? {};
  const fallback: MenuItem[] = [
    { label: t('Accueil', 'Home'), href: '/' },
    ...(modules.shop !== false ? [{ label: t('Boutique', 'Shop'), href: '/boutique' }] : []),
    ...(modules.booking !== false ? [{ label: t('Rendez-vous', 'Appointments'), href: '/rendez-vous' }] : []),
    { label: t('À propos', 'About'), href: '/a-propos' },
    { label: t('Contact', 'Contact'), href: '/contact' },
  ];
  return useMenu('header', fallback);
}

const isCurrent = (pathname: string, href: string) => (href === '/' ? pathname === '/' : pathname === href.split('?')[0] || pathname.startsWith(`${href.split('?')[0]}/`));

function NavLink({ item, className, onClick }: { item: MenuItem; className?: string; onClick?: () => void }) {
  return item.external || /^https?:/.test(item.href) ? (
    <a href={item.href} target="_blank" rel="noopener noreferrer" className={className} onClick={onClick}>
      {item.label}
    </a>
  ) : (
    <Link href={item.href} className={className} onClick={onClick}>
      {item.label}
    </Link>
  );
}

function DesktopNav({ items }: { items: MenuItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="hidden items-center gap-1 lg:flex" aria-label="Navigation principale">
      {items.map((item) => {
        const active = isCurrent(pathname, item.href);
        return (
          <div key={item.href + item.label} className="group relative">
            <NavLink item={item} className={cx('relative inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-[0.92rem] font-medium transition-colors', active ? 'text-primary' : 'text-ink hover:text-primary')} />
            {active && <motion.span layoutId="nav-underline" className="absolute inset-x-4 -bottom-0.5 h-0.5 rounded-full bg-primary" />}
            {!!item.children?.length && (
              <div className="invisible absolute left-0 top-full z-20 min-w-48 pt-2 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                <div className="card p-1.5 shadow-xl">
                  {item.children.map((c) => (
                    <NavLink key={c.href + c.label} item={c} className="block rounded-xl px-3 py-2 text-sm transition hover:bg-soft hover:text-primary" />
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function MobileMenu({ open, onClose, items }: { open: boolean; onClose: () => void; items: MenuItem[] }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { status, isAdmin } = useAuth();
  const site = useSite();
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(onClose, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  // L'accueil figure toujours en tête du menu mobile
  const list = items.some((i) => i.href === '/') ? items : [{ label: t('Accueil', 'Home'), href: '/' }, ...items];
  return (
    <Drawer open={open} onClose={onClose} title={t('Menu', 'Menu')} width="max-w-sm">
      <nav className="-mx-1 space-y-1">
        {list.map((item, i) => (
          <motion.div key={item.href + item.label} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
            <div className="flex items-center">
              <NavLink item={item} onClick={onClose} className={cx('flex-1 rounded-2xl px-4 py-3 font-heading text-xl', isCurrent(pathname, item.href) ? 'bg-soft text-primary' : 'hover:bg-soft')} />
              {!!item.children?.length && (
                <button type="button" className="p-3" onClick={() => setExpanded(expanded === item.label ? null : item.label)} aria-label="Sous-menu">
                  <ChevronDown className={cx('h-5 w-5 transition', expanded === item.label && 'rotate-180')} />
                </button>
              )}
            </div>
            {expanded === item.label &&
              item.children?.map((c) => (
                <NavLink key={c.href + c.label} item={c} onClick={onClose} className="block rounded-xl py-2 pl-8 pr-4 text-muted hover:text-primary" />
              ))}
          </motion.div>
        ))}
      </nav>
      {site?.reseller?.enabled && (
        <Link href="/devenir-revendeur" onClick={onClose} className="mt-6 flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/8 p-4 transition hover:border-primary">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-on-primary">
            <Handshake className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block font-medium">{t('Devenir revendeur', 'Become a reseller')}</span>
            <span className="block text-xs text-muted">{t('Tarifs professionnels', 'Trade prices')}</span>
          </span>
        </Link>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <Link href={status === 'authenticated' ? (isAdmin ? '/admin' : '/compte') : '/connexion'} onClick={onClose} className="btn btn-primary flex-1">
          <User className="h-4 w-4" />
          {status === 'authenticated' ? t('Mon espace', 'My account') : t('Se connecter', 'Sign in')}
        </Link>
        <LangSwitch />
        <ThemeToggle />
      </div>
      <SocialLinks className="mt-6" size="sm" />
    </Drawer>
  );
}

function AnnouncementBar() {
  const site = useSite();
  const banner = site?.banner;
  const vacation = site?.vacation;
  const [hidden, setHidden] = useState(false);
  const { t, date } = useI18n();
  return (
    <>
      {vacation?.enabled && (
        <div className="flex items-center justify-center gap-2 bg-warn/15 px-4 py-2 text-center text-sm text-ink">
          <Palmtree className="h-4 w-4 shrink-0 text-warn" />
          <span>
            {vacation.message || t('La boutique est en vacances : les commandes sont suspendues.', 'The shop is on holiday: orders are paused.')}
            {vacation.until && <span className="ml-1 text-muted">{t(`Retour le ${date(vacation.until)}.`, `Back on ${date(vacation.until)}.`)}</span>}
          </span>
        </div>
      )}
      <AnimatePresence>
        {banner && !hidden && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden bg-primary text-on-primary">
            <div className="relative mx-auto flex max-w-7xl items-center justify-center px-10 py-1.5 text-center text-[0.75rem] sm:py-2 sm:text-[0.82rem] tracking-wide">
              {banner.link ? (
                <Link href={banner.link} className="hover:underline">
                  {banner.text}
                </Link>
              ) : (
                <span>{banner.text}</span>
              )}
              <button type="button" onClick={() => setHidden(true)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 opacity-80 hover:opacity-100" aria-label={t('Fermer', 'Close')}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** Bouton menu animé : 3 traits qui s'étirent au survol et se croisent en « X » quand le menu est ouvert */
function BurgerButton({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  const line = 'absolute left-1/2 h-[2px] -translate-x-1/2 rounded-full bg-current transition-all duration-300 ease-out';
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-expanded={open} aria-haspopup="dialog" className="group relative -ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink transition hover:bg-soft active:scale-90 lg:hidden">
      <span aria-hidden className="relative block h-4 w-5">
        <span className={cx(line, open ? 'top-[7px] w-5 rotate-45' : 'top-0 w-5')} />
        <span className={cx(line, 'top-[7px]', open ? 'w-0 opacity-0' : 'w-3.5 group-hover:w-5')} />
        <span className={cx(line, open ? 'top-[7px] w-5 -rotate-45' : 'top-[14px] w-4 group-hover:w-5')} />
      </span>
    </button>
  );
}

function Header() {
  const { t } = useI18n();
  const { status, isAdmin } = useAuth();
  const site = useSite();
  const items = useHeaderMenu();
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const shopOn = site?.tenant.modules.shop !== false;

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  return (
    <>
      <header className={cx('sticky top-0 z-40 transition-all duration-300', scrolled ? 'border-b border-line bg-canvas/85 shadow-sm backdrop-blur-lg' : 'bg-canvas')}>
        <div className={cx('relative mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 transition-all sm:px-6', scrolled ? 'h-14' : 'h-[4.25rem]')}>
          {/* Mobile : bouton menu à gauche du logo ; le logo ramène toujours à l'accueil */}
          <div className="mr-auto flex min-w-0 items-center gap-1 lg:mr-0">
            <BurgerButton open={menu} onClick={() => setMenu(true)} label={t('Ouvrir le menu', 'Open menu')} />
            <Logo compact={scrolled} />
          </div>
          <DesktopNav items={items} />
          <div className="flex items-center gap-0.5 sm:gap-1">
            <button type="button" className="btn btn-ghost btn-icon" onClick={() => setSearch(true)} aria-label={t('Rechercher', 'Search')}>
              <Search className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-1 lg:flex">
              <LangSwitch className="mr-1" />
              <ThemeToggle />
            </div>
            <Link href={status === 'authenticated' ? (isAdmin ? '/admin' : '/compte') : '/connexion'} className="btn btn-ghost btn-icon" aria-label={status === 'authenticated' ? t('Mon espace', 'My account') : t('Se connecter', 'Sign in')}>
              <User className="h-5 w-5" />
            </Link>
            {shopOn && <CartButton />}
          </div>
        </div>
      </header>
      <MobileMenu open={menu} onClose={() => setMenu(false)} items={items} />
      <SearchOverlay open={search} onClose={() => setSearch(false)} />
    </>
  );
}

function Footer() {
  const { t } = useI18n();
  const site = useSite();
  const legal = useMenu('footer-legal', []);
  const shop = site?.shop;
  const modules = site?.tenant.modules ?? {};
  // Données structurées « Organization » : relie le site à ses comptes de réseaux sociaux (SEO)
  const sameAs = useMemo(() => publicSocials(shop?.socials).filter((l) => l.key !== 'whatsapp').map((l) => l.href), [shop?.socials]);
  const orgLd = useMemo(
    () => (shop?.name ? { '@context': 'https://schema.org', '@type': 'Organization', name: shop.name, ...(sameAs.length ? { sameAs } : {}) } : null),
    [shop?.name, sameAs],
  );
  useJsonLd(orgLd);
  const links: MenuItem[] = [
    ...(modules.shop !== false ? [{ label: t('Boutique', 'Shop'), href: '/boutique' }] : []),
    ...(modules.booking !== false ? [{ label: t('Prendre rendez-vous', 'Book an appointment'), href: '/rendez-vous' }] : []),
    { label: t('Questions fréquentes', 'FAQ'), href: '/faq' },
    { label: t('Suivre ma commande', 'Track my order'), href: '/suivi' },
    { label: t('Contact', 'Contact'), href: '/contact' },
    ...(site?.reseller?.enabled ? [{ label: t('Devenir revendeur', 'Become a reseller'), href: '/devenir-revendeur' }] : []),
    ...(site?.reseller?.locator ? [{ label: t('Où nous trouver', 'Where to find us'), href: '/ou-nous-trouver' }] : []),
  ];
  const address = shop?.address && shop.address.line1 ? [shop.address.line1, `${shop.address.postalCode ?? ''} ${shop.address.city ?? ''}`.trim()].filter(Boolean).join(', ') : null;

  return (
    <footer className="mt-6 border-t border-line bg-surface sm:mt-10">
      <div className="mx-auto grid max-w-7xl gap-x-6 gap-y-5 px-4 py-6 sm:px-6 sm:py-8 md:grid-cols-[1.2fr_0.8fr_1fr_1.3fr] lg:gap-x-10">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:block">
          <Logo large />
          <p className="max-w-xs text-xs leading-snug text-muted sm:text-sm md:mt-3">{t("L'expertise du soin capillaire au service de vos cheveux.", 'Hair care expertise, devoted to your hair.')}</p>
          <div className="flex w-full flex-wrap items-center gap-3 md:mt-3">
            <SocialLinks />
            <InstallButton className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs text-muted transition hover:border-primary hover:text-primary" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 md:contents">
          <div>
            <h3 className="mb-2 font-heading text-sm font-semibold sm:text-base">{t('Explorer', 'Explore')}</h3>
            <ul className="space-y-1.5 text-[0.8rem] sm:text-sm">
              {links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-muted transition hover:text-primary">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="mb-2 font-heading text-sm font-semibold sm:text-base">{t('Nous joindre', 'Get in touch')}</h3>
            <ul className="space-y-1.5 text-[0.8rem] text-muted sm:text-sm">
              {shop?.email && (
                <li className="flex items-start gap-2">
                  <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary sm:h-4 sm:w-4" />
                  <a href={`mailto:${shop.email}`} className="break-all hover:text-primary">
                    {shop.email}
                  </a>
                </li>
              )}
              {shop?.phone && (
                <li className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary sm:h-4 sm:w-4" />
                  <a href={`tel:${shop.phone.replace(/\s/g, '')}`} className="hover:text-primary">
                    {shop.phone}
                  </a>
                </li>
              )}
              {address && (
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary sm:h-4 sm:w-4" />
                  <a href={mapsUrl(address)} target="_blank" rel="noopener noreferrer" className="hover:text-primary">
                    {address}
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>
        <div>
          <h3 className="mb-1 font-heading text-sm font-semibold sm:text-base">{t('Restez dans la boucle', 'Stay in the loop')}</h3>
          <p className="mb-2 text-xs text-muted sm:text-sm">{t('Conseils beauté, nouveautés et offres exclusives.', 'Beauty tips, new arrivals and exclusive offers.')}</p>
          <NewsletterForm compact />
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-1.5 px-4 py-3 text-[0.7rem] text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:text-xs">
          <p>
            © {new Date().getFullYear()} {shop?.name ?? 'Les Soins Dasma'}. {t('Tous droits réservés.', 'All rights reserved.')}
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {legal.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-primary">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}

/** Enveloppe de toutes les pages publiques : bandeaux, en-tête, panier, pied de page */
export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <CartProvider>
      <div className="flex min-h-dvh flex-col">
        <AnnouncementBar />
        <Header />
        {/* overflow-x-clip : aucun contenu trop large ne peut créer de défilement horizontal (et sticky reste actif) */}
        <main className="min-w-0 flex-1 overflow-x-clip">{children}</main>
        <Footer />
      </div>
      <CartDrawer />
      <InstallPrompt />
    </CartProvider>
  );
}
