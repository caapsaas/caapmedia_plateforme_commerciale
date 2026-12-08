import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  drawDocumentTitleBlock,
  drawLetterhead,
  drawLetterheadFooters,
  letterheadFrom,
  type LetterheadInfo,
} from '../../common/pdf/letterhead';
import { amountInWords } from '../../crm/proformas/proforma-amount-in-words';
import { money } from '../../crm/proformas/proforma-pdf.service';
import type { InvoiceWithDetails } from './invoices.service';

const MARGIN = 48;
const FOOTER_HEIGHT = 84;
const INK = '#172033';
const MUTED = '#475569';
const COLUMNS = [
  { label: 'Désignation', x: 48, width: 235, align: 'left' },
  { label: 'Qté', x: 283, width: 46, align: 'center' },
  { label: 'P.U. net HT', x: 329, width: 108, align: 'right' },
  { label: 'Total HT', x: 437, width: 110, align: 'right' },
] as const;

export type Snapshot = Record<string, string | null | undefined>;

const clean = (value?: string | null) =>
  (value ?? '').replace(/\p{Cc}/gu, ' ').replace(/[\u2010-\u2015]/g, '-');
const percent = (rate: { mul(value: number): { toString(): string } }) =>
  `${rate.mul(100).toString()} %`;

/** Mentions légales du pied de page des factures et avoirs. */
export function fiscalFooterLines(
  subsidiary: Snapshot,
  documentNumber: string,
): string[] {
  return [
    [
      subsidiary.rccm && `RCCM : ${subsidiary.rccm}`,
      `Capital : ${money(subsidiary.shareCapital ?? 0)}`,
      subsidiary.taxCenter && `Centre des impôts : ${subsidiary.taxCenter}`,
      subsidiary.taxRegime && `Régime : ${subsidiary.taxRegime}`,
    ]
      .filter(Boolean)
      .join(' | '),
    `Banque : ${clean(subsidiary.bankName)} | Compte : ${clean(subsidiary.accountNumber)} | ${documentNumber}`,
  ];
}

@Injectable()
export class InvoicePdfService {
  render(invoice: InvoiceWithDetails): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: {
          top: MARGIN,
          left: MARGIN,
          right: MARGIN,
          bottom: FOOTER_HEIGHT,
        },
        bufferPages: true,
        info: { Title: `Facture ${invoice.invoiceNumber}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        const subsidiary = invoice.subsidiarySnapshot as Snapshot;
        const letterhead = letterheadFrom(subsidiary);
        this.drawHeader(doc, invoice, letterhead);
        this.drawItems(doc, invoice);
        this.drawTotals(doc, invoice);
        this.drawFooters(doc, invoice, subsidiary, letterhead);
        doc.end();
      } catch (error) {
        reject(error as Error);
      }
    });
  }

  private drawHeader(
    doc: PDFKit.PDFDocument,
    invoice: InvoiceWithDetails,
    letterhead: LetterheadInfo,
  ) {
    const date = (value: Date) =>
      value.toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala' });
    drawLetterhead(doc, letterhead, MARGIN);
    drawDocumentTitleBlock(
      doc,
      {
        recipientLabel: 'FACTURÉ À',
        recipientName: invoice.customerName,
        recipientLines: [
          invoice.customerCompany,
          invoice.customerAddress,
          invoice.customerNiu && `NIU : ${invoice.customerNiu}`,
          invoice.customerRccm && `RCCM : ${invoice.customerRccm}`,
        ],
        title: 'FACTURE',
        number: invoice.invoiceNumber,
        metaLines: [
          `Émise le ${date(invoice.issuedAt)}`,
          invoice.dueDate && `Échéance : ${date(invoice.dueDate)}`,
          `Commande : ${invoice.orderId}`,
        ],
      },
      MARGIN,
    );
  }

  private ensureSpace(doc: PDFKit.PDFDocument, height: number): boolean {
    if (doc.y + height <= doc.page.height - FOOTER_HEIGHT) return false;
    doc.addPage();
    return true;
  }

  private drawRow(doc: PDFKit.PDFDocument, values: string[], height: number) {
    const y = doc.y;
    COLUMNS.forEach(({ x, width, align }, index) =>
      doc.text(values[index], x + 5, y + 7, { width: width - 10, align }),
    );
    doc.y = y + height;
  }

  private drawItems(doc: PDFKit.PDFDocument, invoice: InvoiceWithDetails) {
    const drawHeading = () => {
      doc.rect(MARGIN, doc.y, doc.page.width - 2 * MARGIN, 24).fill('#eef2e0');
      doc.font('Helvetica-Bold').fontSize(9).fillColor(INK);
      this.drawRow(
        doc,
        COLUMNS.map(({ label }) => label),
        24,
      );
      doc.font('Helvetica').fontSize(9);
    };
    this.ensureSpace(doc, 60);
    drawHeading();
    for (const item of invoice.items) {
      const description = clean(item.description);
      const height =
        doc.heightOfString(description, { width: COLUMNS[0].width - 10 }) + 14;
      if (this.ensureSpace(doc, height)) drawHeading();
      this.drawRow(
        doc,
        [
          description,
          String(item.quantity),
          money(item.unitPrice),
          money(item.total),
        ],
        height,
      );
    }
  }

  private drawTotals(doc: PDFKit.PDFDocument, invoice: InvoiceWithDetails) {
    const hasAir = !invoice.airAmount.isZero();
    const hasRetainedVat = !invoice.tvaRetainedAmount.isZero();
    const rows: [label: string, value: string, isBold?: boolean][] = [
      ['Total HT', money(invoice.subtotal)],
    ];
    if (invoice.applyTax) {
      rows.push([
        `TVA (${percent(invoice.taxRate)})`,
        money(invoice.taxAmount),
      ]);
    }
    rows.push([
      invoice.applyTax ? 'Total TTC' : 'Total',
      money(invoice.totalTtc),
      true,
    ]);
    if (hasAir) {
      rows.push([
        `AIR (${percent(invoice.airRate)})`,
        `-${money(invoice.airAmount)}`,
      ]);
    }
    if (hasRetainedVat) {
      rows.push([
        `TVA retenue (${percent(invoice.tvaRetainedRate)})`,
        `-${money(invoice.tvaRetainedAmount)}`,
      ]);
    }
    if (hasAir || hasRetainedVat) {
      rows.push(['Net à payer', money(invoice.netToPay), true]);
    }

    this.ensureSpace(doc, rows.length * 20 + 80);
    doc.y += 12;
    for (const [label, value, isBold] of rows) {
      const y = doc.y;
      doc
        .font(isBold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(isBold ? 11 : 9)
        .fillColor(INK)
        .text(label, 300, y, { width: 127 })
        .text(value, 427, y, { width: 115, align: 'right' });
      doc.y = y + 20;
    }

    const width = doc.page.width - 2 * MARGIN;
    doc.font('Helvetica').fontSize(9).fillColor(MUTED);
    if (invoice.isTvaExempt && invoice.tvaExemptionReason) {
      doc.text(
        `Exonération de TVA : ${clean(invoice.tvaExemptionReason)}`,
        MARGIN,
        doc.y + 8,
        { width },
      );
    }
    doc.text(
      `Arrêtée la présente facture à la somme de : ${amountInWords(invoice.netToPay.toNumber())}.`,
      MARGIN,
      doc.y + 8,
      { width },
    );
  }

  private drawFooters(
    doc: PDFKit.PDFDocument,
    invoice: InvoiceWithDetails,
    subsidiary: Snapshot,
    letterhead: LetterheadInfo,
  ) {
    drawLetterheadFooters(doc, letterhead, MARGIN, () =>
      fiscalFooterLines(subsidiary, invoice.invoiceNumber),
    );
  }
}
