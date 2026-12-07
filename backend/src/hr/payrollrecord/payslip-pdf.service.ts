import { Injectable, NotFoundException } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { amountInWords } from '../../crm/proformas/proforma-amount-in-words';
import { money } from '../../crm/proformas/proforma-pdf.service';

const MARGIN = 44;
const LOGO = join(__dirname, '../../crm/proformas/assets/CaapMedia.png');
const INK = '#0F172A';
const MUTED = '#475569';
const BORDER = '#CBD5E1';

const clean = (v?: string | null) =>
  (v ?? '').replace(/\p{Cc}/gu, ' ').replace(/[\u2010-\u2015]/g, '-');

@Injectable()
export class PayslipPdfService {
  constructor(private readonly prisma: PrismaService) {}

  async renderPayslip(payrollRecordId: string): Promise<Buffer> {
    const record = await this.prisma.payrollRecord.findUnique({
      where: { id: payrollRecordId },
      include: {
        employee: true,
        subsidiary: true,
        paymentBatch: {
          select: { reference: true, paymentMethod: true, paidAt: true },
        },
      },
    });
    if (!record) {
      throw new NotFoundException(
        `Fiche de paie ${payrollRecordId} introuvable.`,
      );
    }

    const { subsidiary, employee } = record;
    const netAmount = Math.round(Number(record.netSalary));
    const words = amountInWords(netAmount);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 48 },
        info: {
          Title: `Bulletin de paie ${record.payrollPeriod} - ${record.employeeName}`,
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      try {
        const width = doc.page.width - 2 * MARGIN;
        let y = MARGIN;

        // En-tête société (Chapitre 5 Cameroun / OHADA)
        if (existsSync(LOGO)) {
          doc.image(LOGO, MARGIN, y, { fit: [52, 52] });
        }
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(14)
          .text(clean(subsidiary.subsidiaryName), MARGIN + 64, y);
        doc
          .fillColor(MUTED)
          .font('Helvetica')
          .fontSize(8.5)
          .text(
            `${clean(subsidiary.address)} · Tél: ${clean(subsidiary.phone)} · ${clean(subsidiary.email)}`,
            MARGIN + 64,
            y + 18,
          )
          .text(
            `NIU: ${clean(subsidiary.niu)} · RCCM: ${clean(subsidiary.rccm)} · Capital: ${money(Number(subsidiary.shareCapital))}`,
            MARGIN + 64,
            y + 30,
          )
          .text(
            `Centre des Impôts: ${clean(subsidiary.taxCenter) || 'Non renseigné'} · Régime: ${clean(subsidiary.taxRegime) || 'Réel'}`,
            MARGIN + 64,
            y + 42,
          );

        y += 66;
        doc.rect(MARGIN, y, width, 28).fill('#141A06');
        doc
          .fillColor('#C6E911')
          .font('Helvetica-Bold')
          .fontSize(12)
          .text(
            `BULLETIN DE PAIE — PÉRIODE ${clean(record.payrollPeriod)}`,
            MARGIN + 12,
            y + 8,
            { width: width - 24 },
          );
        doc
          .fillColor('#FFFFFF')
          .font('Helvetica')
          .fontSize(8.5)
          .text(`Statut: ${record.status}`, MARGIN + 12, y + 9, {
            width: width - 24,
            align: 'right',
          });

        y += 38;
        // Encadré Salarié
        doc.rect(MARGIN, y, width, 64).strokeColor(BORDER).stroke();
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(10)
          .text(clean(record.employeeName), MARGIN + 10, y + 8);
        doc
          .fillColor(MUTED)
          .font('Helvetica')
          .fontSize(8.5)
          .text(
            `Poste: ${clean(employee.positions)} · Département: ${clean(employee.department)}`,
            MARGIN + 10,
            y + 23,
          )
          .text(
            `NIU Salarié: ${clean(employee.taxIdNTif) || '—'} · N° CNPS: ${clean(employee.cnpsNumber || employee.socialSecurityNumber) || '—'} · Catégorie CNPS: ${employee.categoryCodeCNPS}`,
            MARGIN + 10,
            y + 36,
          )
          .text(
            `Mode de règlement: ${record.paymentMethod ?? employee.paymentMethod} ${record.paymentBatch ? `· Lot ${record.paymentBatch.reference}` : ''}`,
            MARGIN + 10,
            y + 49,
          );

        y += 76;
        // Tableau Gains & Retenues
        const row = (
          label: string,
          gain: string,
          deduction: string,
          bold = false,
          bg?: string,
        ) => {
          if (bg) {
            doc.rect(MARGIN, y, width, 20).fill(bg);
          }
          doc
            .fillColor(INK)
            .font(bold ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(9)
            .text(label, MARGIN + 8, y + 5, { width: width * 0.54 })
            .text(gain, MARGIN + width * 0.56, y + 5, {
              width: width * 0.2,
              align: 'right',
            })
            .text(deduction, MARGIN + width * 0.78, y + 5, {
              width: width * 0.2,
              align: 'right',
            });
          y += 20;
        };

        doc.rect(MARGIN, y, width, 20).fill('#F1F5F9');
        row('Rubrique', 'Gains (+)', 'Retenues (-)', true);
        row('Salaire de base', money(Number(record.baseSalary)), '');
        if (Number(record.bonus) > 0)
          row('Primes et gratifications', money(Number(record.bonus)), '');
        if (Number(record.allowances) > 0)
          row(
            'Indemnités (transport, logement...)',
            money(Number(record.allowances)),
            '',
          );
        if (Number(record.overtime) > 0) {
          row(
            `Heures supplémentaires (${Number(record.overtimeHours)} h)`,
            money(Number(record.overtime)),
            '',
          );
        }
        if (Number(record.otherEarnings) > 0)
          row('Autres gains', money(Number(record.otherEarnings)), '');
        row(
          'TOTAL SALAIRE BRUT',
          money(Number(record.grossSalary)),
          '',
          true,
          '#F8FAFC',
        );

        row(
          'Cotisation CNPS salariale (4,2 % plafonné)',
          '',
          money(Number(record.cnpsEmployee)),
        );
        row('IRPP mensuel', '', money(Number(record.irpp)));
        row(
          'Centimes Additionnels Communaux (CAC 10 %)',
          '',
          money(Number(record.cac)),
        );
        row(
          'Crédit Foncier du Cameroun (CFC 1 %)',
          '',
          money(Number(record.cfcEmployee)),
        );
        if (Number(record.absenceDeduction) > 0 && record.isAbsenceDeducted) {
          row(
            `Retenue absences injustifiées (${record.unjustifiedAbsenceDays} j)`,
            '',
            money(Number(record.absenceDeduction)),
          );
        }
        if (Number(record.advanceDeduction) > 0) {
          row(
            'Retenue avance / prêt employé',
            '',
            money(Number(record.advanceDeduction)),
          );
        }
        const remainingOther =
          Number(record.otherDeductions) -
          (record.isAbsenceDeducted ? Number(record.absenceDeduction) : 0) -
          Number(record.advanceDeduction);
        if (remainingOther > 0.01) {
          row('Autres retenues', '', money(remainingOther));
        }

        row(
          'TOTAL DES RETENUES',
          '',
          money(Number(record.deductions)),
          true,
          '#FEF2F2',
        );
        y += 6;
        doc.rect(MARGIN, y, width, 30).fill('#F4FCE3');
        doc
          .fillColor('#141A06')
          .font('Helvetica-Bold')
          .fontSize(12)
          .text('NET À PAYER', MARGIN + 10, y + 8)
          .text(`${money(netAmount)}`, MARGIN + 10, y + 8, {
            width: width - 20,
            align: 'right',
          });
        y += 38;
        doc
          .fillColor(MUTED)
          .font('Helvetica-Oblique')
          .fontSize(8.5)
          .text(
            `Arrêté le présent bulletin à la somme nette de : ${clean(words)} (${netAmount.toLocaleString('fr-FR')} FCFA).`,
            MARGIN,
            y,
            { width },
          );

        y += 28;
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text('Cotisations patronales (information)', MARGIN, y);
        y += 14;
        doc
          .fillColor(MUTED)
          .font('Helvetica')
          .fontSize(8.5)
          .text(
            `CNPS employeur: ${money(Number(record.cnpsEmployer))} · CFC patronal (1,5%): ${money(Number(record.cfcEmployer))} · FNE (1%): ${money(Number(record.fne))} · Coût total employeur: ${money(Number(record.totalEmployerCost))}`,
            MARGIN,
            y,
            { width },
          );

        y += 36;
        doc
          .fillColor(INK)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text('Visa Direction / RH', MARGIN, y)
          .text('Émargement du salarié', MARGIN + width * 0.55, y);
        doc
          .fillColor(MUTED)
          .font('Helvetica')
          .fontSize(8)
          .text(
            record.signedAt
              ? `Signé électroniquement le ${new Date(record.signedAt).toLocaleDateString('fr-FR')}`
              : 'En attente de signature',
            MARGIN + width * 0.55,
            y + 14,
          );

        doc.end();
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}
