'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { useToast } from '@/components/ui/toast';

/** Favoris de la cliente connectée : identifiants + bascule (invite à se connecter sinon). */
export function useWishlist() {
  const { status } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const ids = useQuery({ queryKey: ['wishlist-ids'], queryFn: () => api.get<string[]>('/account/wishlist/ids'), enabled: status === 'authenticated', staleTime: 60_000 });
  const mut = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => (on ? api.put(`/account/wishlist/${id}`) : api.del(`/account/wishlist/${id}`)),
    onMutate: async ({ id, on }) => {
      await qc.cancelQueries({ queryKey: ['wishlist-ids'] });
      const prev = qc.getQueryData<string[]>(['wishlist-ids']) ?? [];
      qc.setQueryData<string[]>(['wishlist-ids'], on ? [...prev, id] : prev.filter((x) => x !== id));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx) qc.setQueryData(['wishlist-ids'], ctx.prev);
      toast.error(e);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['account', 'wishlist'] }),
  });
  const set = new Set(ids.data ?? []);
  return {
    has: (id: string) => set.has(id),
    toggle: (id: string) => {
      if (status !== 'authenticated') {
        toast.info(t('Connectez-vous pour enregistrer vos favoris', 'Sign in to save your favourites'));
        router.push(`/connexion?next=${encodeURIComponent(pathname)}`);
        return;
      }
      mut.mutate({ id, on: !set.has(id) });
    },
  };
}
