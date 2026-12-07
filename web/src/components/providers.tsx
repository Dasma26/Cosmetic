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
            retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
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
