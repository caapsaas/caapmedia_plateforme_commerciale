import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  drawDocumentTitleBlock,
  drawLetterhead,
  drawLetterheadFooters,
  LETTERHEAD_FOOTER_SPACE,
  letterheadFrom,
  type LetterheadSource,
} from '../../common/pdf/letterhead';
import { amountInWords } from '../../crm/proformas/proforma-amount-in-words';
import { money } from '../../crm/proformas/proforma-pdf.service';

const MARGIN = 48;
const INK = '#0F172A';
const MUTED = '#475569';

export type OrderReceiptKind = 'ACOMPTE' | 'PARTIEL' | 'SOLDE';

export interface OrderPaymentReceiptItem {
  transactionId: string;
  orderId: string;
  receiptNumber: string;
  receiptKind: OrderReceiptKind;
  installmentIndex: number;
  totalInstallments: number;
  transactionDate: string;
  amount: number;
  status: string;
  reference: string | null;
  accountName: string;
  accountType: string;
  cashierName: string | null;
  orderTotalAmount: number;
  orderNetToPay: number;
  previousPaid: number;
  cumulativePaid: number;
  remainingAfter: number;
}

export interface OrderReceiptPdfInput {
  receipt: OrderPaymentReceiptItem;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  subsidiary: LetterheadSource & {
    rccm: string;
    taxCenter?: string | null;
  };
}

const KIND_LABELS: Record<OrderReceiptKind, string> = {
  ACOMPTE: "REÇU D'ACOMPTE",
  PARTIEL: 'REÇU DE PAIEMENT PARTIEL',
  SOLDE: 'REÇU POUR SOLDE DE TOUT COMPTE',
};

const clean = (v?: string | null) =>
  (v ?? '').replace(/\p{Cc}/gu, ' ').replace(/[\u2010-\u2015]/g, '-');

@Injectable()
export class OrderReceiptPdfService {
  render(data: OrderReceiptPdfInput): Promise<Buffer> {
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
        info: { Title: `Reçu ${data.receipt.receiptNumber}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      try {
        const width = doc.page.width - 2 * MARGIN;
        const half = width / 2 - 12;
        const rightX = MARGIN + half + 24;
        const { receipt, subsidiary } = data;
        const txDate = new Date(receipt.transactionDate).toLocaleString(
          'fr-FR',
          { timeZone: 'Africa/Douala' },
        );

        const letterhead = letterheadFrom(subsidiary);
        drawLetterhead(doc, letterhead, MARGIN);
        drawDocumentTitleBlock(
          doc,
          {
            recipientLabel: 'REÇU DE',
            recipientName: data.customerName,
            recipientLines: [data.customerPhone, data.customerEmail],
            title: KIND_LABELS[receipt.receiptKind],
            number: receipt.receiptNumber,
            metaLines: [
              `Date : ${txDate}`,
              `Commande : ${receipt.orderId}`,
              `Versement n° ${receipt.installmentIndex} / ${receipt.totalInstallments}`,
            ],
          },
          MARGIN,
        );

        // Payment details box
        const payTop = doc.y;
        doc
          .roundedRect(MARGIN, payTop, width, 92, 6)
          .fillAndStroke('#F7FEE7', '#BEF264');
        doc
          .fillColor('#365314')
          .font('Helvetica-Bold')
          .fontSize(9)
          .text('MONTANT VERSÉ SUR CE REÇU', MARGIN + 16, payTop + 14);
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(20)
          .text(`${money(receipt.amount)}`, MARGIN + 16, payTop + 28);
        doc
          .fillColor(MUTED)
          .font('Helvetica-Oblique')
          .fontSize(9)
          .text(
            `Arrêté le présent reçu à la somme de : ${amountInWords(Math.round(receipt.amount))}.`,
            MARGIN + 16,
            payTop + 56,
            { width: width - 32 },
          );

        // Operation details
        let y = payTop + 110;
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(10)
          .text(
            'Détails de l’encaissement & Situation de la commande',
            MARGIN,
            y,
          );
        y += 18;

        const rows: [string, string, boolean?][] = [
          ['Caisse / Compte récepteur', clean(receipt.accountName)],
          [
            'Statut du mouvement',
            receipt.status === 'VALIDE'
              ? 'Validé / Encaissé'
              : 'En attente de validation bancaire',
          ],
          ['Référence opération', clean(receipt.reference) || '—'],
          ['Caissier / Opérateur', clean(receipt.cashierName) || '—'],
          ['Net à payer de la commande', money(receipt.orderNetToPay)],
          ['Déjà réglé avant ce versement', money(receipt.previousPaid)],
          [
            `Présent versement (${receipt.installmentIndex}/${receipt.totalInstallments})`,
            money(receipt.amount),
            true,
          ],
          ['Total cumulé réglé à date', money(receipt.cumulativePaid)],
          [
            'Reste à payer sur la commande',
            money(receipt.remainingAfter),
            true,
          ],
        ];

        for (const [label, value, bold] of rows) {
          doc
            .moveTo(MARGIN, y + 18)
            .lineTo(MARGIN + width, y + 18)
            .strokeColor('#E2E8F0')
            .lineWidth(0.5)
            .stroke();
          doc
            .fillColor(MUTED)
            .font(bold ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(9.5)
            .text(label, MARGIN + 6, y + 4, { width: half });
          doc
            .fillColor(INK)
            .font(bold ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(9.5)
            .text(value, rightX, y + 4, { width: half - 6, align: 'right' });
          y += 22;
        }

        // Signatures
        y += 28;
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text('Signature Caissier & Cachet', MARGIN, y, { width: half })
          .text('Signature Client', rightX, y, {
            width: half,
            align: 'right',
          });

        drawLetterheadFooters(doc, letterhead, MARGIN, () => [
          [
            `RCCM : ${subsidiary.rccm}`,
            subsidiary.taxCenter &&
              `Centre des impôts : ${subsidiary.taxCenter}`,
            'Devise : FCFA (XAF)',
          ]
            .filter(Boolean)
            .join(' | '),
        ]);
        doc.end();
      } catch (err) {
        reject(err as Error);
      }
    });
  }
}
