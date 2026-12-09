import { Prisma, PrismaClient, TaxKind } from '@prisma/client';
import { ID_PREFIXES } from '../../src/common/constants/id-prefixes.const';
import { generateId } from '../../src/common/utils/generate-id.util';

const D = (value: number) => new Prisma.Decimal(value);

// Taux camerounais en vigueur ; la retenue de TVA porte sur 100 % de la TVA facturée.
const TAX_RATES = [
  {
    key: 'TVA',
    name: 'TVA 19,25 %',
    rate: 0.1925,
    kind: TaxKind.VAT,
    isDefault: true,
  },
  { key: 'EXO', name: 'Exonéré', rate: 0, kind: TaxKind.VAT, isDefault: false },
  {
    key: 'AIR_REEL',
    name: 'AIR 2,2 % (réel)',
    rate: 0.022,
    kind: TaxKind.AIR,
    isDefault: true,
  },
  {
    key: 'AIR_SIMPLIFIE',
    name: 'AIR 5,5 % (simplifié)',
    rate: 0.055,
    kind: TaxKind.AIR,
    isDefault: false,
  },
  {
    key: 'RTVA',
    name: 'TVA retenue à la source',
    rate: 1,
    kind: TaxKind.VAT_WITHHOLDING,
    isDefault: true,
  },
] as const;

const REGIME_AIR: Record<string, (typeof TAX_RATES)[number]['key']> = {
  REEL: 'AIR_REEL',
  SIMPLIFIE: 'AIR_SIMPLIFIE',
};

export const UNITS = [
  { name: 'Feuille', symbol: 'f.' },
  { name: 'Rame', symbol: 'rm' },
  { name: 'Paquet', symbol: 'pqt' },
  { name: 'Carton', symbol: 'ctn' },
  { name: 'Unité', symbol: 'u' },
  { name: 'Mètre carré', symbol: 'm²' },
  { name: 'Rouleau', symbol: 'rlx' },
  { name: 'Kilogramme', symbol: 'kg' },
  { name: 'Litre', symbol: 'L' },
  { name: 'Boîte', symbol: 'bte' },
] as const;

const BANKS = [
  { name: 'Afriland First Bank', address: 'Douala', phone: '' },
  { name: 'Société Générale Cameroun', address: 'Douala', phone: '' },
  { name: 'Ecobank Cameroun', address: 'Douala', phone: '' },
  { name: 'UBA Cameroun', address: 'Douala', phone: '' },
];

const REFERENCE_LISTS = [
  {
    key: 'paper_types',
    name: 'Types de papier',
    values: [
      'Couché brillant',
      'Couché mat',
      'Offset',
      'Bristol',
      'Kraft',
      'Autocollant',
    ],
  },
  {
    key: 'paper_weights',
    name: 'Grammages',
    values: ['80g', '90g', '115g', '135g', '170g', '250g', '300g', '350g'],
  },
];

export async function seedReference(prisma: PrismaClient) {
  const rateIds = await seedTaxRates(prisma);
  for (const [code, key] of Object.entries(REGIME_AIR)) {
    await prisma.taxRegime.update({
      where: { code },
      data: { airTaxRateId: rateIds.get(key) },
    });
  }
  await prisma.unit.createMany({
    data: UNITS.map((u) => ({ id: generateId(ID_PREFIXES.UNIT), ...u })),
  });
  await prisma.bank.createMany({ data: BANKS });
  await seedReferenceLists(prisma);
  await prisma.commercialParams.create({
    data: {
      id: generateId(ID_PREFIXES.COMMERCIALPARAMS),
      minMarginPercent: D(15),
      maxMarginPercent: D(60),
      depositEnabled: true,
      defaultDepositPercent: D(50),
      proformaDefaultValidityDays: 15,
      productionSlaHours: 72,
      enforceMarginBlock: true,
    },
  });
}

async function seedTaxRates(prisma: PrismaClient) {
  const ids = new Map<string, string>();
  for (const tax of TAX_RATES) {
    const id = generateId(ID_PREFIXES.TAXRATE);
    await prisma.taxRate.create({
      data: {
        id,
        taxRatesName: tax.name,
        rate: D(tax.rate),
        kind: tax.kind,
        isDefault: tax.isDefault,
      },
    });
    ids.set(tax.key, id);
  }
  return ids;
}

async function seedReferenceLists(prisma: PrismaClient) {
  for (const list of REFERENCE_LISTS) {
    const listId = generateId(ID_PREFIXES.SPECREFERENCELIST);
    await prisma.specReferenceList.create({
      data: { id: listId, key: list.key, name: list.name },
    });
    await prisma.specReferenceValue.createMany({
      data: list.values.map((value, index) => ({
        id: generateId(ID_PREFIXES.SPECREFERENCEVALUE),
        listId,
        value,
        label: value,
        order: index + 1,
      })),
    });
  }
}
