import { CostPostKind, Prisma } from '@prisma/client';
import { QuoteForDocument, lineQuantityLabel } from './quote-pdf.service';

// Point-virgule et BOM UTF-8 : Excel en français ouvre le fichier directement.
const SEPARATOR = ';';
const BOM = 'FEFF';
const FORMULA_START = /^[=+\-@\t\r]/;
const KIND_LABELS: Record<CostPostKind, string> = {
  MATERIAL: 'Matière',
  PER_PIECE: 'Par pièce',
  PER_UNIT: 'Par unité',
  FLAT: 'Forfait',
  MACHINE: 'Machine',
};

/** Protège contre l'injection de formules et échappe les guillemets. */
function cell(value: string | number | Prisma.Decimal | null | undefined) {
  if (value === null || value === undefined) return '';
  const text =
    typeof value === 'string' ? value : String(value).replace('.', ',');
  const safe = FORMULA_START.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Export tableur d'un devis : en-tête, lignes de postes, puis totaux. */
export function quoteToCsv(quote: QuoteForDocument): string {
  const rows: (string | number | Prisma.Decimal | null)[][] = [
    ['Devis', quote.quoteNumber],
    ['Client', quote.clientCompany ?? quote.clientName],
    ['Service', quote.serviceItem.name],
    ['Quantité', quote.quantity],
    [],
    ['Poste', 'Type', 'Quantité', 'Tarif', 'Montant'],
    ...quote.costLines.map((line) => [
      line.label,
      KIND_LABELS[line.kind],
      lineQuantityLabel(line),
      line.rate,
      line.amount,
    ]),
    [],
    ['Coût total', quote.totalCost],
    ['Coût unitaire', quote.unitCost],
    ['Marge %', quote.marginPercent],
    ['Prix unitaire HT', quote.unitPriceHt],
    ['Prix unitaire TTC', quote.unitPriceTtc],
    ['Total HT', quote.totalHt],
    ['TVA', quote.taxAmount],
    ['Total TTC', quote.totalTtc],
    ['Marge réelle %', quote.realMarginPercent],
  ];
  return BOM + rows.map((row) => row.map(cell).join(SEPARATOR)).join('\r\n');
}
