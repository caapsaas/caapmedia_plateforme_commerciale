import { CostPostKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/utils/prisma/prisma.service';
import {
  CostedOrderLine,
  OrderLineCostingService,
  costedSummary,
} from './order-line-costing.service';
import {
  QuoteCalculation,
  QuoteCalculatorService,
} from './quote-calculator.service';
import { QuotesService } from './quotes.service';

const d = (value: number | string) => new Prisma.Decimal(value);

const line = (kind: CostPostKind, amount: number, extra = {}) => ({
  costPostId: null,
  label: `${kind} line`,
  kind,
  order: 0,
  unitLabel: null,
  materialItemId: null,
  packagingUnitId: null,
  piecesPerSheet: null,
  wastePercent: null,
  equipmentId: null,
  hours: null,
  quantity: d(1),
  multiplier: d(1),
  rate: d(amount),
  amount: d(amount),
  sheets: null,
  ...extra,
});

const calc = {
  lines: [
    line(CostPostKind.MATERIAL, 600),
    line(CostPostKind.MACHINE, 400, {
      equipmentId: 'EQ1',
      hours: 2,
      rate: d(200),
    }),
  ],
  totals: { totalCost: d(1000) },
  applyTax: true,
  taxRate: d('19.25'),
  marginCheck: 'OK',
} as unknown as QuoteCalculation;

describe('OrderLineCostingService', () => {
  const calculate = jest.fn().mockResolvedValue(calc);
  const service = new OrderLineCostingService(
    {
      equipment: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'EQ1', equipmentName: 'Offset' }]),
      },
    } as unknown as PrismaService,
    { calculate } as unknown as QuoteCalculatorService,
    {} as QuotesService,
  );

  it('costs only lines with cost posts and turns machine lines into steps', async () => {
    const [plain, costed] = await service.cost(
      [
        { productId: 'S1', quantity: 10 },
        {
          productId: 'S2',
          quantity: 10,
          marginPercent: 20,
          costLines: [{ label: 'x', kind: CostPostKind.FLAT, rate: 1 }],
        },
      ],
      'SUB',
      true,
    );

    expect(plain).toBeNull();
    expect(calculate).toHaveBeenCalledTimes(1);
    expect(costed?.totalCost.toNumber()).toBe(1000);
    expect(costed?.steps).toEqual([
      {
        equipmentId: 'EQ1',
        equipmentNameSnapshot: 'Offset',
        stepOrder: 1,
        estimatedTimeHours: 2,
        hourlyRateSnapshot: 200,
        calculatedCost: 400,
      },
    ]);
  });
});

describe('costedSummary', () => {
  const costed = { totalCost: d(1000) } as CostedOrderLine;

  it('uses the full quote cost and the real margin on the negotiated price', () => {
    expect(costedSummary(costed, d(1300), d(100))).toEqual({
      totalProductionCost: 1000,
      marginPercent: 20,
      finalPrice: 1300,
    });
  });

  it('caps the margin to what the summary column can store', () => {
    expect(costedSummary(costed, d(100000), null).marginPercent).toBe(999.99);
  });
});
