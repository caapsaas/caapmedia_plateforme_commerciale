import { BadRequestException, ConflictException } from '@nestjs/common';
import { CostPostKind, Prisma, QuoteStatus, UserRole } from '@prisma/client';
import type { JwtUser } from '../../common/auth/jwt/jwt-user.interface';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import { QuoteInputDto } from './dto/quote.dto';
import { QuoteCalculatorService } from './quote-calculator.service';
import { QuotesService } from './quotes.service';

const SUBSIDIARY = 'SUB-DLA';
const USER = {
  id: 'USR-1',
  subsidiaryId: SUBSIDIARY,
  role: UserRole.COMMERCIAL,
  activeRole: UserRole.COMMERCIAL,
  roles: [UserRole.COMMERCIAL],
} as JwtUser;

const REAM = {
  id: 'IPU-RAME',
  itemId: 'ITM-PAPER',
  conversionFactor: new Prisma.Decimal(500),
};

function setup() {
  const prisma = {
    costPost: { count: jest.fn().mockResolvedValue(0) },
    item: {
      // Comme Prisma : compte les ids demandés (0 pour une liste vide).
      count: jest.fn(({ where }: { where: { id: { in?: string[] } } }) =>
        Promise.resolve(where.id.in?.length ?? 1),
      ),
    },
    itemPackagingUnit: {
      findMany: jest.fn(({ where }: { where: { id: { in: string[] } } }) =>
        Promise.resolve(where.id.in.includes(REAM.id) ? [REAM] : []),
      ),
    },
    equipment: { count: jest.fn().mockResolvedValue(0) },
    taxRate: {
      findFirstOrThrow: jest.fn().mockResolvedValue({
        id: 'TAX-VAT',
        rate: new Prisma.Decimal('0.1925'),
      }),
    },
    subsidiaryTaxSetting: { findUnique: jest.fn().mockResolvedValue(null) },
    commercialParams: {
      findFirst: jest.fn().mockResolvedValue({
        minMarginPercent: 10,
        maxMarginPercent: 40,
        enforceMarginBlock: true,
      }),
    },
    contact: { count: jest.fn().mockResolvedValue(1) },
    lead: { count: jest.fn().mockResolvedValue(1) },
    opportunity: { count: jest.fn().mockResolvedValue(1) },
    quoteRequest: {
      count: jest.fn().mockResolvedValue(1),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    quote: {
      findFirst: jest.fn(),
      create: jest.fn(({ data }: { data: object }) => Promise.resolve(data)),
    },
    subsidiary: {
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ code: 'DOU', subsidiaryName: 'Douala' }),
    },
    recordSequence: {
      upsert: jest.fn().mockResolvedValue({ lastSequence: 1 }),
    },
    $transaction: jest.fn((run: (tx: unknown) => unknown) => run(prisma)),
  };
  const client = prisma as unknown as PrismaService;
  const calculator = new QuoteCalculatorService(client);
  return { prisma, calculator, service: new QuotesService(client, calculator) };
}

const input = (overrides: Partial<QuoteInputDto> = {}): QuoteInputDto => ({
  clientName: 'Dema Company',
  serviceItemId: 'ITM-BOX',
  quantity: 50000,
  marginPercent: 15,
  costLines: [
    {
      label: 'Carton',
      kind: CostPostKind.MATERIAL,
      materialItemId: 'ITM-PAPER',
      packagingUnitId: REAM.id,
      piecesPerSheet: 4,
      wastePercent: 5,
      quantity: 1,
      rate: 40000,
    },
    { label: 'Plaques', kind: CostPostKind.PER_UNIT, quantity: 4, rate: 15000 },
  ],
  ...overrides,
});

describe('QuoteCalculatorService', () => {
  it('derives the material quantity from poses, waste and the chosen packaging', async () => {
    const { calculator } = setup();
    const calc = await calculator.calculate(input(), SUBSIDIARY);
    const [paper, plates] = calc.lines;
    expect(paper.sheets?.toString()).toBe('13125');
    expect(paper.quantity.toString()).toBe('27');
    expect(paper.amount.toString()).toBe('1080000');
    expect(plates.amount.toString()).toBe('60000');
    expect(calc.totals.totalCost.toString()).toBe('1140000');
    expect(calc.taxRate.toString()).toBe('19.25');
    expect(calc.marginCheck).toBe('OK');
  });

  it('refuses a packaging unit that belongs to another article', async () => {
    const { prisma, calculator } = setup();
    prisma.itemPackagingUnit.findMany.mockResolvedValue([
      { ...REAM, itemId: 'ITM-OTHER' },
    ]);
    await expect(
      calculator.calculate(input(), SUBSIDIARY),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a machine that is not in the subsidiary', async () => {
    const { calculator } = setup();
    const costLines = [
      {
        label: 'Impression',
        kind: CostPostKind.MACHINE,
        equipmentId: 'EQP-KRIBI',
        hours: 3,
        rate: 8000,
      },
    ];
    await expect(
      calculator.calculate(input({ costLines }), SUBSIDIARY),
    ).rejects.toThrow('Machine introuvable dans la filiale.');
  });
});

describe('QuotesService', () => {
  it('blocks a margin outside the commercial bounds', async () => {
    const { service } = setup();
    await expect(
      service.create(input({ marginPercent: 5 }), USER),
    ).rejects.toThrow('Marge hors de la fourchette');
  });

  it('refuses to attach a contact of another subsidiary', async () => {
    const { prisma, service } = setup();
    prisma.contact.count.mockResolvedValue(0);
    await expect(
      service.create(input({ contactId: 'CTC-KRIBI' }), USER),
    ).rejects.toThrow('Client ou demande introuvable.');
    expect(prisma.contact.count).toHaveBeenCalledWith({
      where: { id: 'CTC-KRIBI', subsidiaryId: SUBSIDIARY },
    });
  });

  it('marks the shop request as quoted when a quote prices it', async () => {
    const { prisma, service } = setup();
    await service.create(input({ quoteRequestId: 'QR-1' }), USER);
    expect(prisma.quoteRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 'QR-1', status: { in: ['NEW', 'IN_PROGRESS'] } },
      data: { status: 'QUOTED' },
    });
  });

  it('only edits draft quotes', async () => {
    const { prisma, service } = setup();
    prisma.quote.findFirst.mockResolvedValue({
      id: 'QTE-1',
      subsidiaryId: SUBSIDIARY,
      status: QuoteStatus.VALIDATED,
    });
    await expect(service.update('QTE-1', input(), USER)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
