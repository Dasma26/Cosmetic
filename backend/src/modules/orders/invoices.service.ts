import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Invoice, Order, OrderItem } from '@prisma/client';
import { DateTime } from 'luxon';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../prisma/prisma.service';
import { formatMoneyPdf, nextNumber, t } from '../../common/utils';
import { StorageService } from '../media/storage.service';
import { TenantsService } from '../tenants/tenants.service';

type OrderWithItems = Order & { items: OrderItem[] };

const STRINGS = {
  fr: {
    invoice: 'FACTURE',
    creditNote: 'AVOIR',
    number: 'N°',
    date: 'Date',
    order: 'Commande',
    billedTo: 'Facturé à',
    shipTo: 'Livré à',
    description: 'Désignation',
    qty: 'Qté',
    unit: 'Prix unit.',
    total: 'Total',
    subtotal: 'Sous-total',
    discount: 'Remise',
    shipping: 'Livraison',
    vat: 'dont TVA',
    grandTotal: 'Total TTC',
    paid: 'Payée par carte le',
    thanks: 'Merci pour votre confiance.',
    siret: 'SIRET',
    resellerDiscount: 'Prix vendeur (remise)',
    tier: 'palier',
    vatNo: 'TVA intracom.',
    pickingSlip: 'BON DE PRÉPARATION',
    sku: 'Référence',
    note: 'Note de la cliente',
    method: 'Mode de livraison',
    weight: 'Poids estimé',
  },
  en: {
    invoice: 'INVOICE',
    creditNote: 'CREDIT NOTE',
    number: 'No.',
    date: 'Date',
    order: 'Order',
    billedTo: 'Billed to',
    shipTo: 'Ship to',
    description: 'Description',
    qty: 'Qty',
    unit: 'Unit price',
    total: 'Total',
    subtotal: 'Subtotal',
    discount: 'Discount',
    shipping: 'Shipping',
    vat: 'of which VAT',
    grandTotal: 'Total incl. tax',
    paid: 'Paid by card on',
    thanks: 'Thank you for your trust.',
    siret: 'Company ID',
    resellerDiscount: 'Trade price (discount)',
    tier: 'tier',
    vatNo: 'VAT no.',
    pickingSlip: 'PICKING SLIP',
    sku: 'SKU',
    note: 'Customer note',
    method: 'Shipping method',
    weight: 'Estimated weight',
  },
} as const;

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly tenants: TenantsService,
  ) {}

  /** Facture numérotée automatiquement (séquence annuelle continue par boutique). Idempotent. */
  async ensureInvoice(order: OrderWithItems): Promise<Invoice> {
    const existing = await this.prisma.invoice.findFirst({ where: { orderId: order.id, type: 'INVOICE' } });
    if (existing) return existing;
    const settings = await this.tenants.getSettings(order.tenantId);
    const prefix = (settings.shop.invoicePrefix as string | undefined) ?? 'F';
    const invoice = await this.prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, order.tenantId, 'invoice', prefix);
      return tx.invoice.create({ data: { tenantId: order.tenantId, orderId: order.id, type: 'INVOICE', number, totalCents: order.totalCents } });
    });
    return this.storePdf(invoice, order);
  }

  /** Avoir émis lors d'un remboursement */
  async createCreditNote(order: OrderWithItems, amountCents: number): Promise<Invoice> {
    const settings = await this.tenants.getSettings(order.tenantId);
    const prefix = (settings.shop.creditNotePrefix as string | undefined) ?? 'AV';
    const credit = await this.prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, order.tenantId, 'credit-note', prefix);
      return tx.invoice.create({ data: { tenantId: order.tenantId, orderId: order.id, type: 'CREDIT_NOTE', number, totalCents: -Math.abs(amountCents) } });
    });
    return this.storePdf(credit, order);
  }

  async listForOrder(orderId: string) {
    return this.prisma.invoice.findMany({ where: { orderId }, orderBy: { issuedAt: 'asc' } });
  }

  /** Contenu PDF d'une facture (régénéré si le fichier a disparu) */
  async getPdf(tenantId: string, invoiceId: string): Promise<{ buffer: Buffer; filename: string }> {
    const invoice = await this.prisma.invoice.findFirst({ where: { id: invoiceId, tenantId }, include: { order: { include: { items: true } } } });
    if (!invoice) throw new NotFoundException('Facture introuvable');
    let buffer: Buffer | null = null;
    if (invoice.fileKey) buffer = await this.storage.get(invoice.fileKey).catch(() => null);
    if (!buffer) buffer = (await this.storePdf(invoice, invoice.order, true)).buffer;
    return { buffer, filename: `${invoice.number}.pdf` };
  }

  private async storePdf(invoice: Invoice, order: OrderWithItems, returnBuffer: true): Promise<{ buffer: Buffer }>;
  private async storePdf(invoice: Invoice, order: OrderWithItems): Promise<Invoice>;
  private async storePdf(invoice: Invoice, order: OrderWithItems, returnBuffer = false): Promise<Invoice | { buffer: Buffer }> {
    const buffer = await this.renderInvoice(invoice, order);
    const key = `${order.tenantId}/invoices/${invoice.number}.pdf`;
    await this.storage.put(key, buffer, 'application/pdf');
    const updated = await this.prisma.invoice.update({ where: { id: invoice.id }, data: { fileKey: key } });
    return returnBuffer ? { buffer } : updated;
  }

  // ─── Rendu PDF ─────────────────────────────────────────────────────────────

  async renderInvoice(invoice: Invoice, order: OrderWithItems): Promise<Buffer> {
    const settings = await this.tenants.getSettings(order.tenantId);
    const tenant = await this.tenants.getById(order.tenantId);
    const L = STRINGS[order.locale === 'en' ? 'en' : 'fr'];
    const primary = settings.theme.light.primary;
    const shop = settings.shop as Record<string, any>;
    const isCredit = invoice.type === 'CREDIT_NOTE';
    const sign = isCredit ? -1 : 1;
    const money = (c: number) => formatMoneyPdf(c * sign, order.currency, order.locale);
    const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${isCredit ? L.creditNote : L.invoice} ${invoice.number}`, Author: shop.tradeName ?? tenant.name } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

    // En-tête : logo si disponible, sinon nom de la boutique en capitales espacées
    const logo = await this.fetchLogo(settings.branding.logoUrl as string | undefined);
    if (logo) doc.image(logo, 50, 45, { height: 48 });
    else doc.font('Times-Roman').fontSize(20).fillColor(primary).text(String(shop.tradeName ?? tenant.name).toUpperCase(), 50, 50, { characterSpacing: 3 });

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#2B1E1F').text(isCredit ? L.creditNote : L.invoice, 350, 48, { width: 195, align: 'right' });
    doc.font('Helvetica').fontSize(10).fillColor('#6F5B5C');
    doc.text(`${L.number} ${invoice.number}`, 350, 72, { width: 195, align: 'right' });
    doc.text(`${L.date} : ${DateTime.fromJSDate(invoice.issuedAt).setZone(tenant.timezone).setLocale(order.locale).toLocaleString(DateTime.DATE_MED)}`, 350, 86, { width: 195, align: 'right' });
    doc.text(`${L.order} ${order.number}`, 350, 100, { width: 195, align: 'right' });

    doc.moveTo(50, 125).lineTo(545, 125).strokeColor(primary).lineWidth(1.2).stroke();

    // Vendeur / client
    const address = shop.address ?? {};
    const sellerLines = [
      shop.legalName ?? shop.tradeName ?? tenant.name,
      address.line1,
      [address.postalCode, address.city].filter(Boolean).join(' '),
      shop.email,
      shop.phone,
      shop.siret ? `${L.siret} ${shop.siret}` : null,
      shop.vatNumber ? `${L.vatNo} ${shop.vatNumber}` : null,
    ].filter(Boolean) as string[];
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#2B1E1F').text(sellerLines[0], 50, 140);
    doc.font('Helvetica').fontSize(9.5).fillColor('#6F5B5C').text(sellerLines.slice(1).join('\n'), 50, 154);

    const b = order.billingAddress as Record<string, string>;
    const pro = order.resellerInfo as { siret?: string | null; percent?: number; tierName?: Record<string, string> | null; tierPercent?: number; tierDiscountCents?: number } | null;
    doc.font('Helvetica-Bold').fontSize(9).fillColor(primary).text(L.billedTo.toUpperCase(), 330, 140);
    doc.font('Helvetica').fontSize(10).fillColor('#2B1E1F').text(
      [`${b.civility ?? ''} ${b.firstName} ${b.lastName}`.trim(), b.company, pro?.siret ? `${L.siret} ${pro.siret}` : null, b.line1, b.line2, `${b.postalCode} ${b.city}`, b.country, order.email].filter(Boolean).join('\n'),
      330,
      154,
    );

    // Lignes
    // Une adresse professionnelle complète (société, SIRET, complément) peut dépasser la hauteur habituelle
    let y = Math.max(275, doc.y + 20);
    doc.rect(50, y, 495, 22).fill(primary);
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF');
    doc.text(L.description, 58, y + 7, { width: 260 });
    doc.text(L.qty, 330, y + 7, { width: 40, align: 'right' });
    doc.text(L.unit, 375, y + 7, { width: 80, align: 'right' });
    doc.text(L.total, 460, y + 7, { width: 80, align: 'right' });
    y += 28;

    doc.font('Helvetica').fontSize(10).fillColor('#2B1E1F');
    for (const item of order.items) {
      if (y > 700) {
        doc.addPage();
        y = 60;
      }
      const label = `${t(item.name, order.locale)}${t(item.variantName, order.locale) ? ` · ${t(item.variantName, order.locale)}` : ''}`;
      doc.text(label, 58, y, { width: 260 });
      const h = doc.heightOfString(label, { width: 260 });
      doc.text(String(item.quantity), 330, y, { width: 40, align: 'right' });
      doc.text(money(item.unitPriceCents), 375, y, { width: 80, align: 'right' });
      doc.text(money(item.totalCents), 460, y, { width: 80, align: 'right' });
      y += Math.max(h, 14) + 8;
      doc.moveTo(50, y - 4).lineTo(545, y - 4).strokeColor('#EBDCD8').lineWidth(0.5).stroke();
    }

    // Totaux
    y += 10;
    const row = (label: string, value: string, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11.5 : 10).fillColor(bold ? primary : '#2B1E1F');
      doc.text(label, 330, y, { width: 120 });
      doc.text(value, 450, y, { width: 90, align: 'right' });
      y += bold ? 22 : 16;
    };
    row(L.subtotal, money(order.subtotalCents));
    if (order.discountCents) {
      const tier = pro?.tierName && pro.tierPercent ? ` + ${L.tier} ${t(pro.tierName, order.locale)} (${pro.tierPercent} %)` : '';
      const label = pro ? `${L.resellerDiscount}${tier}` : L.discount;
      row(`${label}${order.promoCode ? ` + ${order.promoCode}` : ''}`, money(-order.discountCents));
    }
    row(L.shipping, money(order.shippingCents));
    if (settings.tax.regime === 'STANDARD' && order.taxCents) row(`${L.vat} (${settings.tax.defaultRatePercent} %)`, money(order.taxCents));
    row(L.grandTotal, isCredit ? formatMoneyPdf(invoice.totalCents, order.currency, order.locale) : money(order.totalCents), true);

    y += 8;
    if (order.paidAt && !isCredit) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#6F5B5C').text(`${L.paid} ${DateTime.fromJSDate(order.paidAt).setZone(tenant.timezone).setLocale(order.locale).toLocaleString(DateTime.DATE_MED)}.`, 50, y);
      y += 16;
    }
    if (settings.tax.regime === 'FRANCHISE' && settings.tax.franchiseMention) {
      doc.font('Helvetica-Oblique').fontSize(9).fillColor('#6F5B5C').text(String(settings.tax.franchiseMention), 50, y, { width: 495 });
    }

    doc.font('Helvetica').fontSize(9).fillColor('#6F5B5C').text(L.thanks, 50, 780, { width: 495, align: 'center' });
    doc.end();
    return done;
  }

  /** Bon de préparation imprimable (adresse, articles à prélever, consignes) */
  async renderPickingSlip(order: OrderWithItems): Promise<Buffer> {
    const settings = await this.tenants.getSettings(order.tenantId);
    const tenant = await this.tenants.getById(order.tenantId);
    const L = STRINGS[order.locale === 'en' ? 'en' : 'fr'];
    const primary = settings.theme.light.primary;
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

    doc.font('Helvetica-Bold').fontSize(18).fillColor(primary).text(L.pickingSlip, 50, 50);
    doc.font('Helvetica').fontSize(11).fillColor('#2B1E1F').text(`${L.order} ${order.number}`, 50, 76);
    doc.fontSize(9.5).fillColor('#6F5B5C').text(DateTime.fromJSDate(order.createdAt).setZone(tenant.timezone).setLocale(order.locale).toLocaleString(DateTime.DATETIME_MED), 50, 92);

    const s = order.shippingAddress as Record<string, string>;
    doc.font('Helvetica-Bold').fontSize(9).fillColor(primary).text(L.shipTo.toUpperCase(), 50, 125);
    doc.font('Helvetica').fontSize(12).fillColor('#2B1E1F').text(
      [`${s.firstName} ${s.lastName}`, s.company, s.line1, s.line2, `${s.postalCode} ${s.city}`, s.country, s.phone].filter(Boolean).join('\n'),
      50,
      140,
    );
    let y = 255;
    if (s.instructions) {
      doc.font('Helvetica-Oblique').fontSize(10).fillColor('#6F5B5C').text(`“${s.instructions}”`, 50, y, { width: 495 });
      y += 28;
    }
    doc.font('Helvetica').fontSize(10).fillColor('#2B1E1F');
    doc.text(`${L.method} : ${order.shippingMethodName ?? '—'}   ·   ${L.weight} : ${(order.totalWeightGrams / 1000).toFixed(2)} kg`, 50, y);
    y += 30;

    doc.rect(50, y, 495, 22).fill(primary);
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF');
    doc.text(L.description, 85, y + 7, { width: 280 });
    doc.text(L.sku, 370, y + 7, { width: 100 });
    doc.text(L.qty, 480, y + 7, { width: 58, align: 'right' });
    y += 30;
    doc.font('Helvetica').fontSize(11).fillColor('#2B1E1F');
    for (const item of order.items) {
      doc.rect(58, y - 1, 11, 11).strokeColor('#6F5B5C').lineWidth(0.8).stroke();
      const label = `${t(item.name, 'fr')}${t(item.variantName, 'fr') ? ` · ${t(item.variantName, 'fr')}` : ''}`;
      doc.text(label, 85, y, { width: 280 });
      const h = doc.heightOfString(label, { width: 280 });
      doc.text(item.sku, 370, y, { width: 100 });
      doc.font('Helvetica-Bold').text(String(item.quantity), 480, y, { width: 58, align: 'right' }).font('Helvetica');
      y += Math.max(h, 14) + 10;
    }
    if (order.customerNote) {
      y += 10;
      doc.font('Helvetica-Bold').fontSize(9).fillColor(primary).text(L.note.toUpperCase(), 50, y);
      doc.font('Helvetica').fontSize(10.5).fillColor('#2B1E1F').text(order.customerNote, 50, y + 14, { width: 495 });
    }
    doc.end();
    return done;
  }

  private async fetchLogo(url?: string): Promise<Buffer | null> {
    if (!url) return null;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      // pdfkit n'accepte que PNG/JPEG : conversion si le logo est en WebP/SVG
      const sharp = (await import('sharp')).default;
      return await sharp(buf).png().toBuffer();
    } catch (e) {
      this.logger.debug(`Logo indisponible pour la facture : ${(e as Error).message}`);
      return null;
    }
  }
}
