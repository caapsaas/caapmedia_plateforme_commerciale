import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { RaciRole } from '@prisma/client';
import {
  drawLetterhead,
  drawLetterheadFooters,
  LETTERHEAD_FOOTER_SPACE,
  type LetterheadInfo,
} from '../common/pdf/letterhead';

const MARGIN = 36;

type PrintableMatrix = {
  id: string;
  title: string;
  subsidiary?: { subsidiaryName: string; niu?: string | null };
  project?: { code: string; title: string; status: string } | null;
  order?: { id: string; customerName: string } | null;
  meeting?: { id: string; title: string } | null;
  steps: Array<{
    stepOrder: number;
    title: string;
    status: string;
    isFinancialControl: boolean;
    blockingConsultation: boolean;
    dueDate: Date | null;
    assignments: Array<{
      role: RaciRole;
      user: { userName: string; userRole: string };
      delegatedToUser?: { userName: string } | null;
    }>;
  }>;
};

@Injectable()
export class RaciPdfService {
  renderMatrixPdf(
    matrix: PrintableMatrix,
    letterhead: LetterheadInfo,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margins: {
          top: MARGIN,
          left: MARGIN,
          right: MARGIN,
          bottom: LETTERHEAD_FOOTER_SPACE,
        },
        bufferPages: true,
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      drawLetterhead(doc, letterhead, MARGIN);
      doc
        .fontSize(16)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(`Matrice RACI — ${matrix.title}`, MARGIN, doc.y);

      doc
        .moveDown(0.3)
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#475569')
        .text(
          [
            `Filiale : ${matrix.subsidiary?.subsidiaryName ?? '—'}`,
            matrix.project
              ? `Projet : ${matrix.project.code} (${matrix.project.status})`
              : null,
            matrix.order
              ? `Commande : ${matrix.order.id} (${matrix.order.customerName})`
              : null,
            matrix.meeting ? `Réunion : ${matrix.meeting.title}` : null,
            `Édité le : ${new Date().toLocaleDateString('fr-FR')}`,
          ]
            .filter(Boolean)
            .join('   |   '),
        );

      doc.moveDown(0.8);

      const cols = [
        { label: '#', w: 28 },
        { label: 'Étape / Livrable', w: 185 },
        { label: 'R (Réalisateur)', w: 130 },
        { label: 'A (Approbateur)', w: 115 },
        { label: 'C (Consulté)', w: 115 },
        { label: 'I (Informé)', w: 110 },
        { label: 'Statut / Échéance', w: 90 },
      ];

      let y = doc.y;
      const startX = 36;
      const rowHeight = 32;

      const drawHeader = () => {
        doc.rect(startX, y, 773, 22).fill('#0F172A');
        let x = startX + 6;
        doc.fillColor('#FFFFFF').fontSize(8).font('Helvetica-Bold');
        for (const col of cols) {
          doc.text(col.label, x, y + 7, { width: col.w - 8, ellipsis: true });
          x += col.w;
        }
        y += 22;
      };

      drawHeader();

      for (const step of matrix.steps) {
        if (y + rowHeight > doc.page.height - LETTERHEAD_FOOTER_SPACE) {
          doc.addPage();
          y = 36;
          drawHeader();
        }

        const formatNames = (role: RaciRole) => {
          const items = step.assignments.filter((a) => a.role === role);
          if (!items.length) return '—';
          return items
            .map((a) =>
              a.delegatedToUser
                ? `${a.user.userName} (> ${a.delegatedToUser.userName})`
                : a.user.userName,
            )
            .join(', ');
        };

        doc
          .rect(startX, y, 773, rowHeight)
          .fill(step.stepOrder % 2 === 0 ? '#F8FAFC' : '#FFFFFF');
        doc
          .moveTo(startX, y + rowHeight)
          .lineTo(startX + 773, y + rowHeight)
          .strokeColor('#E2E8F0')
          .stroke();

        let x = startX + 6;
        doc.fillColor('#0F172A').fontSize(8).font('Helvetica');
        const values = [
          String(step.stepOrder),
          `${step.title}${step.isFinancialControl ? ' [R<>A]' : ''}`,
          formatNames(RaciRole.R),
          formatNames(RaciRole.A),
          formatNames(RaciRole.C),
          formatNames(RaciRole.I),
          `${step.status}\n${step.dueDate ? new Date(step.dueDate).toLocaleDateString('fr-FR') : '—'}`,
        ];

        values.forEach((val, idx) => {
          doc.text(val, x, y + 6, {
            width: cols[idx].w - 8,
            height: rowHeight - 8,
            ellipsis: true,
          });
          x += cols[idx].w;
        });

        y += rowHeight;
      }

      drawLetterheadFooters(doc, letterhead, MARGIN);
      doc.end();
    });
  }
}
