import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  drawDocumentTitleBlock,
  drawLetterhead,
  drawLetterheadFooters,
  letterheadFrom,
  type LetterheadInfo,
} from '../../common/pdf/letterhead';
import {
  fiscalFooterLines,
  type Snapshot,
} from '../invoices/invoice-pdf.service';
import { amountInWords } from '../../crm/proformas/proforma-amount-in-words';
import { money } from '../../crm/proformas/proforma-pdf.service';
import type { CreditNoteWithDetails } from './credit-notes.service';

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

const clean = (value?: string | null) =>
  (value ?? '').replace(/\p{Cc}/gu, ' ').replace(/[\u2010-\u2015]/g, '-');

const SETTLEMENT_LABELS: Record<string, string> = {
  REDUCE_RECEIVABLE: 'Imputation sur créance client',
  CUSTOMER_CREDIT: 'Avoir porté au crédit client',
  REFUND: 'Remboursement trésorerie',
};

@Injectable()
export class CreditNotePdfService {
  render(note: CreditNoteWithDetails): Promise<Buffer> {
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
        info: { Title: `Avoir ${note.creditNoteNumber}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        const subsidiary = note.invoice.subsidiarySnapshot as Snapshot;
        const letterhead = letterheadFrom(subsidiary);
        this.drawHeader(doc, note, letterhead);
        this.drawItems(doc, note);
        this.drawTotals(doc, note);
        this.drawFooters(doc, note, subsidiary, letterhead);
        doc.end();
      } catch (error) {
        reject(error as Error);
      }
    });
  }

  private drawHeader(
    doc: PDFKit.PDFDocument,
    note: CreditNoteWithDetails,
    letterhead: LetterheadInfo,
  ) {
    const date = (value: Date) =>
      value.toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala' });
    drawLetterhead(doc, letterhead, MARGIN);
    drawDocumentTitleBlock(
      doc,
      {
        recipientLabel: 'CLIENT',
        recipientName: note.invoice.customerName,
        recipientLines: [
          note.invoice.customerCompany,
          note.invoice.customerAddress,
          note.invoice.customerNiu && `NIU : ${note.invoice.customerNiu}`,
          note.invoice.customerRccm && `RCCM : ${note.invoice.customerRccm}`,
        ],
        title: "FACTURE D'AVOIR",
        number: note.creditNoteNumber,
        metaLines: [
          `Date : ${date(note.approvedAt ?? note.createdAt)}`,
          `Facture d'origine : ${note.invoice.invoiceNumber}`,
          `Commande : ${note.orderId}`,
          `Statut : ${note.status === 'ISSUED' ? 'Validé' : note.status}`,
        ],
      },
      MARGIN,
    );

    const width = doc.page.width - 2 * MARGIN;
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(INK)
      .text(`Motif : ${clean(note.reason)}`, MARGIN, doc.y, { width });
    doc
      .font('Helvetica')
      .fillColor(MUTED)
      .text(
        `Mode de règlement : ${SETTLEMENT_LABELS[note.settlementMode] ?? note.settlementMode}`,
        MARGIN,
        doc.y + 3,
        { width },
      );
    doc.y += 14;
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

  private drawItems(doc: PDFKit.PDFDocument, note: CreditNoteWithDetails) {
    const drawHeading = () => {
      doc.rect(MARGIN, doc.y, doc.page.width - 2 * MARGIN, 24).fill('#fee2e2');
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
    for (const item of note.items) {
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

  private drawTotals(doc: PDFKit.PDFDocument, note: CreditNoteWithDetails) {
    const netCredit = note.totalCredit
      .sub(note.airAmount)
      .sub(note.tvaRetainedAmount);
    const rows: [label: string, value: string, isBold?: boolean][] = [
      ['Total HT avoir', money(note.subtotal)],
    ];
    if (!note.taxAmount.isZero()) {
      rows.push(['TVA déduite', money(note.taxAmount)]);
    }
    rows.push(['Total Avoir TTC', money(note.totalCredit), true]);
    if (!note.airAmount.isZero()) {
      rows.push(['AIR régularisé', `-${money(note.airAmount)}`]);
    }
    if (!note.tvaRetainedAmount.isZero()) {
      rows.push([
        'TVA retenue régularisée',
        `-${money(note.tvaRetainedAmount)}`,
      ]);
    }
    if (!note.airAmount.isZero() || !note.tvaRetainedAmount.isZero()) {
      rows.push(['Net à déduire / rembourser', money(netCredit), true]);
    }

    this.ensureSpace(doc, rows.length * 20 + 70);
    doc.y += 12;
    for (const [label, value, isBold] of rows) {
      const y = doc.y;
      doc
        .font(isBold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(isBold ? 11 : 9)
        .fillColor(INK)
        .text(label, 290, y, { width: 137 })
        .text(value, 427, y, { width: 115, align: 'right' });
      doc.y = y + 20;
    }

    const width = doc.page.width - 2 * MARGIN;
    doc.font('Helvetica').fontSize(9).fillColor(MUTED);
    doc.text(
      `Arrêtée la présente facture d’avoir à la somme de : ${amountInWords(netCredit.toNumber())}.`,
      MARGIN,
      doc.y + 8,
      { width },
    );
  }

  private drawFooters(
    doc: PDFKit.PDFDocument,
    note: CreditNoteWithDetails,
    subsidiary: Snapshot,
    letterhead: LetterheadInfo,
  ) {
    drawLetterheadFooters(doc, letterhead, MARGIN, () =>
      fiscalFooterLines(subsidiary, note.creditNoteNumber),
    );
  }
}
