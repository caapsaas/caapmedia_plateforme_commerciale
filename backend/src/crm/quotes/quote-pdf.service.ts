import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import {
  LETTERHEAD_COLORS,
  LETTERHEAD_FOOTER_SPACE,
  cleanPdfText,
  drawDocumentTitleBlock,
  drawLetterhead,
  drawLetterheadFooters,
  letterheadFrom,
} from '../../common/pdf/letterhead';
import { money } from '../proformas/proforma-pdf.service';
import { QUOTE_DETAIL_INCLUDE } from './quotes.service';

export type QuoteForDocument = Prisma.QuoteGetPayload<{
  include: typeof QUOTE_DETAIL_INCLUDE & { subsidiary: true };
}>;

const MARGIN = 48;
const ROW_HEIGHT = 20;
// Colonnes : poste, quantité, tarif, montant (largeurs relatives).
const COLUMNS = [0.46, 0.16, 0.18, 0.2];

export function quoteFilename(quote: { quoteNumber: string }, ext: string) {
  return `devis_${quote.quoteNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.${ext}`;
}

const number = (value: Prisma.Decimal | number) =>
  Number(value)
    .toLocaleString('fr-FR', { maximumFractionDigits: 4 })
    .replace(/[\u00a0\u202f]/g, ' ');

/** Quantité affichée d'une ligne, avec son unité (rame, heure, plaque…). */
export function lineQuantityLabel(
  line: QuoteForDocument['costLines'][number],
): string {
  if (line.hours) return `${number(line.hours)} h`;
  const unit = line.packagingUnit?.unit.name ?? line.unitLabel ?? '';
  const times = line.multiplier.gt(1) ? ` × ${number(line.multiplier)}` : '';
  return `${number(line.quantity)}${times} ${unit}`.trim();
}

/** Fiche de devis interne : postes, coûts, marge et prix. */
@Injectable()
export class QuotePdfService {
  render(quote: QuoteForDocument): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: {
          top: MARGIN,
          left: MARGIN,
          right: MARGIN,
          bottom: LETTERHEAD_FOOTER_SPACE,
        },
        bufferPages: true,
        info: { Title: `Devis ${quote.quoteNumber}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        const letterhead = letterheadFrom(quote.subsidiary);
        drawLetterhead(doc, letterhead, MARGIN);
        drawDocumentTitleBlock(
          doc,
          {
            recipientLabel: 'CLIENT',
            recipientName: quote.clientName,
            recipientLines: [
              quote.clientCompany,
              quote.clientEmail,
              quote.clientPhone,
            ],
            title: 'DEVIS',
            number: quote.quoteNumber,
            metaLines: [
              `Établi le ${quote.createdAt.toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala' })}`,
              `Par ${quote.createdBy.userName}`,
            ],
          },
          MARGIN,
        );
        this.drawService(doc, quote);
        this.drawLines(doc, quote);
        this.drawTotals(doc, quote);
        drawLetterheadFooters(doc, letterhead, MARGIN, () => [
          'Document interne : coûts et marge confidentiels.',
        ]);
        doc.end();
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private drawService(doc: PDFKit.PDFDocument, quote: QuoteForDocument) {
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor(LETTERHEAD_COLORS.ink)
      .text(cleanPdfText(quote.serviceItem.name), MARGIN, doc.y);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor(LETTERHEAD_COLORS.muted)
      .text(`Quantité : ${number(quote.quantity)}`);
    if (quote.notes) doc.text(cleanPdfText(quote.notes));
    doc.moveDown(0.8);
  }

  private drawLines(doc: PDFKit.PDFDocument, quote: QuoteForDocument) {
    const width = doc.page.width - 2 * MARGIN;
    const row = (cells: string[], bold = false) => {
      if (doc.y + ROW_HEIGHT > doc.page.height - LETTERHEAD_FOOTER_SPACE) {
        doc.addPage();
      }
      const y = doc.y;
      let x = MARGIN;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
      cells.forEach((cell, index) => {
        const cellWidth = width * COLUMNS[index];
        doc
          .fillColor(LETTERHEAD_COLORS.ink)
          .text(cleanPdfText(cell), x + 6, y + 5, {
            width: cellWidth - 12,
            align: index === 0 ? 'left' : 'right',
            lineBreak: false,
            ellipsis: true,
          });
        x += cellWidth;
      });
      doc
        .moveTo(MARGIN, y + ROW_HEIGHT)
        .lineTo(MARGIN + width, y + ROW_HEIGHT)
        .lineWidth(0.5)
        .strokeColor('#e2e8f0')
        .stroke();
      doc.x = MARGIN;
      doc.y = y + ROW_HEIGHT;
    };
    doc.rect(MARGIN, doc.y, width, ROW_HEIGHT).fill('#eef3e1');
    row(['Poste de coût', 'Quantité', 'Tarif', 'Montant'], true);
    for (const line of quote.costLines) {
      row([
        line.label,
        lineQuantityLabel(line),
        money(line.rate),
        money(line.amount),
      ]);
    }
    doc.moveDown(1);
  }

  private drawTotals(doc: PDFKit.PDFDocument, quote: QuoteForDocument) {
    const rows: [string, string, boolean?][] = [
      ['Coût total', money(quote.totalCost)],
      ['Coût unitaire', money(quote.unitCost)],
      ['Marge appliquée', `${number(quote.marginPercent)} %`],
      ['Prix unitaire HT', money(quote.unitPriceHt)],
      ['Prix unitaire TTC', money(quote.unitPriceTtc), true],
      ['Total HT', money(quote.totalHt)],
      [`TVA (${number(quote.taxRate)} %)`, money(quote.taxAmount)],
      ['Total TTC', money(quote.totalTtc), true],
      ['Marge réelle après arrondi', `${number(quote.realMarginPercent)} %`],
    ];
    const labelX = doc.page.width / 2;
    const width = doc.page.width - MARGIN - labelX;
    if (doc.y + rows.length * 16 > doc.page.height - LETTERHEAD_FOOTER_SPACE) {
      doc.addPage();
    }
    for (const [label, value, bold] of rows) {
      const y = doc.y;
      doc
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(bold ? 11 : 9.5)
        .fillColor(LETTERHEAD_COLORS.ink)
        .text(label, labelX, y, { width: width / 2 })
        .text(value, labelX + width / 2, y, {
          width: width / 2,
          align: 'right',
        });
      doc.y = y + 16;
    }
  }
}
