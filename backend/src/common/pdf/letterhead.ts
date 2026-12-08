import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * En-tête et pied de page communs à tous les documents PDF (proforma, facture,
 * avoir, reçu, bulletin de paie, ordre de virement, RACI). Les textes viennent
 * de la filiale, jamais du code.
 */
export interface LetterheadInfo {
  legalName: string;
  brandName?: string | null;
  activityLines: string[];
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  niu?: string | null;
}

type Text = string | null | undefined;

/** Champs de la filiale (ou de son instantané figé sur une facture). */
export interface LetterheadSource {
  subsidiaryName?: Text;
  name?: Text;
  legalName?: Text;
  brandName?: Text;
  activityLine1?: Text;
  activityLine2?: Text;
  address?: Text;
  phone?: Text;
  email?: Text;
  documentPhone?: Text;
  documentEmail?: Text;
  niu?: Text;
}

export const LETTERHEAD_COLORS = {
  green: '#2f7d1f',
  lime: '#aeca30',
  ink: '#172033',
  muted: '#64748b',
} as const;

/** Ordonnée où le contenu du document peut commencer sous l'en-tête. */
export const LETTERHEAD_CONTENT_TOP = 176;
/** Hauteur à réserver en bas de chaque page pour le pied de page. */
export const LETTERHEAD_FOOTER_SPACE = 72;

const LOGO = join(__dirname, '../../crm/proformas/assets/CaapMedia.png');
const LOGO_SIZE = 56;
const LIME_BAR_WIDTH = 236;
const LIME_BAR_SLANT = 8;
const FOOTER_RULE_OFFSET = 56;
const FOOTER_TEXT_OFFSET = 42;
const FOOTER_LINE_HEIGHT = 11;

export const cleanPdfText = (value: Text): string =>
  (value ?? '').replace(/\p{Cc}/gu, ' ').replace(/[‐-―]/g, '-');

const pick = (...values: Text[]): string | null =>
  values.map((value) => cleanPdfText(value).trim()).find(Boolean) ?? null;

export function letterheadFrom(source: LetterheadSource): LetterheadInfo {
  return {
    legalName: pick(source.legalName, source.subsidiaryName, source.name) ?? '',
    brandName: pick(source.brandName),
    activityLines: [source.activityLine1, source.activityLine2]
      .map((line) => pick(line))
      .filter((line): line is string => line !== null),
    address: pick(source.address),
    phone: pick(source.documentPhone, source.phone),
    email: pick(source.documentEmail, source.email),
    niu: pick(source.niu),
  };
}

/** Dessine l'en-tête et renvoie l'ordonnée où le contenu peut commencer. */
export function drawLetterhead(
  doc: PDFKit.PDFDocument,
  info: LetterheadInfo,
  margin: number,
): number {
  const right = doc.page.width - margin;
  const width = right - margin;
  doc
    .polygon(
      [right - LIME_BAR_WIDTH, 40],
      [right, 40],
      [right, 50],
      [right - LIME_BAR_WIDTH - LIME_BAR_SLANT, 50],
    )
    .fill(LETTERHEAD_COLORS.lime);
  if (existsSync(LOGO)) {
    doc.image(LOGO, margin, 62, { fit: [LOGO_SIZE, LOGO_SIZE] });
  }
  const textX = margin + LOGO_SIZE + 14;
  const textWidth = right - textX;
  doc
    .font('Helvetica-Bold')
    .fontSize(21)
    .fillColor(LETTERHEAD_COLORS.green)
    .text(info.legalName, textX, 62, { width: textWidth, lineBreak: false });
  doc.font('Helvetica').fontSize(9.5).fillColor(LETTERHEAD_COLORS.ink);
  info.activityLines.forEach((line, index) =>
    doc.text(line, textX, 90 + index * 13, {
      width: textWidth,
      lineBreak: false,
    }),
  );
  if (info.address) {
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(LETTERHEAD_COLORS.ink)
      .text(info.address, margin, 128, { width, align: 'right' });
  }
  const contact = [info.phone, info.email].filter(Boolean).join('  ·  ');
  if (contact) {
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(LETTERHEAD_COLORS.muted)
      .text(contact, margin, 143, { width, align: 'right' });
  }
  const ruleY = 160;
  doc
    .moveTo(margin, ruleY)
    .lineTo(right, ruleY)
    .lineWidth(1.2)
    .strokeColor(LETTERHEAD_COLORS.lime)
    .stroke();
  doc.fillColor(LETTERHEAD_COLORS.ink);
  doc.x = margin;
  doc.y = LETTERHEAD_CONTENT_TOP;
  return LETTERHEAD_CONTENT_TOP;
}

/**
 * Pied de page sur toutes les pages : `extraLines` (mentions propres au
 * document) puis « raison sociale · marque · NIU ». Le document doit être créé
 * avec `bufferPages: true` et cette fonction appelée juste avant `doc.end()`.
 */
export function drawLetterheadFooters(
  doc: PDFKit.PDFDocument,
  info: LetterheadInfo,
  margin: number,
  extraLines: (page: number, count: number) => string[] = () => [],
): void {
  const { start, count } = doc.bufferedPageRange();
  const width = doc.page.width - 2 * margin;
  for (let index = 0; index < count; index++) {
    doc.switchToPage(start + index);
    // Sans cela, écrire dans la marge basse ajouterait une page.
    doc.page.margins.bottom = 0;
    const bottom = doc.page.height;
    doc
      .moveTo(margin, bottom - FOOTER_RULE_OFFSET)
      .lineTo(margin + width, bottom - FOOTER_RULE_OFFSET)
      .lineWidth(1.2)
      .strokeColor(LETTERHEAD_COLORS.lime)
      .stroke();
    const identity = [
      info.legalName,
      info.brandName,
      info.niu && `NIU ${info.niu}`,
      count > 1 && `${index + 1}/${count}`,
    ]
      .filter(Boolean)
      .join('  ·  ');
    const lines = [...extraLines(index + 1, count).map(cleanPdfText), identity];
    doc.font('Helvetica').fontSize(7.5).fillColor(LETTERHEAD_COLORS.muted);
    lines.forEach((line, lineIndex) =>
      doc.text(
        line,
        margin,
        bottom - FOOTER_TEXT_OFFSET + lineIndex * FOOTER_LINE_HEIGHT,
        { width, height: FOOTER_LINE_HEIGHT, align: 'center', ellipsis: true },
      ),
    );
  }
}

export interface DocumentTitleBlock {
  recipientLabel: string;
  recipientName: string;
  recipientLines: Text[];
  title: string;
  number: string;
  metaLines: Text[];
}

/**
 * Bloc placé sous l'en-tête : destinataire à gauche ; titre, numéro et dates à
 * droite. Renvoie l'ordonnée sous le bloc.
 */
export function drawDocumentTitleBlock(
  doc: PDFKit.PDFDocument,
  block: DocumentTitleBlock,
  margin: number,
): number {
  const top = doc.y;
  const columnWidth = (doc.page.width - 2 * margin - 20) / 2;
  const rightX = doc.page.width - margin - columnWidth;
  doc
    .font('Helvetica-Bold')
    .fontSize(8)
    .fillColor(LETTERHEAD_COLORS.green)
    .text(cleanPdfText(block.recipientLabel), margin, top, {
      width: columnWidth,
    });
  doc
    .fontSize(14)
    .fillColor(LETTERHEAD_COLORS.ink)
    .text(cleanPdfText(block.recipientName), { width: columnWidth });
  doc.font('Helvetica').fontSize(9.5).fillColor(LETTERHEAD_COLORS.muted);
  for (const line of block.recipientLines) {
    if (line) doc.text(cleanPdfText(line), { width: columnWidth });
  }
  const leftBottom = doc.y;
  doc
    .font('Helvetica-Bold')
    .fontSize(20)
    .fillColor(LETTERHEAD_COLORS.ink)
    .text(cleanPdfText(block.title), rightX, top, {
      width: columnWidth,
      align: 'right',
    });
  doc.fontSize(10).text(`N° ${cleanPdfText(block.number)}`, {
    width: columnWidth,
    align: 'right',
  });
  doc.font('Helvetica').fontSize(9.5).fillColor(LETTERHEAD_COLORS.muted);
  for (const line of block.metaLines) {
    if (line)
      doc.text(cleanPdfText(line), { width: columnWidth, align: 'right' });
  }
  doc.x = margin;
  doc.y = Math.max(leftBottom, doc.y) + 22;
  return doc.y;
}
