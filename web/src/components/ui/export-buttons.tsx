'use client';

import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { downloadFile, errorMessage } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Button } from './button';
import { useToast } from './toast';

/**
 * Boutons d'export côte à côte : CSV (tableur) et PDF (impression, partage).
 * Le serveur choisit le format avec `?format=pdf` ; les filtres en cours sont transmis tels quels.
 */
export function ExportButtons({ path, filename, query, className }: { path: string; filename: string; query?: Record<string, unknown>; className?: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState<'csv' | 'pdf' | null>(null);

  const run = async (format: 'csv' | 'pdf') => {
    if (busy) return;
    setBusy(format);
    try {
      await downloadFile(path, `${filename}.${format}`, { ...query, ...(format === 'pdf' ? { format: 'pdf' } : {}) });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={className ?? 'flex items-center gap-2'}>
      <Button variant="outline" size="sm" icon={Download} loading={busy === 'csv'} disabled={!!busy} onClick={() => run('csv')} aria-label={t('Exporter en CSV', 'Export as CSV')}>
        CSV
      </Button>
      <Button variant="outline" size="sm" icon={FileText} loading={busy === 'pdf'} disabled={!!busy} onClick={() => run('pdf')} aria-label={t('Exporter en PDF', 'Export as PDF')}>
        PDF
      </Button>
    </div>
  );
}
