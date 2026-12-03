import { Injectable } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { amountInWords } from '../../crm/proformas/proforma-amount-in-words';
import { money } from '../../crm/proformas/proforma-pdf.service';

const MARGIN = 48;
const LOGO = join(__dirname, '../../crm/proformas/assets/CaapMedia.png');
const INK = '#0F172A';
const MUTED = '#475569';
const BORDER = '#CBD5E1';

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
  subsidiary: {
    subsidiaryName: string;
    address: string;
    phone: string;
    email: string;
    niu: string;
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
        margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 56 },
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

        // Header
        if (existsSync(LOGO)) {
          doc.image(LOGO, MARGIN, MARGIN, { fit: [56, 56] });
        }
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(16)
          .text(KIND_LABELS[receipt.receiptKind], rightX, MARGIN, {
            width: half,
            align: 'right',
          });
        doc
          .fontSize(11)
          .fillColor('#365314')
          .text(receipt.receiptNumber, rightX, doc.y + 2, {
            width: half,
            align: 'right',
          });
        doc
          .font('Helvetica')
          .fontSize(9)
          .fillColor(MUTED)
          .text(`Date : ${txDate}`, rightX, doc.y + 3, {
            width: half,
            align: 'right',
          })
          .text(`Commande : ${clean(receipt.orderId)}`, rightX, doc.y + 1, {
            width: half,
            align: 'right',
          })
          .text(
            `Versement n° ${receipt.installmentIndex} / ${receipt.totalInstallments}`,
            rightX,
            doc.y + 1,
            { width: half, align: 'right' },
          );

        // Subsidiary block
        let leftY = MARGIN + 64;
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(clean(subsidiary.subsidiaryName), MARGIN, leftY, {
            width: half,
          });
        leftY = doc.y + 2;
        doc.font('Helvetica').fontSize(8.5).fillColor(MUTED);
        const subLines = [
          subsidiary.address,
          `Tél : ${subsidiary.phone} · ${subsidiary.email}`,
          `NIU : ${subsidiary.niu} · RCCM : ${subsidiary.rccm}`,
          subsidiary.taxCenter
            ? `Centre des Impôts : ${subsidiary.taxCenter}`
            : null,
        ].filter(Boolean);
        for (const line of subLines) {
          doc.text(clean(line), MARGIN, leftY, { width: half });
          leftY = doc.y + 1;
        }

        // Client block
        const boxTop = Math.max(leftY + 16, 175);
        doc
          .roundedRect(MARGIN, boxTop, width, 64, 6)
          .fillAndStroke('#F8FAFC', BORDER);
        doc
          .fillColor(MUTED)
          .font('Helvetica-Bold')
          .fontSize(8)
          .text('REÇU DE (CLIENT)', MARGIN + 14, boxTop + 10);
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(clean(data.customerName), MARGIN + 14, boxTop + 23);
        const clientMeta = [data.customerPhone, data.customerEmail]
          .filter(Boolean)
          .join(' · ');
        if (clientMeta) {
          doc
            .fillColor(MUTED)
            .font('Helvetica')
            .fontSize(9)
            .text(clean(clientMeta), MARGIN + 14, boxTop + 40);
        }

        // Payment details box
        const payTop = boxTop + 80;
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
          .text(`${money(receipt.amount)} FCFA`, MARGIN + 16, payTop + 28);
        doc
          .fillColor(MUTED)
          .font('Helvetica-Oblique')
          .fontSize(9)
          .text(
            `Arrêté le présent reçu à la somme de : ${amountInWords(Math.round(receipt.amount))} francs CFA.`,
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
          [
            'Net à payer de la commande',
            `${money(receipt.orderNetToPay)} FCFA`,
          ],
          [
            'Déjà réglé avant ce versement',
            `${money(receipt.previousPaid)} FCFA`,
          ],
          [
            `Présent versement (${receipt.installmentIndex}/${receipt.totalInstallments})`,
            `${money(receipt.amount)} FCFA`,
            true,
          ],
          [
            'Total cumulé réglé à date',
            `${money(receipt.cumulativePaid)} FCFA`,
          ],
          [
            'Reste à payer sur la commande',
            `${money(receipt.remainingAfter)} FCFA`,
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

        doc
          .fillColor(MUTED)
          .font('Helvetica')
          .fontSize(8)
          .text(
            'Document justificatif officiel généré automatiquement par CaapMedia ERP — Devise : FCFA (XAF).',
            MARGIN,
            doc.page.height - 42,
            { width, align: 'center' },
          );

        doc.end();
      } catch (err) {
        reject(err as Error);
      }
    });
  }
}
