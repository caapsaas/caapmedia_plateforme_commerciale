import { Injectable, NotFoundException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  cleanPdfText,
  drawLetterhead,
  drawLetterheadFooters,
  LETTERHEAD_FOOTER_SPACE,
  letterheadFrom,
} from '../../common/pdf/letterhead';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { amountInWords } from '../../crm/proformas/proforma-amount-in-words';
import { money } from '../../crm/proformas/proforma-pdf.service';

const MARGIN = 44;
const INK = '#0F172A';
const MUTED = '#475569';

const clean = cleanPdfText;

@Injectable()
export class PayrollTransferOrderPdfService {
  constructor(private readonly prisma: PrismaService) {}

  async renderBatchOrder(batchId: string): Promise<Buffer> {
    const batch = await this.prisma.payrollPaymentBatch.findUnique({
      where: { id: batchId },
      include: {
        subsidiary: true,
        treasuryAccount: true,
        payrollRecords: {
          include: {
            employee: {
              select: {
                firstName: true,
                lastName: true,
                bankName: true,
                bankAccountNumber: true,
                positions: true,
              },
            },
          },
          orderBy: { employeeName: 'asc' },
        },
      },
    });
    if (!batch) {
      throw new NotFoundException(`Lot de paiement ${batchId} introuvable.`);
    }

    const total = Math.round(Number(batch.totalAmount));
    const words = amountInWords(total);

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
        info: { Title: `Ordre de paiement paie ${batch.reference}` },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      try {
        const width = doc.page.width - 2 * MARGIN;
        let y = MARGIN;

        const letterhead = letterheadFrom(batch.subsidiary);
        y = drawLetterhead(doc, letterhead, MARGIN);
        doc
          .fillColor(MUTED)
          .font('Helvetica')
          .fontSize(9)
          .text(
            `Compte débité : ${clean(batch.treasuryAccount.accountName)} (${clean(batch.treasuryAccount.accountNumber) || '—'})`,
            MARGIN,
            y,
          );
        y += 20;
        doc.rect(MARGIN, y, width, 28).fill('#141A06');
        doc
          .fillColor('#C6E911')
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(
            `ORDRE DE PAIEMENT GROUPÉ DE PAIE — ${clean(batch.reference)}`,
            MARGIN + 10,
            y + 8,
            { width: width - 20 },
          );
        y += 38;

        doc
          .fillColor(INK)
          .font('Helvetica')
          .fontSize(9)
          .text(
            `Période: ${batch.payrollPeriod} · Canal: ${batch.paymentMethod} · Statut: ${batch.status} · Effectif: ${batch.recordsCount} salarié(s)`,
            MARGIN,
            y,
          );
        y += 20;

        doc.rect(MARGIN, y, width, 20).fill('#F1F5F9');
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text('Bénéficiaire', MARGIN + 6, y + 6, { width: width * 0.35 })
          .text('Banque / Compte RIB', MARGIN + width * 0.36, y + 6, {
            width: width * 0.4,
          })
          .text('Montant net (FCFA)', MARGIN + width * 0.77, y + 6, {
            width: width * 0.21,
            align: 'right',
          });
        y += 22;

        for (const rec of batch.payrollRecords) {
          if (y > doc.page.height - LETTERHEAD_FOOTER_SPACE - 30) {
            doc.addPage();
            y = MARGIN;
          }
          const bankLabel = [
            rec.employee?.bankName,
            rec.employee?.bankAccountNumber,
          ]
            .filter(Boolean)
            .join(' — ');
          doc
            .fillColor(INK)
            .font('Helvetica')
            .fontSize(8.5)
            .text(clean(rec.employeeName), MARGIN + 6, y + 3, {
              width: width * 0.35,
            })
            .text(
              clean(bankLabel) || 'Espèces / Chèque nominatif',
              MARGIN + width * 0.36,
              y + 3,
              {
                width: width * 0.4,
              },
            )
            .text(money(Number(rec.netSalary)), MARGIN + width * 0.77, y + 3, {
              width: width * 0.21,
              align: 'right',
            });
          y += 18;
        }

        y += 8;
        doc.rect(MARGIN, y, width, 26).fill('#F4FCE3');
        doc
          .fillColor('#141A06')
          .font('Helvetica-Bold')
          .fontSize(10.5)
          .text('TOTAL DU LOT', MARGIN + 8, y + 7)
          .text(`${money(total)}`, MARGIN + 8, y + 7, {
            width: width - 16,
            align: 'right',
          });

        y += 34;
        doc
          .fillColor(MUTED)
          .font('Helvetica-Oblique')
          .fontSize(8.5)
          .text(`Arrêté à la somme totale de : ${clean(words)}.`, MARGIN, y, {
            width,
          });

        y += 32;
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text('Responsable RH', MARGIN, y)
          .text(
            'Directeur Financier (DAF) / Direction',
            MARGIN + width * 0.5,
            y,
          );

        drawLetterheadFooters(doc, letterhead, MARGIN, () => [
          `RCCM : ${clean(batch.subsidiary.rccm)} · ${clean(batch.reference)}`,
        ]);
        doc.end();
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}
