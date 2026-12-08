'use client';

import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { AuthProvider } from '@/lib/auth';
import { I18nProvider } from '@/lib/i18n';
import { PwaProvider } from '@/lib/pwa';
import { ThemeProvider } from '@/lib/theme';
import { ToastProvider } from '@/components/ui/toast';
import { ConfirmProvider } from '@/components/ui/overlay';
import { Resilience } from '@/components/resilience';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            // Erreur 4xx (droits, introuvable…) : inutile d'insister. Exception : 429 « trop de requêtes », on patiente.
            retry: (count, error) => (error instanceof ApiError && error.status < 500 && error.status !== 429 ? false : count < 2),
            retryDelay: (count, error) => (error instanceof ApiError && error.status === 429 ? 4000 * (count + 1) : Math.min(1000 * 2 ** count, 8000)),
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <I18nProvider>
        <ThemeProvider>
          <PwaProvider>
            <AuthProvider>
              <ToastProvider>
                <ConfirmProvider>
                  <Resilience />
                  {children}
                </ConfirmProvider>
              </ToastProvider>
            </AuthProvider>
          </PwaProvider>
        </ThemeProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
