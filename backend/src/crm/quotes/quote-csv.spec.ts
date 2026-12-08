import { CostPostKind, Prisma } from '@prisma/client';
import { quoteToCsv } from './quote-csv';
import { QuoteForDocument } from './quote-pdf.service';

const d = (value: string | number) => new Prisma.Decimal(value);

const quote = {
  quoteNumber: 'DEV-DOU-2026-0001',
  clientName: 'Client',
  clientCompany: '=HYPERLINK("x")',
  serviceItem: { name: 'Boîte' },
  quantity: 50000,
  costLines: [
    {
      label: 'Carton',
      kind: CostPostKind.MATERIAL,
      hours: null,
      quantity: d(27),
      multiplier: d(1),
      unitLabel: null,
      packagingUnit: { unit: { name: 'rame' } },
      rate: d('40000.5'),
      amount: d(1080013.5),
    },
  ],
  totalCost: d(1080013.5),
  unitCost: d('21.6003'),
  marginPercent: d(15),
  unitPriceHt: d('25.1572'),
  unitPriceTtc: d(30),
  totalHt: d('1257861.64'),
  taxAmount: d('242138.36'),
  totalTtc: d(1500000),
  realMarginPercent: d('16.47'),
} as unknown as QuoteForDocument;

describe('quoteToCsv', () => {
  const csv = quoteToCsv(quote);

  it('starts with a UTF-8 BOM so Excel reads accents', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });

  it('neutralises spreadsheet formulas coming from user input', () => {
    expect(csv).toContain(`"Client";"'=HYPERLINK(""x"")"`);
  });

  it('writes French kind labels and decimal commas', () => {
    expect(csv).toContain('"Carton";"Matière";"27 rame";"40000,5";"1080013,5"');
  });
});
