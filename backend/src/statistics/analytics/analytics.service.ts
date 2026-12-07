import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import { PeriodFilterDto, PeriodFilter } from './dto/period-filter.dto';
import {
  OrderStatus,
  Prisma,
  ProductionStatus,
  PurchaseOrderStatus,
  TransactionStatus,
  User,
  UserRole,
} from '@prisma/client';
import {
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  subMonths,
  subDays,
  subYears,
} from 'date-fns';
import {
  resolveEffectiveSubsidiaryId,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';
import {
  endOfDateInput,
  lastCalendarDays,
  startOfDateInput,
} from 'src/common/utils/date-period.util';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * @param periodFilterDto Dto contenant le filtre de période.
   * @returns filtre de date pour les requêtes Prisma à partir du DTO.
   */
  private getDateFilter(
    periodFilterDto: PeriodFilterDto,
  ): Prisma.DateTimeFilter {
    const { period, startDate, endDate } = periodFilterDto;
    const now = new Date();
    let dateFilter: Prisma.DateTimeFilter = {};

    switch (period) {
      case PeriodFilter.THIS_MONTH:
        dateFilter = { gte: startOfMonth(now), lte: endOfMonth(now) };
        break;
      case PeriodFilter.LAST_MONTH: {
        const lastMonth = subMonths(now, 1);
        dateFilter = {
          gte: startOfMonth(lastMonth),
          lte: endOfMonth(lastMonth),
        };
        break;
      }
      case PeriodFilter.LAST_7_DAYS:
        dateFilter = lastCalendarDays(now, 7);
        break;
      case PeriodFilter.LAST_30_DAYS:
        dateFilter = lastCalendarDays(now, 30);
        break;
      case PeriodFilter.LAST_90_DAYS:
        dateFilter = lastCalendarDays(now, 90);
        break;
      case PeriodFilter.THIS_YEAR:
        dateFilter = { gte: startOfYear(now), lte: endOfYear(now) };
        break;
      case PeriodFilter.CUSTOM:
        if (!startDate || !endDate) {
          throw new BadRequestException(
            'Pour une période personnalisée, les dates de début et de fin sont requises.',
          );
        }
        dateFilter = {
          gte: startOfDateInput(startDate),
          lte: endOfDateInput(endDate),
        };
        break;
      case PeriodFilter.ALL_TIME:
      default:
        dateFilter = {};
        break;
    }
    return dateFilter;
  }

  /**
   * Calcule la fenêtre immédiatement précédente de durée équivalente pour
   * produire une variation réelle période vs période (null pour ALL_TIME).
   */
  private getPreviousDateFilter(
    periodFilterDto: PeriodFilterDto,
  ): Prisma.DateTimeFilter | null {
    const { period, startDate, endDate } = periodFilterDto;
    const now = new Date();

    switch (period) {
      case PeriodFilter.THIS_MONTH: {
        const prev = subMonths(now, 1);
        return { gte: startOfMonth(prev), lte: endOfMonth(prev) };
      }
      case PeriodFilter.LAST_MONTH: {
        const prev = subMonths(now, 2);
        return { gte: startOfMonth(prev), lte: endOfMonth(prev) };
      }
      case PeriodFilter.LAST_7_DAYS: {
        const current = lastCalendarDays(now, 7);
        const start = current.gte;
        return { gte: subDays(start, 7), lt: start };
      }
      case PeriodFilter.LAST_30_DAYS: {
        const current = lastCalendarDays(now, 30);
        const start = current.gte;
        return { gte: subDays(start, 30), lt: start };
      }
      case PeriodFilter.LAST_90_DAYS: {
        const current = lastCalendarDays(now, 90);
        const start = current.gte;
        return { gte: subDays(start, 90), lt: start };
      }
      case PeriodFilter.THIS_YEAR: {
        const prev = subYears(now, 1);
        return { gte: startOfYear(prev), lte: endOfYear(prev) };
      }
      case PeriodFilter.CUSTOM: {
        if (!startDate || !endDate) return null;
        const start = startOfDateInput(startDate);
        const end = endOfDateInput(endDate);
        const durationMs = Math.max(1, end.getTime() - start.getTime());
        return {
          gte: new Date(start.getTime() - durationMs),
          lt: start,
        };
      }
      case PeriodFilter.ALL_TIME:
      default:
        return null;
    }
  }

  private computeDeltaPct(
    current: number,
    previous: number | null,
  ): number | null {
    if (previous === null || previous <= 0) return null;
    return Math.round(((current - previous) / previous) * 1000) / 10;
  }

  private mapProductionProgress(status: ProductionStatus): number {
    switch (status) {
      case ProductionStatus.PREPRESS:
        return 25;
      case ProductionStatus.PRINTING:
        return 55;
      case ProductionStatus.FINISHING:
        return 80;
      case ProductionStatus.READY_FOR_DELIVERY:
        return 100;
      default:
        return 0;
    }
  }

  /**
   * Resout la filiale effective a interroger a partir de l'utilisateur connecte
   * et d'un id de filiale optionnel demande en query param (drill-down super-admin).
   * Un utilisateur sans scope global est toujours force sur sa propre filiale.
   */
  private resolveSubsidiaryId(
    user: User,
    requestedSubsidiaryId?: string,
  ): string | undefined {
    const ctx = resolveScopeContext(user, [UserRole.FINANCIAL_DIRECTOR]);
    return resolveEffectiveSubsidiaryId(ctx, requestedSubsidiaryId);
  }

  /**
   * @param user Utilisateur connecté.
   * @param periodFilterDto Dto contenant le filtre de période.
   * @param requestedSubsidiaryId Filiale demandee en drill-down (ignoree si l'utilisateur n'a pas de scope global).
   * @returns Statistiques du Tableau de Bord global.
   */
  async getDashboardStats(
    user: User,
    periodFilterDto: PeriodFilterDto,
    requestedSubsidiaryId?: string,
  ) {
    const subsidiaryId = this.resolveSubsidiaryId(user, requestedSubsidiaryId);
    const subsidiaryFilter = subsidiaryId ? { subsidiaryId } : {};
    const dateFilter = this.getDateFilter(periodFilterDto);
    const prevDateFilter = this.getPreviousDateFilter(periodFilterDto);
    const where: Prisma.SaleWhereInput = {
      ...subsidiaryFilter,
      saleDate: dateFilter,
      status: 'PAID',
    };

    const [prevSalesResult, prevPurchasesResult, prevCustomersCount] =
      prevDateFilter
        ? await Promise.all([
            this.prisma.sale.aggregate({
              _sum: { totalPrice: true },
              where: {
                ...subsidiaryFilter,
                saleDate: prevDateFilter,
                status: 'PAID',
              },
            }),
            this.prisma.purchaseOrder.aggregate({
              _sum: { totalAmount: true },
              where: {
                ...subsidiaryFilter,
                orderDate: prevDateFilter,
                status: { not: PurchaseOrderStatus.CANCELLED },
              },
            }),
            this.prisma.contact.count({
              where: { ...subsidiaryFilter, since: prevDateFilter },
            }),
          ])
        : [null, null, null];

    const [
      totalSalesResult,
      totalPurchasesResult,
      newCustomersCount,
      treasuryResult,
      activeOrdersCount,
      stockItemsWithLevels,
      pendingBankTransactionsCount,
      pendingOrdersValidationCount,
      pendingPurchaseOrdersCount,
      overdueDebtsAgg,
      pendingAccountingRequestsCount,
      topSellingProductsRaw,
      productionOrdersRaw,
      upcomingDebtsRaw,
    ] = await Promise.all([
      this.prisma.sale.aggregate({
        _sum: { totalPrice: true },
        where,
      }),
      this.prisma.purchaseOrder.aggregate({
        _sum: { totalAmount: true },
        where: {
          ...subsidiaryFilter,
          orderDate: dateFilter,
          status: { not: PurchaseOrderStatus.CANCELLED },
        },
      }),
      this.prisma.contact.count({
        where: { ...subsidiaryFilter, since: dateFilter },
      }),
      this.prisma.treasuryAccount.aggregate({
        _sum: { balance: true },
        where: subsidiaryFilter,
      }),
      this.prisma.order.count({
        where: {
          ...subsidiaryFilter,
          status: {
            in: [
              OrderStatus.PENDING_VALIDATION,
              OrderStatus.NEW,
              OrderStatus.IN_PRODUCTION,
              OrderStatus.PENDING_DELIVERY,
            ],
          },
        },
      }),
      this.prisma.item.findMany({
        where: { type: 'STOCK_PRODUCT', isActive: true },
        select: {
          id: true,
          name: true,
          category: true,
          minThreshold: true,
          stockLevels: {
            where: subsidiaryId ? { subsidiaryId } : {},
            select: { stock: true, totalValue: true, averageCost: true },
          },
        },
      }),
      this.prisma.financialTransaction.count({
        where: { ...subsidiaryFilter, status: TransactionStatus.EN_ATTENTE },
      }),
      this.prisma.order.count({
        where: {
          ...subsidiaryFilter,
          status: { in: [OrderStatus.PENDING_VALIDATION, OrderStatus.NEW] },
        },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          ...subsidiaryFilter,
          status: {
            in: [
              PurchaseOrderStatus.ORDERED,
              PurchaseOrderStatus.PARTIALLY_RECEIVED,
            ],
          },
        },
      }),
      this.prisma.supplierDebt.aggregate({
        _count: { id: true },
        _sum: { amount: true },
        where: {
          ...subsidiaryFilter,
          status: { in: ['A_PAYER', 'PARTIELLEMENT_PAYE'] },
          dueDate: { lt: new Date() },
        },
      }),
      this.prisma.accountingAccessRequest.count({
        where: { status: 'PENDING' },
      }),
      this.prisma.sale.groupBy({
        by: ['productName'],
        _sum: { quantity: true, totalPrice: true },
        where,
        orderBy: { _sum: { totalPrice: 'desc' } },
        take: 5,
      }),
      this.prisma.order.findMany({
        where: {
          ...subsidiaryFilter,
          status: {
            in: [OrderStatus.IN_PRODUCTION, OrderStatus.PENDING_DELIVERY],
          },
        },
        select: {
          id: true,
          customerName: true,
          totalAmount: true,
          status: true,
          productionStatus: true,
          orderDate: true,
        },
        orderBy: { orderDate: 'desc' },
        take: 5,
      }),
      this.prisma.supplierDebt.findMany({
        where: {
          ...subsidiaryFilter,
          status: { in: ['A_PAYER', 'PARTIELLEMENT_PAYE'] },
        },
        select: {
          id: true,
          supplierName: true,
          invoiceId: true,
          dueDate: true,
          amount: true,
          status: true,
        },
        orderBy: { dueDate: 'asc' },
        take: 5,
      }),
    ]);

    const totalSales = (
      totalSalesResult._sum.totalPrice || new Prisma.Decimal(0)
    ).toNumber();
    const previousTotalSales = prevSalesResult
      ? (prevSalesResult._sum.totalPrice || new Prisma.Decimal(0)).toNumber()
      : null;
    const totalPurchases = (
      totalPurchasesResult._sum.totalAmount || new Prisma.Decimal(0)
    ).toNumber();
    const previousTotalPurchases = prevPurchasesResult
      ? (
          prevPurchasesResult._sum.totalAmount || new Prisma.Decimal(0)
        ).toNumber()
      : null;
    const netRevenue = totalSales;
    const treasuryTotal = (
      treasuryResult._sum.balance || new Prisma.Decimal(0)
    ).toNumber();

    const categoryMap = new Map<
      string,
      { itemCount: number; stockSum: number }
    >();
    let totalStockQuantity = 0;
    let totalStockValuation = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    const lowStockCandidates: {
      id: string;
      name: string;
      category: string;
      stock: number;
      minThreshold: number;
      gap: number;
    }[] = [];

    for (const item of stockItemsWithLevels) {
      const cat = item.category || 'Non catégorisé';
      const qty = item.stockLevels.reduce((s, l) => s + Number(l.stock), 0);
      totalStockQuantity += qty;
      totalStockValuation += item.stockLevels.reduce(
        (s, l) =>
          s +
          (Number(l.totalValue) > 0
            ? Number(l.totalValue)
            : Number(l.stock) * Number(l.averageCost || 0)),
        0,
      );

      const threshold =
        item.minThreshold != null ? Number(item.minThreshold) : 0;
      if (qty <= 0) {
        outOfStockCount += 1;
      }
      if (item.minThreshold != null && qty <= threshold) {
        lowStockCount += 1;
        lowStockCandidates.push({
          id: item.id,
          name: item.name,
          category: cat,
          stock: qty,
          minThreshold: threshold,
          gap: qty - threshold,
        });
      }

      const current = categoryMap.get(cat) ?? { itemCount: 0, stockSum: 0 };
      current.itemCount += 1;
      current.stockSum += qty;
      categoryMap.set(cat, current);
    }

    const hasRealStock = [...categoryMap.values()].some((v) => v.stockSum > 0);
    const stockByCategoryResult = [...categoryMap.entries()].map(
      ([category, { itemCount, stockSum }]) => ({
        category,
        _sum: { stock: hasRealStock ? stockSum : itemCount },
      }),
    );

    const lowStockAlerts = lowStockCandidates
      .sort((a, b) => a.gap - b.gap)
      .slice(0, 5)
      .map(({ id, name, category, stock, minThreshold }) => ({
        id,
        name,
        category,
        stock,
        minThreshold,
      }));

    const stockValue = new Prisma.Decimal(
      Math.round(totalStockValuation * 100) / 100,
    );

    // Performance des ventes (agrégation par jour)
    const subsidiarySqlFilter = subsidiaryId
      ? Prisma.sql`"subsidiary_id" = ${subsidiaryId}`
      : Prisma.sql`TRUE`;
    const salesPerformance: { date: string; sales: number }[] = await this
      .prisma.$queryRaw`
      SELECT
        TO_CHAR("sale_date", 'YYYY-MM-DD') as date,
        SUM("total_price")::float as sales
      FROM "sale"
      WHERE ${subsidiarySqlFilter}
        AND status = 'PAID'
        AND (${dateFilter.gte}::timestamp IS NULL OR "sale_date" >= ${dateFilter.gte}::timestamp)
        AND (${dateFilter.lte}::timestamp IS NULL OR "sale_date" <= ${dateFilter.lte}::timestamp)
      GROUP BY date
      ORDER BY date ASC;
    `;

    return {
      totalSales,
      netRevenue,
      salesDeltaPct: this.computeDeltaPct(totalSales, previousTotalSales),
      totalPurchases,
      purchasesDeltaPct: this.computeDeltaPct(
        totalPurchases,
        previousTotalPurchases,
      ),
      newCustomers: newCustomersCount,
      customersDeltaPct: this.computeDeltaPct(
        newCustomersCount,
        prevCustomersCount,
      ),
      treasuryTotal,
      activeOrdersCount,
      stockValue: stockValue.toNumber(),
      stockSummary: {
        totalItems: stockItemsWithLevels.length,
        totalQuantity: totalStockQuantity,
        lowStockCount,
        outOfStockCount,
      },
      alerts: {
        pendingBankTransactionsCount,
        pendingOrdersValidationCount,
        pendingPurchaseOrdersCount,
        lowStockCount,
        overdueSupplierDebtsCount: overdueDebtsAgg._count.id,
        overdueSupplierDebtsAmount: (
          overdueDebtsAgg._sum.amount || new Prisma.Decimal(0)
        ).toNumber(),
        pendingAccountingRequestsCount,
      },
      summaries: {
        topSellingProducts: topSellingProductsRaw.map((p) => ({
          productName: p.productName,
          quantity: p._sum.quantity ?? 0,
          revenue: p._sum.totalPrice?.toNumber() ?? 0,
        })),
        productionOrdersProgress: productionOrdersRaw.map((o) => ({
          id: o.id,
          reference: `#${o.id.slice(0, 8).toUpperCase()}`,
          customerName: o.customerName,
          totalAmount: o.totalAmount.toNumber(),
          status: o.status,
          productionStatus: o.productionStatus,
          progressPct: this.mapProductionProgress(o.productionStatus),
          orderDate: o.orderDate.toISOString(),
        })),
        upcomingSupplierDebts: upcomingDebtsRaw.map((d) => ({
          id: d.id,
          supplierName: d.supplierName,
          invoiceId: d.invoiceId,
          dueDate: d.dueDate.toISOString(),
          amount: d.amount.toNumber(),
          status: d.status,
        })),
        lowStockAlerts,
      },
      salesPerformance,
      stockDistribution: {},
      stockByCategory: stockByCategoryResult,
    };
  }

  /**
   * @param user Utilisateur connecté.
   * @param periodFilterDto Dto contenant le filtre de période.
   * @param requestedSubsidiaryId Filiale demandee en drill-down (ignoree si l'utilisateur n'a pas de scope global).
   * @returns Analyse des ventes.
   */
  async getSalesAnalysis(
    user: User,
    periodFilterDto: PeriodFilterDto,
    requestedSubsidiaryId?: string,
  ) {
    const subsidiaryId = this.resolveSubsidiaryId(user, requestedSubsidiaryId);
    const subsidiaryFilter = subsidiaryId ? { subsidiaryId } : {};
    const dateFilter = this.getDateFilter(periodFilterDto);
    const where: Prisma.SaleWhereInput = {
      ...subsidiaryFilter,
      saleDate: dateFilter,
      status: 'PAID',
    };

    // Chiffre d'affaires total (basé sur la table Sale)
    const totalRevenueResult = await this.prisma.sale.aggregate({
      _sum: { totalPrice: true },
      where: where,
    });

    // Nombre de commandes (en comptant directement dans la table Order)
    const orderCount = await this.prisma.order.count({
      where: {
        ...subsidiaryFilter,
        orderDate: dateFilter,
        status: { not: OrderStatus.CANCELLED },
      },
    });

    // Ventes à la caisse (ventes sans orderId)
    const cashSaleCount = await this.prisma.sale.count({
      where: { ...where, orderId: null },
    });

    const averageBasket =
      orderCount > 0
        ? (totalRevenueResult._sum.totalPrice || new Prisma.Decimal(0)).div(
            orderCount,
          )
        : new Prisma.Decimal(0);

    // Produits les plus vendus (basé sur la table Sale)
    const topSellingProducts = await this.prisma.sale.groupBy({
      by: ['productName'],
      _sum: { quantity: true, totalPrice: true },
      where: where,
      orderBy: { _sum: { quantity: 'desc' } },
      take: 5,
    });

    // Répartition des ventes par catégorie de produits
    // On utilise une requête SQL brute pour joindre `Sale` et `Item` afin d'accéder à la catégorie.
    // Le catalogue de services étant désormais global (sans filiale), le filtre filiale
    // porte uniquement sur `s.subsidiary_id` — la jointure ne peut plus filtrer sur `p.subsidiary_id`.
    const subsidiarySqlFilter = subsidiaryId
      ? Prisma.sql`s.subsidiary_id = ${subsidiaryId}`
      : Prisma.sql`TRUE`;
    const salesByCategory: { category: string; total: number }[] = await this
      .prisma.$queryRaw`
      SELECT
        p.category as "category",
        SUM(s.total_price)::float as total
      FROM "sale" s -- Utilisation de LOWER() pour une jointure insensible à la casse
      JOIN "items" p ON LOWER(s.product_name) = LOWER(p.name)
      WHERE ${subsidiarySqlFilter}
        AND (${dateFilter.gte}::timestamp IS NULL OR s.sale_date >= ${dateFilter.gte}::timestamp)
        AND (${dateFilter.lte}::timestamp IS NULL OR s.sale_date <= ${dateFilter.lte}::timestamp)
      GROUP BY p.category
      ORDER BY total DESC;
    `;

    // Top 5 des meilleurs clients
    const topCustomers = await this.prisma.sale.groupBy({
      by: ['customerId', 'customerName'],
      where: where,
      _sum: {
        totalPrice: true,
      },
      orderBy: {
        _sum: {
          totalPrice: 'desc',
        },
      },
      take: 5,
    });

    return {
      totalRevenue: totalRevenueResult._sum.totalPrice?.toNumber() ?? 0,
      orderCount,
      cashSaleCount,
      averageBasket: averageBasket.toNumber(),
      topSellingProducts,
      salesByCategory,
      topCustomers: topCustomers.map((c) => ({
        customerId: c.customerId,
        customerName: c.customerName,
        totalSpent: c._sum.totalPrice?.toNumber() ?? 0,
      })),
    };
  }

  /**
   * @param user Utilisateur connecté.
   * @param periodFilterDto Dto contenant le filtre de période.
   * @param requestedSubsidiaryId Filiale demandee en drill-down (ignoree si l'utilisateur n'a pas de scope global).
   * @returns Analyse des achats.
   */
  async getPurchaseAnalysis(
    user: User,
    periodFilterDto: PeriodFilterDto,
    requestedSubsidiaryId?: string,
  ) {
    const subsidiaryId = this.resolveSubsidiaryId(user, requestedSubsidiaryId);
    const subsidiaryFilter = subsidiaryId ? { subsidiaryId } : {};
    const dateFilter = this.getDateFilter(periodFilterDto);
    const where: Prisma.PurchaseOrderWhereInput = {
      ...subsidiaryFilter,
      orderDate: dateFilter,
    };

    const totalPurchaseValueResult = await this.prisma.purchaseOrder.aggregate({
      _sum: { totalAmount: true },
      where,
    });

    const totalOrders = await this.prisma.purchaseOrder.count({ where });

    const averageOrderValue =
      totalOrders > 0
        ? (
            totalPurchaseValueResult._sum.totalAmount || new Prisma.Decimal(0)
          ).div(totalOrders)
        : new Prisma.Decimal(0);

    const spendingBySupplier = await this.prisma.purchaseOrder.groupBy({
      by: ['supplierId', 'supplierName'],
      _sum: { totalAmount: true },
      where,
      orderBy: { _sum: { totalAmount: 'desc' } },
    });

    const topPurchasedProducts = await this.prisma.purchaseOrderItem.groupBy({
      by: ['productId', 'productName'],
      _sum: { quantity: true },
      where: { purchaseOrder: where },
      orderBy: { _sum: { quantity: 'desc' } },
      take: 5,
    });

    const subsidiarySqlFilter = subsidiaryId
      ? Prisma.sql`"subsidiary_id" = ${subsidiaryId}`
      : Prisma.sql`TRUE`;
    const purchaseHistory: { date: string; total: number }[] = await this.prisma
      .$queryRaw`
      SELECT
        TO_CHAR("order_date", 'YYYY-MM-DD') as date,
        SUM("total_amount")::float as total
      FROM "purchase_orders"
      WHERE ${subsidiarySqlFilter}
        AND status != 'CANCELLED'
        AND (${dateFilter.gte}::timestamp IS NULL OR "order_date" >= ${dateFilter.gte}::timestamp)
        AND (${dateFilter.lte}::timestamp IS NULL OR "order_date" <= ${dateFilter.lte}::timestamp)
      GROUP BY date
      ORDER BY date ASC;
    `;

    return {
      totalPurchaseValue:
        totalPurchaseValueResult._sum.totalAmount?.toNumber() ?? 0,
      totalOrders,
      averageOrderValue: averageOrderValue.toNumber(),
      spendingBySupplier: spendingBySupplier.map((s) => ({
        ...s,
        _sum: { totalAmount: s._sum.totalAmount?.toNumber() ?? 0 },
      })),
      topPurchasedProducts,
      purchaseHistory,
    };
  }
}
