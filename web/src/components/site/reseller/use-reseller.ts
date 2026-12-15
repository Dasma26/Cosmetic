import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ResellerMe } from '@/lib/reseller';

/** Fiche revendeur de la personne connectée (partagée entre le menu, l'espace et les fiches produit) */
export function useResellerMe() {
  const { status, isAdmin } = useAuth();
  return useQuery({
    queryKey: ['account', 'reseller', 'me'],
    queryFn: () => api.get<ResellerMe>('/account/reseller'),
    enabled: status === 'authenticated' && !isAdmin,
    staleTime: 60_000,
    retry: false,
  });
}

/** Revendeur validé dont l'espace est ouvert (sinon null) */
export function useApprovedReseller() {
  const { data } = useResellerMe();
  return data?.profile?.status === 'APPROVED' && data.rules && data.programEnabled ? { profile: data.profile, rules: data.rules, needsTerms: !!data.needsTerms } : null;
}
