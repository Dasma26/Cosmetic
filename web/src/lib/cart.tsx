'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage, getCartToken, setCartToken } from './api';
import { useAuth } from './auth';
import type { CartView } from './shop-types';

interface CartContext {
  cart: CartView | undefined;
  count: number;
  loading: boolean;
  /** Ouvre le tiroir panier (feedback visuel après un ajout) */
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  add: (variantId: string, quantity?: number) => Promise<{ capped: boolean; quantity: number }>;
  setQuantity: (variantId: string, quantity: number) => Promise<void>;
  remove: (variantId: string) => Promise<void>;
  applyPromo: (code: string) => Promise<void>;
  removePromo: () => Promise<void>;
  clear: () => Promise<void>;
  /** Recharge le panier depuis l'API (après connexion, paiement…) */
  refresh: () => Promise<void>;
  busy: boolean;
}

const Ctx = createContext<CartContext | null>(null);
export const CART_KEY = ['cart'] as const;

export function CartProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { status, user } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Lien « Reprendre mon panier » des e-mails de relance : /…?reprendre=JETON
  useEffect(() => {
    const url = new URL(window.location.href);
    const resume = url.searchParams.get('reprendre');
    if (resume) {
      setCartToken(resume);
      url.searchParams.delete('reprendre');
      window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash);
      qc.invalidateQueries({ queryKey: CART_KEY });
    }
  }, [qc]);

  const query = useQuery({
    queryKey: [...CART_KEY, user?.id ?? 'guest'],
    queryFn: () => api.get<CartView>('/cart'),
    enabled: status !== 'loading',
    staleTime: 15_000,
  });

  // Mémorise le jeton renvoyé par l'API (panier invité)
  useEffect(() => {
    const token = query.data?.token;
    if (token && token !== getCartToken()) setCartToken(token);
  }, [query.data?.token]);

  const put = useCallback(
    (view: CartView) => {
      if (view.token) setCartToken(view.token);
      qc.setQueryData([...CART_KEY, user?.id ?? 'guest'], view);
    },
    [qc, user?.id],
  );

  const addMut = useMutation({
    mutationFn: (v: { variantId: string; quantity: number }) => api.post<{ capped: boolean; quantity: number; cart: CartView }>('/cart/items', v),
    onSuccess: (r) => put(r.cart),
  });
  const qtyMut = useMutation({
    mutationFn: (v: { variantId: string; quantity: number }) => api.patch<CartView>(`/cart/items/${v.variantId}`, { quantity: v.quantity }),
    onSuccess: put,
  });
  const removeMut = useMutation({ mutationFn: (variantId: string) => api.del<CartView>(`/cart/items/${variantId}`), onSuccess: put });
  const promoMut = useMutation({ mutationFn: (code: string) => api.post<CartView>('/cart/promo', { code }), onSuccess: put });
  const unpromoMut = useMutation({ mutationFn: () => api.del<CartView>('/cart/promo'), onSuccess: put });
  const clearMut = useMutation({ mutationFn: () => api.del<CartView>('/cart'), onSuccess: put });

  const value = useMemo<CartContext>(
    () => ({
      cart: query.data,
      count: query.data?.itemCount ?? 0,
      loading: query.isLoading,
      drawerOpen,
      openDrawer: () => setDrawerOpen(true),
      closeDrawer: () => setDrawerOpen(false),
      add: async (variantId, quantity = 1) => {
        const r = await addMut.mutateAsync({ variantId, quantity });
        return { capped: r.capped, quantity: r.quantity };
      },
      setQuantity: async (variantId, quantity) => void (await qtyMut.mutateAsync({ variantId, quantity })),
      remove: async (variantId) => void (await removeMut.mutateAsync(variantId)),
      applyPromo: async (code) => void (await promoMut.mutateAsync(code)),
      removePromo: async () => void (await unpromoMut.mutateAsync()),
      clear: async () => void (await clearMut.mutateAsync()),
      refresh: async () => void (await query.refetch()),
      busy: addMut.isPending || qtyMut.isPending || removeMut.isPending || promoMut.isPending || unpromoMut.isPending || clearMut.isPending,
    }),
    [query, drawerOpen, addMut, qtyMut, removeMut, promoMut, unpromoMut, clearMut],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useCart doit être utilisé dans <CartProvider>');
  return ctx;
}

export { errorMessage };
