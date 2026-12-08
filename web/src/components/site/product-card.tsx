'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Heart, Plus, Star } from 'lucide-react';
import { useState } from 'react';
import { useCart } from '@/lib/cart';
import { cx } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { ProductCard as Card } from '@/lib/types';
import { Badge } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { Picture } from './picture';
import { useWishlist } from './wishlist';

export function Stars({ value, size = 'h-3.5 w-3.5' }: { value: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value.toFixed(1)}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cx(size, i <= Math.round(value) ? 'fill-primary text-primary' : 'text-line')} />
      ))}
    </span>
  );
}

/** Carte produit animée : double image au survol, favoris, ajout rapide */
/** `instant` : carrousel horizontal — les cartes à moitié hors écran doivent être visibles tout de suite (sinon la 3e reste invisible) */
/** `compact` : version resserrée (accueil) — image plus basse, textes plus petits, pour voir 4 produits à la fois sur mobile */
export function ProductCardView({ product: p, index = 0, instant = false, compact = false }: { product: Card; index?: number; instant?: boolean; compact?: boolean }) {
  const { t, L, money } = useI18n();
  const toast = useToast();
  const cart = useCart();
  const wish = useWishlist();
  const [adding, setAdding] = useState(false);
  const liked = wish.has(p.id);
  const href = `/boutique/${p.slug}`;
  const badge = compact ? '!px-2 !py-0.5 !text-[0.65rem] sm:!px-2.5 sm:!text-xs' : undefined;
  const canQuickAdd = p.inStock && !!p.defaultVariantId && p.variantsCount <= 1;

  const quickAdd = async () => {
    if (!p.defaultVariantId) return;
    setAdding(true);
    try {
      await cart.add(p.defaultVariantId, 1);
      cart.openDrawer();
    } catch (e) {
      toast.error(e);
    } finally {
      setAdding(false);
    }
  };

  return (
    <motion.article
      initial={instant ? false : { opacity: 0, y: 24 }}
      whileInView={instant ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.45, delay: Math.min(index, 6) * 0.06 }}
      whileTap={{ scale: 0.985 }}
      className="card card-hover group relative flex flex-col overflow-hidden"
    >
      <Link href={href} className={cx('relative block overflow-hidden bg-soft', compact ? 'aspect-square sm:aspect-[4/5]' : 'aspect-[4/5]')} aria-label={L(p.name)}>
        <Picture image={p.image} alt={L(p.name)} fit="contain" className="absolute inset-0 transition duration-700 group-hover:scale-[1.04]" sizes="(min-width:1024px) 25vw, 50vw" />
        {p.hoverImage && <Picture image={p.hoverImage} alt="" fit="contain" className="absolute inset-0 opacity-0 transition duration-500 group-hover:opacity-100" sizes="(min-width:1024px) 25vw, 50vw" />}
        <div className="absolute left-2 top-2 flex max-w-[60%] flex-col items-start gap-1 sm:left-3 sm:top-3">
          {/* Pastilles pleines : toujours lisibles, même sur une photo claire */}
          {p.isNew && <Badge solid tone="primary" className={badge}>{t('Nouveau', 'New')}</Badge>}
          {p.badges.includes('BESTSELLER') && <Badge solid tone="success" className={badge}>{t('Best-seller', 'Best seller')}</Badge>}
          {p.badges.includes('LIMITED') && <Badge solid tone="warning" className={badge}>{t('Édition limitée', 'Limited edition')}</Badge>}
          {p.compareAtCents && p.compareAtCents > p.priceCents && <Badge solid tone="danger" className={badge}>-{Math.round((1 - p.priceCents / p.compareAtCents) * 100)} %</Badge>}
          {!p.inStock && <Badge solid tone="neutral" className={badge}>{t('Épuisé', 'Sold out')}</Badge>}
        </div>
      </Link>

      <button
        type="button"
        onClick={() => wish.toggle(p.id)}
        aria-pressed={liked}
        aria-label={liked ? t('Retirer des favoris', 'Remove from favourites') : t('Ajouter aux favoris', 'Add to favourites')}
        className="absolute right-2 top-2 grid h-8 w-8 place-items-center sm:right-3 sm:top-3 sm:h-9 sm:w-9 rounded-full bg-canvas/90 shadow backdrop-blur transition hover:scale-110"
      >
        <motion.span key={String(liked)} initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 12 }}>
          <Heart className={cx('h-[1.1rem] w-[1.1rem]', liked ? 'fill-primary text-primary' : 'text-ink')} />
        </motion.span>
      </button>

      <div className={cx('flex flex-1 flex-col gap-1 p-3 sm:gap-1.5 sm:p-4', compact && '!gap-0.5 !p-2 sm:!p-3')}>
        {p.reviewCount > 0 && !compact && (
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <Stars value={p.averageRating} />
            <span>({p.reviewCount})</span>
          </div>
        )}
        <Link href={href} className={cx('font-heading font-semibold leading-snug transition-colors hover:text-primary', compact ? 'line-clamp-2 text-[0.78rem] sm:text-[0.9rem]' : 'line-clamp-3 text-[0.88rem] sm:text-[1.02rem]')}>
          {L(p.name)}
        </Link>
        {p.subtitle && !compact && <p className="line-clamp-1 text-sm text-muted">{L(p.subtitle)}</p>}
        <div className={cx('mt-auto flex items-end justify-between gap-1.5 pt-2', compact && '!pt-1')}>
          <p className={cx('font-semibold', compact ? 'text-[0.8rem] sm:text-base' : 'text-[0.95rem] sm:text-base')}>
            {p.priceFrom && <span className="mr-1 text-xs font-normal text-muted">{t('dès', 'from')}</span>}
            {money(p.priceCents)}
            {p.compareAtCents && p.compareAtCents > p.priceCents && <span className="ml-1.5 block text-xs font-normal text-muted line-through sm:inline sm:text-sm">{money(p.compareAtCents)}</span>}
          </p>
          {canQuickAdd ? (
            <button type="button" onClick={quickAdd} disabled={adding} aria-label={t('Ajouter au panier', 'Add to cart')} className={cx('btn btn-primary btn-icon shrink-0 !p-2 sm:!p-2.5', compact && '!p-1.5')}>
              <Plus className={cx('h-4 w-4 transition-transform', adding && 'rotate-90')} />
            </button>
          ) : (
            <Link href={href} className="btn btn-outline btn-sm shrink-0">
              {p.inStock ? t('Choisir', 'Choose') : t('Voir', 'View')}
            </Link>
          )}
        </div>
        {p.lowStock && p.inStock && <p className="text-xs font-medium text-warn">{t(`Plus que ${p.stock} en stock`, `Only ${p.stock} left`)}</p>}
      </div>
    </motion.article>
  );
}
