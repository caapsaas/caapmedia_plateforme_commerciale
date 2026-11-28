import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, User, UserRole } from '@prisma/client';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { PeriodFilter } from './dto/period-filter.dto';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let prisma: {
    sale: { aggregate: jest.Mock; groupBy: jest.Mock };
    purchaseOrder: { aggregate: jest.Mock; count: jest.Mock };
    contact: { count: jest.Mock };
    treasuryAccount: { aggregate: jest.Mock };
    order: { count: jest.Mock; findMany: jest.Mock };
    item: { findMany: jest.Mock };
    financialTransaction: { count: jest.Mock };
    supplierDebt: { aggregate: jest.Mock; findMany: jest.Mock };
    accountingAccessRequest: { count: jest.Mock };
    $queryRaw: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      sale: {
        aggregate: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      purchaseOrder: {
        aggregate: jest.fn(),
        count: jest.fn().mockResolvedValue(2),
      },
      contact: {
        count: jest.fn(),
      },
      treasuryAccount: {
        aggregate: jest
          .fn()
          .mockResolvedValue({ _sum: { balance: new Prisma.Decimal(310000) } }),
      },
      order: {
        count: jest.fn().mockResolvedValue(4),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ord-12345678',
            customerName: 'Entreprise Alpha',
            totalAmount: new Prisma.Decimal(150000),
            status: 'IN_PRODUCTION',
            productionStatus: 'PRINTING',
            orderDate: new Date('2026-11-20T10:00:00Z'),
          },
        ]),
      },
      item: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'itm-1',
            name: 'Bâche',
            category: 'Supports',
            minThreshold: new Prisma.Decimal(100),
            stockLevels: [{ stock: new Prisma.Decimal(50) }],
          },
        ]),
      },
      financialTransaction: {
        count: jest.fn().mockResolvedValue(1),
      },
      supplierDebt: {
        aggregate: jest.fn().mockResolvedValue({
          _count: { id: 1 },
          _sum: { amount: new Prisma.Decimal(60000) },
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      accountingAccessRequest: {
        count: jest.fn().mockResolvedValue(0),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
  });

  it('computes real period deltas, stock alerts, treasury total, and production progress without mock percentages', async () => {
    prisma.sale.aggregate
      .mockResolvedValueOnce({
        _sum: { totalPrice: new Prisma.Decimal(100000) },
      })
      .mockResolvedValueOnce({
        _sum: { totalPrice: new Prisma.Decimal(120000) },
      });
    prisma.purchaseOrder.aggregate
      .mockResolvedValueOnce({ _sum: { totalAmount: new Prisma.Decimal(0) } })
      .mockResolvedValueOnce({
        _sum: { totalAmount: new Prisma.Decimal(50000) },
      });
    prisma.contact.count.mockResolvedValueOnce(4).mockResolvedValueOnce(5);

    const result = await service.getDashboardStats(
      {
        id: 'u1',
        userRole: UserRole.SUPER_ADMIN,
        subsidiaryId: 'sub-1',
      } as unknown as User,
      { period: PeriodFilter.LAST_30_DAYS },
    );

    expect(result.totalSales).toBe(120000);
    expect(result.salesDeltaPct).toBe(20);
    expect(result.totalPurchases).toBe(50000);
    expect(result.purchasesDeltaPct).toBeNull();
    expect(result.treasuryTotal).toBe(310000);
    expect(result.activeOrdersCount).toBe(4);
    expect(result.stockSummary).toEqual({
      totalItems: 1,
      totalQuantity: 50,
      lowStockCount: 1,
      outOfStockCount: 0,
    });
    expect(result.alerts.lowStockCount).toBe(1);
    expect(result.alerts.pendingBankTransactionsCount).toBe(1);
    expect(result.alerts.overdueSupplierDebtsAmount).toBe(60000);
    expect(result.summaries.productionOrdersProgress[0].progressPct).toBe(55);
  });

  it('returns null deltas on ALL_TIME filter instead of fabricated percentages', async () => {
    prisma.sale.aggregate.mockResolvedValueOnce({
      _sum: { totalPrice: new Prisma.Decimal(0) },
    });
    prisma.purchaseOrder.aggregate.mockResolvedValueOnce({
      _sum: { totalAmount: new Prisma.Decimal(0) },
    });
    prisma.contact.count.mockResolvedValueOnce(0);

    const result = await service.getDashboardStats(
      {
        id: 'u1',
        userRole: UserRole.SUPER_ADMIN,
        subsidiaryId: 'sub-1',
      } as unknown as User,
      { period: PeriodFilter.ALL_TIME },
    );

    expect(result.salesDeltaPct).toBeNull();
    expect(result.purchasesDeltaPct).toBeNull();
    expect(result.customersDeltaPct).toBeNull();
  });
});
