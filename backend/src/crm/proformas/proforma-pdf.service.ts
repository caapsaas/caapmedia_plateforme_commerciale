import { Injectable } from '@nestjs/common';
import { InstallmentTrigger, Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { join } from 'node:path';
import { amountInWords } from './proforma-amount-in-words';
import { getNetToPay } from '../../ecommerce/taxes/withholdings';
import {
  drawDocumentTitleBlock,
  drawLetterhead,
  drawLetterheadFooters,
  letterheadFrom,
} from '../../common/pdf/letterhead';

/** Tout ce que le PDF imprime : lignes, en-tête de filiale, échéancier. */
export const PROFORMA_DOCUMENT_INCLUDE = {
  items: { orderBy: { id: 'asc' }, include: { product: true } },
  subsidiary: true,
  installments: { orderBy: { order: 'asc' } },
} satisfies Prisma.ProformaInclude;

export type DeliveryProforma = Prisma.ProformaGetPayload<{
  include: typeof PROFORMA_DOCUMENT_INCLUDE;
}>;

type PrintedInstallment = DeliveryProforma['installments'][number];

const dateFr = (value: Date) =>
  value.toLocaleDateString('fr-FR', { timeZone: 'Africa/Douala' });

/** Libellé imprimé de l'échéance : quand elle devient exigible. */
export function installmentWhen(row: PrintedInstallment): string {
  switch (row.trigger) {
    case InstallmentTrigger.ON_ORDER:
      return 'À la commande';
    case InstallmentTrigger.ON_DELIVERY:
      return 'À la livraison';
    case InstallmentTrigger.DAYS_AFTER_DELIVERY:
      return `${row.days ?? 0} jours après livraison`;
    case InstallmentTrigger.ON_DATE:
      return row.dueDate ? `Le ${dateFr(row.dueDate)}` : 'À date convenue';
  }
}

export function proformaFilename(number: string): string {
  return `proforma_${number.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}.pdf`;
}
export function money(value: Prisma.Decimal | number | string): string {
  return `${Number(value)
    .toLocaleString('fr-FR', { maximumFractionDigits: 2 })
    .replace(/[\u00a0\u202f]/g, ' ')} FCFA`;
}
const clean = (value: string | null | undefined) =>
  (value || '').replace(/\p{Cc}/gu, ' ').replace(/[\u2010-\u2015]/g, '-');

@Injectable()
export class ProformaPdfService {
  render(quote: DeliveryProforma): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 48,
        bufferPages: true,
        info: {
          Title: `Facture proforma ${quote.proformaNumber}`,
          Author: 'CaapMedia',
        },
      });
      const logo = join(__dirname, 'assets', 'CaapMedia.png');
      const decoratePage = () => {
        const { x, y } = doc;
        doc.page.margins.bottom = 80;
        doc.save().opacity(0.025);
        doc.image(
          logo,
          (doc.page.width - 168) / 2,
          (doc.page.height - 168) / 2,
          { fit: [168, 168] },
        );
        doc.restore();
        doc.x = x;
        doc.y = y;
      };
      doc.on('pageAdded', decoratePage);
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      try {
        decoratePage();
        const width = doc.page.width - 96;
        const ensure = (height: number) => {
          if (doc.y + height > doc.page.height - 80) doc.addPage();
        };
        const date = dateFr;
        const right = 48 + width;
        const letterhead = letterheadFrom(quote.subsidiary);
        drawLetterhead(doc, letterhead, 48);
        drawDocumentTitleBlock(
          doc,
          {
            recipientLabel: 'DESTINATAIRE',
            recipientName: quote.clientName,
            recipientLines: [
              quote.clientCompany,
              quote.clientEmail,
              quote.clientPhone,
            ],
            title: 'FACTURE PROFORMA',
            number: quote.proformaNumber,
            metaLines: [
              `Émise le ${date(quote.createdAt)}`,
              `Valable jusqu’au ${date(quote.validityDate)}`,
            ],
          },
          48,
        );

        const xs = [48, 303, 347, 447];
        const widths = [255, 44, 100, width - 399];
        const heading = () => {
          ensure(34);
          const y = doc.y;
          doc.rect(48, y, width, 26).fill('#eef2e0');
          doc.font('Helvetica-Bold').fontSize(9).fillColor('#172033');
          ['Désignation', 'Qté', 'Prix unitaire TTC', 'Total TTC'].forEach(
            (label, i) =>
              doc.text(label, xs[i] + 6, y + 8, {
                width: widths[i] - 12,
                align: i > 1 ? 'right' : i === 1 ? 'center' : 'left',
              }),
          );
          doc.y = y + 34;
        };
        heading();
        for (const item of quote.items) {
          doc.font('Helvetica').fontSize(10);
          const name = clean(item.product.name);
          const height = Math.max(
            28,
            doc.heightOfString(name, { width: widths[0] - 12 }) + 10,
          );
          if (doc.y + height > doc.page.height - 80) {
            doc.addPage();
            heading();
          }
          const y = doc.y;
          const grossLine = Number(item.unitPrice) * item.quantity;
          const rawDiscount = Number(item.discount ?? 0);
          const discountAmt =
            item.discountType === 'PERCENT'
              ? (grossLine * rawDiscount) / 100
              : rawDiscount;
          const netLine = Math.max(
            0,
            grossLine - discountAmt + Number(item.assemblyPrice ?? 0),
          );
          [
            name,
            String(item.quantity),
            money(item.unitPrice),
            money(netLine),
          ].forEach((value, i) => {
            doc
              .font('Helvetica')
              .fontSize(i > 1 ? 9 : 10)
              .fillColor('#334155')
              .text(value, xs[i] + 6, y, {
                width: widths[i] - 12,
                align: i > 1 ? 'right' : i === 1 ? 'center' : 'left',
              });
          });
          doc.y = y + height;
          const metaParts: string[] = [];
          if (discountAmt > 0) {
            metaParts.push(
              item.discountType === 'PERCENT'
                ? `Remise : -${rawDiscount}% (-${money(discountAmt)})`
                : `Remise : -${money(discountAmt)}`,
            );
          }
          if (Number(item.assemblyPrice ?? 0) > 0) {
            metaParts.push(
              `Montage/Finition : +${money(item.assemblyPrice ?? 0)}`,
            );
          }
          if (item.description) metaParts.push(clean(item.description));
          if (metaParts.length > 0) {
            doc
              .fontSize(9)
              .fillColor('#64748b')
              .text(metaParts.join(' · '), 54, doc.y, {
                width: width - 12,
                lineGap: 2,
              });
            doc.moveDown(0.5);
          }
          doc
            .moveTo(48, doc.y)
            .lineTo(48 + width, doc.y)
            .lineWidth(0.5)
            .strokeColor('#e2e8f0')
            .stroke();
          doc.y += 12;
        }
        ensure(130);
        doc.y += 8;
        const summaryRows: Array<readonly [string, string, boolean]> = [
          ['Sous-total HT', money(quote.subtotal), false],
        ];
        if (Number(quote.globalDiscount ?? 0) > 0) {
          summaryRows.push([
            quote.globalDiscountType === 'PERCENT'
              ? `Remise globale (${quote.globalDiscount.toString()} %)`
              : 'Remise globale',
            quote.globalDiscountType === 'PERCENT'
              ? `-${quote.globalDiscount.toString()} %`
              : `-${money(quote.globalDiscount)}`,
            false,
          ]);
        }
        if (quote.applyTax) {
          summaryRows.push([
            `TVA incluse (${quote.taxRate.toString()} %)`,
            money(quote.taxAmount),
            false,
          ]);
        }
        summaryRows.push([
          quote.applyTax ? 'TOTAL TTC' : 'TOTAL NET',
          money(quote.totalAmount),
          true,
        ]);
        if (quote.applyAir) {
          summaryRows.push([
            `AIR (${quote.airRate.mul(100).toString()} %)`,
            `-${money(quote.airAmount)}`,
            false,
          ]);
        }
        if (quote.applyVatWithholding) {
          summaryRows.push([
            `TVA retenue à la source (${quote.vatWithholdingRate.mul(100).toString()} %)`,
            `-${money(quote.vatWithheldAmount)}`,
            false,
          ]);
        }
        const netToPay = getNetToPay(quote);
        if (quote.applyAir || quote.applyVatWithholding) {
          summaryRows.push(['NET À PAYER', money(netToPay), true]);
        }
        for (const [label, value, bold] of summaryRows) {
          const y = doc.y;
          doc
            .font(bold ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(bold ? 12 : 10)
            .fillColor('#172033');
          if (bold)
            doc
              .moveTo(270, y - 5)
              .lineTo(right, y - 5)
              .lineWidth(1)
              .strokeColor('#cbd5e1')
              .stroke();
          doc.text(label, 270, y, { width: 125 });
          doc.text(value, 395, y, { width: width - 347, align: 'right' });
          doc.y = y + (bold ? 28 : 22);
        }
        const conditions = [
          ['Délai de livraison', quote.deliveryTerms],
          ['Mode de règlement', quote.paymentTerms],
          ['Validité de l’offre', `jusqu’au ${date(quote.validityDate)}`],
        ].filter((row): row is [string, string] => Boolean(row[1]));
        const sectionTitle = (title: string) => {
          ensure(40);
          doc
            .font('Helvetica-Bold')
            .fontSize(9)
            .fillColor('#64748b')
            .text(title, 48, doc.y + 6, { width });
          doc.y += 4;
        };
        sectionTitle('CONDITIONS COMMERCIALES');
        for (const [label, value] of conditions) {
          ensure(16);
          const y = doc.y;
          doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155');
          doc.text(`${label} :`, 48, y, { width: 130 });
          doc.font('Helvetica').text(clean(value), 182, y, { width: width - 134 });
          doc.y = Math.max(doc.y, y + 14);
        }
        if (quote.installments.length) {
          sectionTitle('ÉCHÉANCIER DE PAIEMENT');
          const cols = [48, 228, 398, 448];
          const colWidths = [176, 166, 46, width - 400];
          const row = (cells: string[], bold = false) => {
            ensure(18);
            const y = doc.y;
            doc
              .font(bold ? 'Helvetica-Bold' : 'Helvetica')
              .fontSize(9)
              .fillColor('#172033');
            cells.forEach((cell, i) =>
              doc.text(cell, cols[i] + 4, y + 4, {
                width: colWidths[i] - 8,
                align: i > 1 ? 'right' : 'left',
              }),
            );
            doc.y = y + 18;
          };
          doc.rect(48, doc.y, width, 18).fill('#eef2e0');
          row(['Échéance', 'Exigible', '%', 'Montant TTC'], true);
          for (const installment of quote.installments) {
            row([
              clean(installment.label),
              installmentWhen(installment),
              `${Number(installment.percent)} %`,
              money(installment.amountTtc),
            ]);
          }
          doc.y += 6;
        }
        if (quote.notes) {
          const noteText = clean(quote.notes);
          doc.font('Helvetica-Bold').fontSize(9);
          const labelHeight = doc.heightOfString('NOTES ET CONDITIONS', {
            width: width - 28,
          });
          doc.font('Helvetica').fontSize(9);
          const noteHeight = doc.heightOfString(noteText, {
            width: width - 28,
            lineGap: 3,
          });
          const boxHeight = 25 + labelHeight + noteHeight;
          ensure(boxHeight + 12);
          const x = 48;
          const y = doc.y + 4;
          doc.roundedRect(x, y, width, boxHeight, 4).fill('#f7fae9');
          doc.rect(x, y, 4, boxHeight).fill('#c6e911');
          doc
            .font('Helvetica-Bold')
            .fontSize(9)
            .fillColor('#64748b')
            .text('NOTES ET CONDITIONS', x + 14, y + 9, {
              width: width - 28,
            });
          doc
            .font('Helvetica')
            .fontSize(9)
            .fillColor('#334155')
            .text(noteText, x + 14, y + 12 + labelHeight, {
              width: width - 28,
              lineGap: 3,
            });
          doc.y = y + boxHeight + 12;
        }
        const amountLine = `Arrêté la présente facture proforma à la somme de : ${amountInWords(Number(netToPay))}.`;
        doc.font('Helvetica-Oblique').fontSize(9).fillColor('#475569');
        ensure(doc.heightOfString(amountLine, { width }) + 12);
        doc.text(amountLine, 48, doc.y, { width });
        doc.moveDown(0.5);
        ensure(35);
        doc
          .font('Helvetica-Oblique')
          .fontSize(8)
          .fillColor('#64748b')
          .text(
            'Ce document est une facture proforma et ne constitue pas une facture définitive.',
            48,
            doc.y + 8,
            { width, align: 'center' },
          );
        drawLetterheadFooters(doc, letterhead, 48, () => [
          `RCCM : ${clean(quote.subsidiary.rccm)} | Banque : ${clean(quote.subsidiary.bankName)} | Compte : ${clean(quote.subsidiary.accountNumber)} | ${clean(quote.proformaNumber)}`,
        ]);
        doc.end();
      } catch (error) {
        doc.destroy(error as Error);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }
}
