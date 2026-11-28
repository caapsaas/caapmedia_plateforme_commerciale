import { api } from '../api';

/**
 * Périodes de filtrage disponibles - valeurs (pas les clés) de l'enum
 * PeriodFilter du backend (backend/src/statistics/analytics/dto/period-filter.dto.ts),
 * validees via class-validator @IsEnum: doivent matcher exactement, en
 * minuscules ('all_time', pas 'ALL_TIME').
 */
export type PeriodFilter = 'all_time' | 'this_month' | 'last_month' | 'last_7_days' | 'last_30_days' | 'last_90_days' | 'this_year' | 'custom';

/**
 * DTO pour le filtrage par période.
 * Correspond à PeriodFilterDto du backend.
 */
export interface PeriodFilterDto {
    period: PeriodFilter;
    startDate?: string; // ISO Date string
    endDate?: string;   // ISO Date string
}

// --- Interfaces for Return Types ---

export interface SalesPerformanceData {
    date: string;
    sales: number;
}

export interface StockByCategoryData {
    category: string;
    _sum: {
        stock: number | null;
    };
}

export interface DashboardStockSummary {
    totalItems: number;
    totalQuantity: number;
    lowStockCount: number;
    outOfStockCount: number;
}

export interface DashboardAlerts {
    pendingBankTransactionsCount: number;
    pendingOrdersValidationCount: number;
    pendingPurchaseOrdersCount: number;
    lowStockCount: number;
    overdueSupplierDebtsCount: number;
    overdueSupplierDebtsAmount: number;
    pendingAccountingRequestsCount: number;
}

export interface DashboardSummaries {
    topSellingProducts: {
        productName: string;
        quantity: number;
        revenue: number;
    }[];
    productionOrdersProgress: {
        id: string;
        reference: string;
        customerName: string;
        totalAmount: number;
        status: string;
        productionStatus: string;
        progressPct: number;
        orderDate: string;
    }[];
    upcomingSupplierDebts: {
        id: string;
        supplierName: string;
        invoiceId: string;
        dueDate: string;
        amount: number;
        status: string;
    }[];
    lowStockAlerts: {
        id: string;
        name: string;
        category: string;
        stock: number;
        minThreshold: number;
    }[];
}

export interface DashboardStats {
    totalSales: number;
    netRevenue: number;
    salesDeltaPct?: number | null;
    totalPurchases?: number;
    purchasesDeltaPct?: number | null;
    newCustomers: number;
    customersDeltaPct?: number | null;
    treasuryTotal?: number;
    activeOrdersCount?: number;
    stockValue: number;
    stockSummary?: DashboardStockSummary;
    alerts?: DashboardAlerts;
    summaries?: DashboardSummaries;
    salesPerformance: SalesPerformanceData[];
    stockDistribution: Record<string, number>;
    stockByCategory: StockByCategoryData[];
}

export interface TopSellingProduct {
    productName: string;
    _sum: {
        quantity: number | null;
        totalPrice: number | null;
    };
}

export interface SalesByCategory {
    category: string;
    total: number;
}

export interface TopCustomer {
    customerId: string;
    customerName: string;
    totalSpent: number;
}

export interface SalesAnalysis {
    totalRevenue: number;
    orderCount: number;
    cashSaleCount: number;
    averageBasket: number;
    topSellingProducts: TopSellingProduct[];
    salesByCategory: SalesByCategory[];
    topCustomers: TopCustomer[];
}

export interface SpendingBySupplier {
    supplierId: string;
    supplierName: string;
    _sum: {
        totalAmount: number;
    };
}

export interface TopPurchasedProduct {
    productId: string;
    productName: string;
    _sum: {
        quantity: number | null;
    };
}

export interface PurchaseAnalysis {
    totalPurchaseValue: number;
    totalOrders: number;
    averageOrderValue: number;
    spendingBySupplier: SpendingBySupplier[];
    topPurchasedProducts: TopPurchasedProduct[];
}

// --- API Functions ---

/**
 * Récupère les statistiques du tableau de bord.
 * @param subsidiaryId Filiale ciblée (drill-down). Ignoré par le backend si
 * l'utilisateur n'a pas de scope global (SUPER_ADMIN/FINANCIAL_DIRECTOR) -
 * omis ou vide, un utilisateur à scope global obtient la vue consolidée.
 */
export const getDashboardStats = async (query: PeriodFilterDto, subsidiaryId?: string): Promise<DashboardStats> => {
    const { data } = await api.get<DashboardStats>('/analytics/dashboard', { params: { ...query, subsidiaryId } });
    return data;
};

export const getSalesAnalysis = async (query: PeriodFilterDto, subsidiaryId?: string): Promise<SalesAnalysis> => {
    const { data } = await api.get<SalesAnalysis>('/analytics/sales', { params: { ...query, subsidiaryId } });
    return data;
};

export const getPurchaseAnalysis = async (query: PeriodFilterDto, subsidiaryId?: string): Promise<PurchaseAnalysis> => {
    const { data } = await api.get<PurchaseAnalysis>('/analytics/purchases', { params: { ...query, subsidiaryId } });
    return data;
};