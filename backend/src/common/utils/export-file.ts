import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { DateTime } from 'luxon';
import PDFDocument from 'pdfkit';
import { toCsv } from './index';

/**
 * Exports de listes (clientes, commandes, rendez-vous, abonnées…) en CSV ou en PDF.
 *
 * Chaque service construit UN jeu de lignes (`rows`, identique à l'ancien CSV) et une description PDF
 * (`pdf`) qui choisit les colonnes utiles à l'impression : le CSV reste exhaustif, le PDF reste lisible.
 */

export type ExportFormat = 'csv' | 'pdf';

export interface PdfColumn {
  /** Clé de la colonne dans les lignes (`rows`) */
  key: string;
  /** Titre affiché dans l'en-tête du tableau */
  label: string;
  /** Largeur relative (1 = une colonne « moyenne ») */
  w?: number;
  align?: 'left' | 'right' | 'center';
  /** Mise en forme de la valeur (dates, montants, libellés…) */
  fmt?: (value: unknown, row: Record<string, unknown>) => string;
}

export interface PdfSpec {
  title: string;
  /** Lignes de contexte : filtres appliqués, période… */
  subtitle?: string;
  columns: PdfColumn[];
  /** Chiffres clés affichés au-dessus du tableau */
  summary?: { label: string; value: string }[];
  landscape?: boolean;
}

export interface ExportSpec {
  rows: Record<string, unknown>[];
  pdf: PdfSpec;
}

export const parseFormat = (value?: string): ExportFormat => (String(value ?? '').toLowerCase() === 'pdf' ? 'pdf' : 'csv');

// ─── Mises en forme réutilisables ───────────────────────────────────────────

export const eur = (v: unknown): string => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? `${n.toFixed(2).replace('.', ',')} €` : '';
};

export const frDate = (v: unknown, withTime = false, zone = 'Europe/Paris'): string => {
  if (!v) return '';
  const d = v instanceof Date ? DateTime.fromJSDate(v) : DateTime.fromISO(String(v));
  return d.isValid ? d.setZone(zone).toFormat(withTime ? 'dd/MM/yyyy HH:mm' : 'dd/MM/yyyy') : String(v);
};

/** Le PDF utilise des polices standard (WinAnsi) : on retire ce qu'elles ne savent pas dessiner. */
function clean(input: unknown): string {
  return String(input ?? '')
    .replace(/[   ]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[→➔]/g, '>')
    .replace(/[^ -ÿ€–—…•\n]/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

// ─── Rendu PDF d'un tableau ─────────────────────────────────────────────────

const INK = '#2B1E1F';
const MUTED = '#6F5B5C';
const LINE = '#E8DDDD';
const ZEBRA = '#FAF6F6';

export function renderTablePdf(spec: PdfSpec, rows: Record<string, unknown>[], opts: { shop?: string; primary?: string } = {}): Promise<Buffer> {
  const primary = opts.primary ?? '#7B1E3A';
  const landscape = spec.landscape ?? spec.columns.length > 6;
  const doc = new PDFDocument({ size: 'A4', layout: landscape ? 'landscape' : 'portrait', margin: 32, bufferPages: true, info: { Title: spec.title, Author: opts.shop ?? 'Export' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = doc.page.height - 44;

  // Largeurs de colonnes proportionnelles
  const weights = spec.columns.map((c) => c.w ?? 1);
  const totalW = weights.reduce((a, b) => a + b, 0);
  const widths = weights.map((w) => (w / totalW) * width);
  const PAD = 4;
  const FONT = landscape ? 7.6 : 8.2;

  // ── En-tête du document
  doc.rect(0, 0, doc.page.width, 6).fill(primary);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(primary).text(clean(opts.shop ?? '').toUpperCase(), left, 24, { width: width / 2, characterSpacing: 1.5 });
  doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(`Édité le ${frDate(new Date(), true)}`, left + width / 2, 24, { width: width / 2, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text(clean(spec.title), left, 40, { width });
  let y = doc.y + 2;
  if (spec.subtitle) {
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(clean(spec.subtitle), left, y, { width });
    y = doc.y + 2;
  }
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(`${rows.length} ligne${rows.length > 1 ? 's' : ''}`, left, y, { width });
  y = doc.y + 8;

  // ── Chiffres clés
  if (spec.summary?.length) {
    const gap = 8;
    const n = spec.summary.length;
    const bw = Math.min(150, (width - gap * (n - 1)) / n);
    spec.summary.forEach((s, i) => {
      const x = left + i * (bw + gap);
      doc.roundedRect(x, y, bw, 38, 6).fillAndStroke('#FFFFFF', LINE);
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(clean(s.label).toUpperCase(), x + 8, y + 7, { width: bw - 16, characterSpacing: 0.4, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(12.5).fillColor(primary).text(clean(s.value), x + 8, y + 19, { width: bw - 16, lineBreak: false });
    });
    y += 38 + 12;
  }

  // ── Tableau
  const drawHead = (top: number) => {
    doc.rect(left, top, width, 20).fill(primary);
    let x = left;
    spec.columns.forEach((c, i) => {
      doc.font('Helvetica-Bold').fontSize(FONT).fillColor('#FFFFFF').text(clean(c.label), x + PAD, top + 6.5, { width: widths[i] - PAD * 2, align: c.align ?? 'left', lineBreak: false, ellipsis: true });
      x += widths[i];
    });
    return top + 20;
  };

  y = drawHead(y);

  if (!rows.length) {
    doc.font('Helvetica-Oblique').fontSize(9.5).fillColor(MUTED).text('Aucun résultat pour ces critères.', left, y + 14, { width, align: 'center' });
  }

  const MAX_LINES = 3;
  rows.forEach((row, idx) => {
    const cells = spec.columns.map((c) => clean(c.fmt ? c.fmt(row[c.key], row) : row[c.key] instanceof Date ? frDate(row[c.key], true) : row[c.key]));
    doc.font('Helvetica').fontSize(FONT);
    const lineH = doc.currentLineHeight(true);
    const heights = cells.map((s, i) => Math.min(doc.heightOfString(s || ' ', { width: widths[i] - PAD * 2 }), lineH * MAX_LINES));
    const rowH = Math.max(...heights) + PAD * 2;

    if (y + rowH > bottom) {
      doc.addPage();
      y = drawHead(32);
    }
    if (idx % 2 === 1) doc.rect(left, y, width, rowH).fill(ZEBRA);
    let x = left;
    cells.forEach((s, i) => {
      doc.font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(FONT).fillColor(INK).text(s, x + PAD, y + PAD, { width: widths[i] - PAD * 2, height: lineH * MAX_LINES, ellipsis: true, align: spec.columns[i].align ?? 'left' });
      x += widths[i];
    });
    doc.moveTo(left, y + rowH).lineTo(left + width, y + rowH).lineWidth(0.4).strokeColor(LINE).stroke();
    y += rowH;
  });

  // ── Pied de page : numérotation
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // évite qu'écrire dans la marge ne crée une page
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED);
    doc.text(clean(opts.shop ?? ''), left, doc.page.height - 26, { width: width / 2, lineBreak: false });
    doc.text(`Page ${i - range.start + 1} / ${range.count}`, left + width / 2, doc.page.height - 26, { width: width / 2, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}

// ─── Réponse HTTP ───────────────────────────────────────────────────────────

/** Écrit l'export dans la réponse (CSV ou PDF) avec les bons en-têtes de téléchargement. */
export async function sendExport(res: Response, spec: ExportSpec, format: ExportFormat, basename: string, opts: { shop?: string; primary?: string } = {}) {
  res.set('Cache-Control', 'private, no-store');
  if (format === 'pdf') {
    const buffer = await renderTablePdf(spec.pdf, spec.rows, opts);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${basename}.pdf"` });
    return new StreamableFile(buffer);
  }
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${basename}.csv"` });
  return toCsv(spec.rows);
}
