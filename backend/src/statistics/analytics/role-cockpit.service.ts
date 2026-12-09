import { Injectable } from '@nestjs/common';
import {
  AccountType,
  AdvanceLoanStatus,
  AttendanceStatus,
  CashRemittanceStatus,
  CrmTaskStatus,
  DebtStatus,
  EmployeeStatus,
  EquipmentStatus,
  LeaveRequestStatus,
  NeedRequestStatus,
  OpportunityStage,
  OrderStatus,
  PaymentStatus,
  PayrollStatus,
  Prisma,
  ProductionStatus,
  ProformaStatus,
  PurchaseOrderStatus,
  RaciRole,
  RaciStepStatus,
  RegularizationStatus,
  TaxDeclarationStatus,
  TransactionStatus,
  TransactionType,
  User,
  UserRole,
} from '@prisma/client';
import { startOfDay } from 'date-fns';
import { overdueInstallmentsAmount } from 'src/ecommerce/orders/order-installments';
import { PrismaService } from 'src/common/utils/prisma/prisma.service';
import {
  resolveEffectiveSubsidiaryId,
  resolveScopeContext,
} from 'src/common/utils/subsidiary-scope';

export interface CockpitKpi {
  key: string;
  label: string;
  value: number;
  formatted: string;
  hint?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'brand';
  link?: string;
}

export interface CockpitActionItem {
  id: string;
  title: string;
  detail: string;
  severity: 'danger' | 'warning' | 'info';
  count?: number;
  category: string;
  link: string;
  raciRole?: 'R' | 'A' | 'C' | 'I';
  dueDate?: string | null;
}

export interface CockpitChartSeries {
  id: string;
  title: string;
  subtitle?: string;
  kind: 'area' | 'bar' | 'donut';
  xKey: string;
  series: { key: string; label: string; color: string }[];
  data: Record<string, string | number>[];
}

export interface RoleCockpitPayload {
  role: UserRole;
  subsidiaryId?: string;
  kpis: CockpitKpi[];
  actions: CockpitActionItem[];
  raciCounts: { R: number; A: number; C: number; I: number; overdue: number };
  charts: CockpitChartSeries[];
}

const fcfa = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} FCFA`;

@Injectable()
export class RoleCockpitService {
  constructor(private readonly prisma: PrismaService) {}

  async getCockpit(
    user: User,
    requestedSubsidiaryId?: string,
  ): Promise<RoleCockpitPayload> {
    const activeRole = user.activeRole ?? user.userRole;
    const ctx = resolveScopeContext(user, [UserRole.FINANCIAL_DIRECTOR]);
    const subsidiaryId = resolveEffectiveSubsidiaryId(
      ctx,
      requestedSubsidiaryId,
    );
    const subFilter = subsidiaryId ? { subsidiaryId } : {};

    const [raciCounts, raciActions] = await this.loadUserRaciSummary(
      user.id,
      subsidiaryId,
    );

    let roleData: {
      kpis: CockpitKpi[];
      actions: CockpitActionItem[];
      charts: CockpitChartSeries[];
    };

    switch (activeRole) {
      case UserRole.FINANCIAL_DIRECTOR:
        roleData = await this.buildFinancialDirectorCockpit(subFilter);
        break;
      case UserRole.COMMERCIAL:
        roleData = await this.buildCommercialCockpit(subFilter, user.id);
        break;
      case UserRole.CAISSIER:
        roleData = await this.buildCashierCockpit(subFilter, user.id);
        break;
      case UserRole.PRODUCTION_DIRECTOR:
        roleData = await this.buildProductionCockpit(subFilter);
        break;
      case UserRole.PURCHASING_MANAGER:
        roleData = await this.buildPurchasingCockpit(subFilter);
        break;
      case UserRole.HR_MANAGER:
        roleData = await this.buildHrCockpit(subFilter);
        break;
      case UserRole.SUPER_ADMIN:
      case UserRole.ADMIN:
        roleData = await this.buildExecutiveCockpit(subFilter);
        break;
      default:
        // Rôle sans cockpit métier (secrétariat, pré-embauche…) : jamais les
        // indicateurs de direction, seulement ses propres actions RACI.
        roleData = { kpis: [], actions: [], charts: [] };
        break;
    }

    return {
      role: activeRole,
      subsidiaryId,
      kpis: roleData.kpis,
      actions: [...roleData.actions, ...raciActions],
      raciCounts,
      charts: roleData.charts,
    };
  }

  async getRaciMetrics(user: User, requestedSubsidiaryId?: string) {
    const ctx = resolveScopeContext(user, [UserRole.FINANCIAL_DIRECTOR]);
    const subsidiaryId = resolveEffectiveSubsidiaryId(
      ctx,
      requestedSubsidiaryId,
    );
    const matrixWhere: Prisma.RaciMatrixWhereInput = subsidiaryId
      ? { subsidiaryId }
      : {};

    const [assignments, steps, blockedConsultations] = await Promise.all([
      this.prisma.raciAssignment.findMany({
        where: {
          role: { in: [RaciRole.R, RaciRole.A] },
          step: {
            status: { not: RaciStepStatus.APPROVED },
            matrix: matrixWhere,
          },
        },
        include: {
          user: { select: { id: true, userName: true } },
        },
      }),
      this.prisma.raciStep.findMany({
        where: { matrix: matrixWhere },
        select: {
          id: true,
          status: true,
          dueDate: true,
          submittedAt: true,
          approvedAt: true,
        },
      }),
      this.prisma.raciStep.count({
        where: {
          matrix: matrixWhere,
          blockingConsultation: true,
          status: RaciStepStatus.CONSULTATION_OPEN,
        },
      }),
    ]);

    const workloadMap = new Map<
      string,
      { userId: string; userName: string; R: number; A: number; total: number }
    >();
    for (const a of assignments) {
      const entry = workloadMap.get(a.userId) ?? {
        userId: a.userId,
        userName: a.user.userName,
        R: 0,
        A: 0,
        total: 0,
      };
      if (a.role === RaciRole.R) entry.R += 1;
      if (a.role === RaciRole.A) entry.A += 1;
      entry.total += 1;
      workloadMap.set(a.userId, entry);
    }

    const approvedWithDates = steps.filter(
      (s) => s.approvedAt && s.submittedAt,
    );
    const avgApprovalHours =
      approvedWithDates.length > 0
        ? Math.round(
            (approvedWithDates.reduce(
              (s, st) =>
                s +
                (st.approvedAt.getTime() - st.submittedAt.getTime()) / 3600_000,
              0,
            ) /
              approvedWithDates.length) *
              10,
          ) / 10
        : 0;

    const stepsWithDue = steps.filter(
      (s) => s.dueDate && s.status === RaciStepStatus.APPROVED && s.approvedAt,
    );
    const onTimeCount = stepsWithDue.filter(
      (s) => s.approvedAt <= s.dueDate,
    ).length;
    const onTimeRatePct =
      stepsWithDue.length > 0
        ? Math.round((onTimeCount / stepsWithDue.length) * 1000) / 10
        : 100;

    return {
      workloadByUser: [...workloadMap.values()].sort(
        (a, b) => b.total - a.total,
      ),
      avgApprovalHours,
      onTimeRatePct,
      blockedConsultations,
      totalOpenSteps: steps.filter((s) => s.status !== RaciStepStatus.APPROVED)
        .length,
    };
  }

  private async loadUserRaciSummary(userId: string, subsidiaryId?: string) {
    const assignments = await this.prisma.raciAssignment.findMany({
      where: {
        OR: [{ userId }, { delegatedToUserId: userId }],
        step: {
          status: { not: RaciStepStatus.APPROVED },
          ...(subsidiaryId ? { matrix: { subsidiaryId } } : {}),
        },
      },
      include: {
        step: {
          include: {
            matrix: {
              select: {
                title: true,
                projectId: true,
                orderId: true,
                meetingId: true,
              },
            },
          },
        },
      },
    });

    const now = new Date();
    const counts = { R: 0, A: 0, C: 0, I: 0, overdue: 0 };
    const actions: CockpitActionItem[] = [];
    const seen = new Set<string>();

    for (const a of assignments) {
      counts[a.role] += 1;
      const isOverdue = Boolean(a.step.dueDate && a.step.dueDate < now);
      if (isOverdue) counts.overdue += 1;
      if (seen.has(a.stepId)) continue;
      seen.add(a.stepId);
      actions.push({
        id: `raci-${a.stepId}`,
        title: `[${a.role}] ${a.step.title}`,
        detail: `${a.step.matrix.title} · ${a.step.status}`,
        severity: isOverdue ? 'danger' : a.role === 'A' ? 'warning' : 'info',
        category: 'RACI',
        link: '/dashboard/projects-raci',
        raciRole: a.role,
        dueDate: a.step.dueDate ? a.step.dueDate.toISOString() : null,
      });
    }

    return [counts, actions.slice(0, 8)] as const;
  }

  // ── 1. SUPER ADMIN / ADMIN ──────────────────────────────────────────────────
  private async buildExecutiveCockpit(subFilter: { subsidiaryId?: string }) {
    const now = new Date();
    const startYear = new Date(now.getFullYear(), now.getMonth() - 11, 1);

    const [
      invoicesAgg,
      treasuryAgg,
      stockLevels,
      overdueInvoicesAgg,
      purchasesAgg,
      pendingNeeds,
      pendingBankTx,
      discrepancyRemittances,
      pendingAccounting,
      delayedOrders,
      txHistory,
      arBuckets,
      apBuckets,
    ] = await Promise.all([
      this.prisma.customerInvoice.aggregate({
        _sum: { netToPay: true, amountPaid: true },
        where: subFilter,
      }),
      this.prisma.treasuryAccount.aggregate({
        _sum: { balance: true },
        where: subFilter,
      }),
      this.prisma.itemStock.findMany({
        where: subFilter,
        select: { stock: true, totalValue: true, averageCost: true },
      }),
      this.prisma.customerInvoice.aggregate({
        _sum: { netToPay: true, amountPaid: true },
        where: {
          ...subFilter,
          dueDate: { lt: now },
          status: { in: ['ISSUED', 'PARTIALLY_PAID'] },
        },
      }),
      this.prisma.purchaseOrder.aggregate({
        _sum: { totalAmount: true },
        where: { ...subFilter, status: { not: PurchaseOrderStatus.CANCELLED } },
      }),
      this.prisma.needRequest.count({
        where: { ...subFilter, status: NeedRequestStatus.PENDING },
      }),
      this.prisma.financialTransaction.count({
        where: { ...subFilter, status: TransactionStatus.EN_ATTENTE },
      }),
      this.prisma.cashRemittance.count({
        where: {
          ...subFilter,
          status: CashRemittanceStatus.RECEIVED_WITH_DISCREPANCY,
        },
      }),
      // La demande n'a pas de filiale propre : celle du demandeur fait foi.
      this.prisma.accountingAccessRequest.count({
        where: {
          status: 'PENDING',
          ...(subFilter.subsidiaryId
            ? { user: { subsidiaryId: subFilter.subsidiaryId } }
            : {}),
        },
      }),
      this.prisma.order.count({
        where: {
          ...subFilter,
          promisedDeliveryDate: { lt: now },
          status: {
            notIn: [
              OrderStatus.DELIVERED,
              OrderStatus.COMPLETED,
              OrderStatus.CANCELLED,
            ],
          },
        },
      }),
      this.prisma.financialTransaction.findMany({
        where: {
          ...subFilter,
          status: TransactionStatus.VALIDE,
          transactionDate: { gte: startYear },
        },
        select: {
          transactionDate: true,
          financialTransactionType: true,
          amount: true,
        },
      }),
      this.computeReceivablesBuckets(subFilter, now),
      this.computePayablesBuckets(subFilter, now),
    ]);

    const invoiced = Number(invoicesAgg._sum.netToPay ?? 0);
    const collected = Number(invoicesAgg._sum.amountPaid ?? 0);
    const purchaseTotal = Number(purchasesAgg._sum.totalAmount ?? 0);
    const grossMarginPct =
      invoiced > 0
        ? Math.round(((invoiced - purchaseTotal) / invoiced) * 1000) / 10
        : 0;
    const stockValue = stockLevels.reduce(
      (s, l) =>
        s +
        (Number(l.totalValue) > 0
          ? Number(l.totalValue)
          : Number(l.stock) * Number(l.averageCost || 0)),
      0,
    );
    const overdueReceivables = Math.max(
      0,
      Number(overdueInvoicesAgg._sum.netToPay ?? 0) -
        Number(overdueInvoicesAgg._sum.amountPaid ?? 0),
    );
    const treasury = Number(treasuryAgg._sum.balance ?? 0);

    const kpis: CockpitKpi[] = [
      {
        key: 'invoiced_collected',
        label: 'CA facturé / encaissé',
        value: invoiced,
        formatted: fcfa(invoiced),
        hint: `Encaissé : ${fcfa(collected)}`,
        tone: 'brand',
        link: '/dashboard/sales',
      },
      {
        key: 'treasury',
        label: 'Trésorerie disponible',
        value: treasury,
        formatted: fcfa(treasury),
        hint: 'Banques + Coffres + Caisses',
        tone: 'success',
        link: '/dashboard/treasury',
      },
      {
        key: 'gross_margin',
        label: 'Marge brute opérationnelle',
        value: grossMarginPct,
        formatted: `${grossMarginPct} %`,
        tone: grossMarginPct >= 20 ? 'success' : 'warning',
        link: '/dashboard/finance',
      },
      {
        key: 'stock_value',
        label: 'Valeur du stock (CMP)',
        value: stockValue,
        formatted: fcfa(stockValue),
        tone: 'default',
        link: '/dashboard/stock',
      },
      {
        key: 'overdue_receivables',
        label: 'Créances clients échues',
        value: overdueReceivables,
        formatted: fcfa(overdueReceivables),
        tone: overdueReceivables > 0 ? 'danger' : 'success',
        link: '/dashboard/finance',
      },
    ];

    const actions: CockpitActionItem[] = [];
    if (pendingNeeds > 0) {
      actions.push({
        id: 'exec-needs',
        title: `${pendingNeeds} expression(s) de besoin en attente`,
        detail: 'Besoins soumis attendant approbation',
        severity: 'warning',
        count: pendingNeeds,
        category: 'Achats',
        link: '/dashboard/need-requests',
      });
    }
    if (pendingBankTx > 0) {
      actions.push({
        id: 'exec-bank',
        title: `${pendingBankTx} opération(s) bancaire(s) à double-valider`,
        detail: 'Validation Maker-Checker requise',
        severity: 'danger',
        count: pendingBankTx,
        category: 'Trésorerie',
        link: '/dashboard/finance',
      });
    }
    if (discrepancyRemittances > 0) {
      actions.push({
        id: 'exec-remit',
        title: `${discrepancyRemittances} remise(s) de caisse avec écart`,
        detail: 'Écart caisse / coffre à régulariser',
        severity: 'danger',
        count: discrepancyRemittances,
        category: 'Caisse',
        link: '/dashboard/finance',
      });
    }
    if (pendingAccounting > 0) {
      actions.push({
        id: 'exec-acc',
        title: `${pendingAccounting} demande(s) d’accès comptable JIT`,
        detail: 'Accès temporaire comptabilité à arbitrer',
        severity: 'info',
        count: pendingAccounting,
        category: 'Gouvernance',
        link: '/dashboard/accounting-access-requests',
      });
    }
    if (delayedOrders > 0) {
      actions.push({
        id: 'exec-orders',
        title: `${delayedOrders} commande(s) en retard de livraison`,
        detail: 'Date promise dépassée',
        severity: 'warning',
        count: delayedOrders,
        category: 'Production',
        link: '/dashboard/sales',
      });
    }

    const monthlyMap = new Map<
      string,
      { month: string; inflows: number; outflows: number }
    >();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyMap.set(key, { month: key, inflows: 0, outflows: 0 });
    }
    for (const tx of txHistory) {
      const key = tx.transactionDate.toISOString().slice(0, 7);
      const bucket = monthlyMap.get(key);
      if (!bucket) continue;
      if (tx.financialTransactionType === TransactionType.RECETTE) {
        bucket.inflows += Number(tx.amount);
      } else if (tx.financialTransactionType === TransactionType.DEPENSE) {
        bucket.outflows += Number(tx.amount);
      }
    }

    const charts: CockpitChartSeries[] = [
      {
        id: 'cashflow_12m',
        title: 'Cash-flow réel sur 12 mois',
        subtitle: 'Encaissements vs Décaissements validés',
        kind: 'bar',
        xKey: 'month',
        series: [
          { key: 'inflows', label: 'Encaissements', color: '#16a34a' },
          { key: 'outflows', label: 'Décaissements', color: '#dc2626' },
        ],
        data: [...monthlyMap.values()],
      },
      {
        id: 'aged_balance',
        title: 'Balance âgée créances vs dettes',
        subtitle: 'Répartition par tranche de retard',
        kind: 'bar',
        xKey: 'bucket',
        series: [
          { key: 'receivables', label: 'Créances clients', color: '#84cc16' },
          { key: 'payables', label: 'Dettes fournisseurs', color: '#f59e0b' },
        ],
        data: ['0-30j', '31-60j', '61-90j', '+90j'].map((bucket) => ({
          bucket,
          receivables: Math.round(arBuckets[bucket] ?? 0),
          payables: Math.round(apBuckets[bucket] ?? 0),
        })),
      },
    ];

    return { kpis, actions, charts };
  }

  // ── 2. DIRECTEUR FINANCIER ──────────────────────────────────────────────────
  private async buildFinancialDirectorCockpit(subFilter: {
    subsidiaryId?: string;
  }) {
    const now = new Date();
    const soon = new Date(now.getTime() + 7 * 86400_000);
    const [
      safesAgg,
      expenseBoxAgg,
      receivablesAgg,
      overdueSupplierDebtsAgg,
      pendingTaxes,
      submittedRemittances,
      approvedNeedsToPay,
      dueTaxesSoon,
      expensesByCat,
      arBuckets,
      apBuckets,
    ] = await Promise.all([
      this.prisma.treasuryAccount.aggregate({
        _sum: { balance: true },
        where: { ...subFilter, accountType: AccountType.SAFE },
      }),
      this.prisma.treasuryAccount.aggregate({
        _sum: { balance: true },
        where: { ...subFilter, accountType: AccountType.EXPENSE_BOX },
      }),
      this.prisma.customerInvoice.aggregate({
        _sum: { netToPay: true, amountPaid: true },
        where: { ...subFilter, status: { in: ['ISSUED', 'PARTIALLY_PAID'] } },
      }),
      this.prisma.supplierDebt.aggregate({
        _sum: { amount: true },
        where: {
          ...subFilter,
          dueDate: { lt: now },
          status: {
            in: [
              DebtStatus.A_PAYER,
              DebtStatus.EN_ATTENTE,
              DebtStatus.PARTIELLEMENT_PAYE,
            ],
          },
        },
      }),
      this.prisma.taxDeclaration.findMany({
        where: {
          ...subFilter,
          status: { not: TaxDeclarationStatus.PAID },
        },
        select: { type: true, totalDue: true, calculatedAmount: true },
      }),
      this.prisma.cashRemittance.count({
        where: { ...subFilter, status: CashRemittanceStatus.SUBMITTED },
      }),
      this.prisma.needRequest.count({
        where: { ...subFilter, status: NeedRequestStatus.APPROVED },
      }),
      this.prisma.taxDeclaration.count({
        where: {
          ...subFilter,
          dueDate: { lte: soon },
          status: { not: TaxDeclarationStatus.PAID },
        },
      }),
      this.prisma.expenseRecord.groupBy({
        by: ['category'],
        _sum: { amount: true },
        where: subFilter,
      }),
      this.computeReceivablesBuckets(subFilter, now),
      this.computePayablesBuckets(subFilter, now),
    ]);

    const safeAndBox =
      Number(safesAgg._sum.balance ?? 0) +
      Number(expenseBoxAgg._sum.balance ?? 0);
    const receivables = Math.max(
      0,
      Number(receivablesAgg._sum.netToPay ?? 0) -
        Number(receivablesAgg._sum.amountPaid ?? 0),
    );
    const overdueSuppliers = Math.max(
      0,
      Number(overdueSupplierDebtsAgg._sum.amount ?? 0),
    );
    const vatDue = pendingTaxes
      .filter((t) => t.type === 'TVA_NETTE')
      .reduce((s, t) => s + Number(t.totalDue || t.calculatedAmount || 0), 0);
    const socialFiscalDue = pendingTaxes
      .filter((t) => t.type !== 'TVA_NETTE')
      .reduce((s, t) => s + Number(t.totalDue || t.calculatedAmount || 0), 0);

    const kpis: CockpitKpi[] = [
      {
        key: 'safe_box',
        label: 'Coffre + Caisse Dépense',
        value: safeAndBox,
        formatted: fcfa(safeAndBox),
        tone: 'success',
        link: '/dashboard/finance',
      },
      {
        key: 'receivables',
        label: 'Créances clients à recouvrer',
        value: receivables,
        formatted: fcfa(receivables),
        tone: 'warning',
        link: '/dashboard/sales',
      },
      {
        key: 'overdue_suppliers',
        label: 'Dettes fournisseurs échues',
        value: overdueSuppliers,
        formatted: fcfa(overdueSuppliers),
        tone: overdueSuppliers > 0 ? 'danger' : 'success',
        link: '/dashboard/purchasing',
      },
      {
        key: 'vat_due',
        label: 'TVA nette à payer',
        value: vatDue,
        formatted: fcfa(vatDue),
        tone: 'default',
        link: '/dashboard/accountings',
      },
      {
        key: 'social_fiscal',
        label: 'Charges DGI / CNPS dues',
        value: socialFiscalDue,
        formatted: fcfa(socialFiscalDue),
        tone: socialFiscalDue > 0 ? 'warning' : 'success',
        link: '/dashboard/accountings',
      },
    ];

    const actions: CockpitActionItem[] = [];
    if (submittedRemittances > 0) {
      actions.push({
        id: 'daf-remit',
        title: `${submittedRemittances} remise(s) de caisse à réceptionner`,
        detail: 'Confirmation du comptage coffre en attente',
        severity: 'warning',
        count: submittedRemittances,
        category: 'Trésorerie',
        link: '/dashboard/finance',
      });
    }
    if (approvedNeedsToPay > 0) {
      actions.push({
        id: 'daf-needs',
        title: `${approvedNeedsToPay} besoin(s) approuvé(s) à payer`,
        detail: 'En attente de décaissement',
        severity: 'warning',
        count: approvedNeedsToPay,
        category: 'Dépenses',
        link: '/dashboard/need-requests',
      });
    }
    if (dueTaxesSoon > 0) {
      actions.push({
        id: 'daf-tax',
        title: `${dueTaxesSoon} échéance(s) fiscale(s)/CNPS proche(s)`,
        detail: 'Échéance dans les 7 jours ou en retard',
        severity: 'danger',
        count: dueTaxesSoon,
        category: 'Fiscalité',
        link: '/dashboard/accountings',
      });
    }

    const charts: CockpitChartSeries[] = [
      {
        id: 'expenses_category',
        title: 'Répartition des charges par catégorie',
        kind: 'donut',
        xKey: 'name',
        series: [{ key: 'value', label: 'Montant', color: '#4d6100' }],
        data: expensesByCat.map((c) => ({
          name: c.category,
          value: Math.round(Number(c._sum.amount ?? 0)),
        })),
      },
      {
        id: 'daf_aged_balance',
        title: 'Balance âgée clients vs fournisseurs',
        kind: 'bar',
        xKey: 'bucket',
        series: [
          { key: 'receivables', label: 'Clients', color: '#84cc16' },
          { key: 'payables', label: 'Fournisseurs', color: '#ef4444' },
        ],
        data: ['0-30j', '31-60j', '61-90j', '+90j'].map((bucket) => ({
          bucket,
          receivables: Math.round(arBuckets[bucket] ?? 0),
          payables: Math.round(apBuckets[bucket] ?? 0),
        })),
      },
    ];

    return { kpis, actions, charts };
  }

  // Reste dû des échéances dépassées sur les commandes non soldées du commercial.
  private async overdueInstallments(
    subFilter: { subsidiaryId?: string },
    userId: string,
  ) {
    const now = new Date();
    const orders = await this.prisma.order.findMany({
      where: {
        ...subFilter,
        salesRepId: userId,
        status: { not: OrderStatus.CANCELLED },
        paymentStatus: {
          in: [PaymentStatus.UNPAID, PaymentStatus.PARTIALLY_PAID],
        },
        installments: { some: { dueDate: { lt: startOfDay(now) } } },
      },
      select: {
        amountPaid: true,
        installments: { orderBy: { sequence: 'asc' } },
      },
    });
    const amounts = orders.map((order) =>
      overdueInstallmentsAmount(order.installments, order.amountPaid, now),
    );
    return {
      amount: amounts.reduce((sum, value) => sum + value.toNumber(), 0),
      orders: amounts.filter((value) => value.gt(0)).length,
    };
  }

  // ── 3. COMMERCIAL ───────────────────────────────────────────────────────────
  private async buildCommercialCockpit(
    subFilter: { subsidiaryId?: string },
    userId: string,
  ) {
    const now = new Date();
    const in5Days = new Date(now.getTime() + 5 * 86400_000);
    const startMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      opportunities,
      proformasCount,
      convertedProformas,
      myMonthOrdersAgg,
      myUnpaidAgg,
      expiringProformas,
      revisionOrders,
      overdueTasks,
      readyDelivery,
      leadsCount,
    ] = await Promise.all([
      this.prisma.opportunity.findMany({
        where: { ...subFilter, userId },
        select: { stage: true, opportunityValue: true },
      }),
      this.prisma.proforma.count({
        where: { ...subFilter, createdBy: userId },
      }),
      this.prisma.proforma.count({
        where: {
          ...subFilter,
          createdBy: userId,
          status: ProformaStatus.CONVERTED,
        },
      }),
      this.prisma.order.aggregate({
        _sum: { totalAmount: true },
        where: {
          ...subFilter,
          salesRepId: userId,
          orderDate: { gte: startMonth },
          status: { not: OrderStatus.CANCELLED },
        },
      }),
      this.prisma.order.aggregate({
        _sum: { totalAmount: true, amountPaid: true },
        where: {
          ...subFilter,
          salesRepId: userId,
          paymentStatus: {
            in: [PaymentStatus.UNPAID, PaymentStatus.PARTIALLY_PAID],
          },
          status: { not: OrderStatus.CANCELLED },
        },
      }),
      this.prisma.proforma.count({
        where: {
          ...subFilter,
          createdBy: userId,
          status: { in: [ProformaStatus.SENT, ProformaStatus.VIEWED] },
          validityDate: { gte: now, lte: in5Days },
        },
      }),
      this.prisma.order.count({
        where: {
          ...subFilter,
          salesRepId: userId,
          status: OrderStatus.NEEDS_REVISION,
        },
      }),
      // Tâches personnelles du commercial : pas de filiale sur CrmTask.
      this.prisma.crmTask.count({
        where: {
          userId,
          status: { not: CrmTaskStatus.DONE },
          dueDate: { lte: in5Days },
        },
      }),
      this.prisma.order.count({
        where: {
          ...subFilter,
          salesRepId: userId,
          productionStatus: ProductionStatus.READY_FOR_DELIVERY,
          status: { notIn: [OrderStatus.DELIVERED, OrderStatus.COMPLETED] },
        },
      }),
      this.prisma.lead.count({ where: subFilter }),
    ]);

    const weights: Record<OpportunityStage, number> = {
      QUALIFICATION: 0.2,
      PROPOSAL: 0.5,
      NEGOTIATION: 0.75,
      WON: 1,
      LOST: 0,
    };
    const weightedPipeline = opportunities.reduce(
      (s, o) => s + Number(o.opportunityValue) * (weights[o.stage] ?? 0),
      0,
    );
    const conversionPct =
      proformasCount > 0
        ? Math.round((convertedProformas / proformasCount) * 1000) / 10
        : 0;
    const monthSales = Number(myMonthOrdersAgg._sum.totalAmount ?? 0);
    const unpaid = Math.max(
      0,
      Number(myUnpaidAgg._sum.totalAmount ?? 0) -
        Number(myUnpaidAgg._sum.amountPaid ?? 0),
    );

    const lateInstallments = await this.overdueInstallments(subFilter, userId);

    const kpis: CockpitKpi[] = [
      {
        key: 'pipeline',
        label: 'Pipeline actif pondéré',
        value: weightedPipeline,
        formatted: fcfa(weightedPipeline),
        tone: 'brand',
        link: '/dashboard/crm',
      },
      {
        key: 'conversion',
        label: 'Conversion Proforma → Cmd',
        value: conversionPct,
        formatted: `${conversionPct} %`,
        tone: 'success',
        link: '/dashboard/crm',
      },
      {
        key: 'month_sales',
        label: 'CA personnel du mois',
        value: monthSales,
        formatted: fcfa(monthSales),
        tone: 'default',
        link: '/dashboard/sales',
      },
      {
        key: 'unpaid',
        label: 'Commandes impayées',
        value: unpaid,
        formatted: fcfa(unpaid),
        tone: unpaid > 0 ? 'warning' : 'success',
        link: '/dashboard/sales',
      },
      {
        key: 'overdue_installments',
        label: 'Échéances en retard',
        value: lateInstallments.amount,
        formatted: fcfa(lateInstallments.amount),
        hint: `${lateInstallments.orders} commande(s) à relancer`,
        tone: lateInstallments.amount > 0 ? 'danger' : 'success',
        link: '/dashboard/sales',
      },
    ];

    const actions: CockpitActionItem[] = [];
    if (expiringProformas > 0) {
      actions.push({
        id: 'com-prof',
        title: `${expiringProformas} proforma(s) expirent sous 5 jours`,
        detail: 'Relancer le client pour acceptation',
        severity: 'warning',
        count: expiringProformas,
        category: 'CRM',
        link: '/dashboard/crm',
      });
    }
    if (revisionOrders > 0) {
      actions.push({
        id: 'com-rev',
        title: `${revisionOrders} commande(s) renvoyée(s) à corriger`,
        detail: 'Corriger le dossier puis resoumettre à la production',
        severity: 'danger',
        count: revisionOrders,
        category: 'Commandes',
        link: '/dashboard/sales',
      });
    }
    if (readyDelivery > 0) {
      actions.push({
        id: 'com-ready',
        title: `${readyDelivery} commande(s) prête(s) à livrer`,
        detail: 'Prévenir le client / organiser la livraison',
        severity: 'info',
        count: readyDelivery,
        category: 'Commandes',
        link: '/dashboard/sales',
      });
    }
    if (overdueTasks > 0) {
      actions.push({
        id: 'com-tasks',
        title: `${overdueTasks} tâche(s) CRM à traiter`,
        detail: 'Échéance proche ou dépassée',
        severity: 'warning',
        count: overdueTasks,
        category: 'CRM',
        link: '/dashboard/crm',
      });
    }

    const charts: CockpitChartSeries[] = [
      {
        id: 'sales_funnel',
        title: 'Entonnoir commercial',
        kind: 'bar',
        xKey: 'stage',
        series: [{ key: 'count', label: 'Volume', color: '#4d6100' }],
        data: [
          { stage: 'Prospects', count: leadsCount },
          { stage: 'Opportunités', count: opportunities.length },
          { stage: 'Proformas', count: proformasCount },
          { stage: 'Converties', count: convertedProformas },
        ],
      },
    ];

    return { kpis, actions, charts };
  }

  // ── 4. CAISSIER ─────────────────────────────────────────────────────────────
  private async buildCashierCockpit(
    subFilter: { subsidiaryId?: string },
    userId: string,
  ) {
    const startDay = new Date();
    startDay.setHours(0, 0, 0, 0);

    const [
      registers,
      todayReceipts,
      pendingOrdersWithDue,
      openRemittancesCount,
    ] = await Promise.all([
      this.prisma.treasuryAccount.findMany({
        where: {
          ...subFilter,
          accountType: AccountType.CASH_REGISTER,
          ...(subFilter.subsidiaryId ? {} : {}),
          OR: [{ cashierId: userId }, { cashierId: null }],
        },
        select: { id: true, balance: true, accountName: true },
      }),
      this.prisma.financialTransaction.findMany({
        where: {
          ...subFilter,
          financialTransactionType: TransactionType.RECETTE,
          status: TransactionStatus.VALIDE,
          transactionDate: { gte: startDay },
        },
        select: {
          amount: true,
          treasuryType: true,
          transactionDate: true,
          treasuryAccountId: true,
        },
      }),
      this.prisma.order.count({
        where: {
          ...subFilter,
          productionStatus: ProductionStatus.READY_FOR_DELIVERY,
          paymentStatus: {
            in: [PaymentStatus.UNPAID, PaymentStatus.PARTIALLY_PAID],
          },
          status: { not: OrderStatus.CANCELLED },
        },
      }),
      this.prisma.cashRemittance.count({
        where: {
          ...subFilter,
          createdByUserId: userId,
          status: CashRemittanceStatus.SUBMITTED,
        },
      }),
    ]);

    const registerIds = new Set(registers.map((r) => r.id));
    const myTodayTx = todayReceipts.filter(
      (t) => registerIds.size === 0 || registerIds.has(t.treasuryAccountId),
    );
    const theoreticalBalance = registers.reduce(
      (s, r) => s + Number(r.balance),
      0,
    );
    const todayTotal = myTodayTx.reduce((s, t) => s + Number(t.amount), 0);

    const kpis: CockpitKpi[] = [
      {
        key: 'cash_balance',
        label: 'Solde caisse assignée',
        value: theoreticalBalance,
        formatted: fcfa(theoreticalBalance),
        tone: 'brand',
        link: '/dashboard/caisse',
      },
      {
        key: 'today_collected',
        label: 'Encaissé du jour',
        value: todayTotal,
        formatted: fcfa(todayTotal),
        tone: 'success',
        link: '/dashboard/cashier-receipts',
      },
      {
        key: 'receipts_count',
        label: 'Reçus émis aujourd’hui',
        value: myTodayTx.length,
        formatted: String(myTodayTx.length),
        tone: 'default',
        link: '/dashboard/cashier-receipts',
      },
      {
        key: 'pending_remittance',
        label: 'Remises en attente coffre',
        value: openRemittancesCount,
        formatted: String(openRemittancesCount),
        tone: openRemittancesCount > 0 ? 'warning' : 'success',
        link: '/dashboard/cash-remittance',
      },
    ];

    const actions: CockpitActionItem[] = [];
    if (pendingOrdersWithDue > 0) {
      actions.push({
        id: 'cash-due',
        title: `${pendingOrdersWithDue} commande(s) prête(s) avec solde dû`,
        detail: 'Encaissement requis avant livraison finale',
        severity: 'warning',
        count: pendingOrdersWithDue,
        category: 'Caisse',
        link: '/dashboard/customer-receivables',
      });
    }
    if (theoreticalBalance > 0) {
      actions.push({
        id: 'cash-close',
        title: 'Préparer la remise de fin de journée',
        detail: `${fcfa(theoreticalBalance)} disponibles en caisse`,
        severity: 'info',
        category: 'Remise',
        link: '/dashboard/cash-remittance',
      });
    }

    const byMode = new Map<string, number>();
    for (const t of myTodayTx) {
      const mode = String(t.treasuryType ?? 'ESPECE');
      byMode.set(mode, (byMode.get(mode) ?? 0) + Number(t.amount));
    }

    const charts: CockpitChartSeries[] = [
      {
        id: 'cash_by_mode',
        title: 'Encaissements du jour par mode',
        kind: 'donut',
        xKey: 'name',
        series: [{ key: 'value', label: 'Montant', color: '#16a34a' }],
        data: [...byMode.entries()].map(([name, value]) => ({
          name,
          value: Math.round(value),
        })),
      },
    ];

    return { kpis, actions, charts };
  }

  // ── 5. DIRECTEUR DE PRODUCTION ──────────────────────────────────────────────
  private async buildProductionCockpit(subFilter: { subsidiaryId?: string }) {
    const now = new Date();
    const [
      toValidate,
      inProgress,
      pausedOrLate,
      deliveredCount,
      overdueMaintenance,
      byStage,
      machineUsage,
    ] = await Promise.all([
      this.prisma.order.count({
        where: {
          ...subFilter,
          status: { in: [OrderStatus.PENDING_VALIDATION, OrderStatus.NEW] },
        },
      }),
      this.prisma.order.count({
        where: { ...subFilter, status: OrderStatus.IN_PRODUCTION },
      }),
      this.prisma.order.count({
        where: {
          ...subFilter,
          OR: [
            { isPaused: true },
            {
              promisedDeliveryDate: { lt: now },
              status: {
                in: [OrderStatus.IN_PRODUCTION, OrderStatus.PENDING_DELIVERY],
              },
            },
          ],
        },
      }),
      this.prisma.order.count({
        where: {
          ...subFilter,
          status: { in: [OrderStatus.DELIVERED, OrderStatus.COMPLETED] },
        },
      }),
      this.prisma.equipment.count({
        where: {
          ...subFilter,
          isActive: true,
          OR: [
            { status: { not: EquipmentStatus.OPERATIONAL } },
            { nextMaintenanceDate: { lt: now } },
          ],
        },
      }),
      this.prisma.order.groupBy({
        by: ['productionStatus'],
        _count: { id: true },
        where: { ...subFilter, status: OrderStatus.IN_PRODUCTION },
      }),
      this.prisma.orderItemProductionStep.groupBy({
        by: ['equipmentNameSnapshot'],
        _sum: { estimatedTimeHours: true, calculatedCost: true },
        where: { orderItem: { order: subFilter } },
        orderBy: { _sum: { estimatedTimeHours: 'desc' } },
        take: 6,
      }),
    ]);

    const onTimePct =
      deliveredCount + pausedOrLate > 0
        ? Math.round(
            (deliveredCount / (deliveredCount + pausedOrLate)) * 1000,
          ) / 10
        : 100;

    const kpis: CockpitKpi[] = [
      {
        key: 'prod_validate',
        label: 'En file de validation',
        value: toValidate,
        formatted: String(toValidate),
        tone: toValidate > 0 ? 'warning' : 'success',
        link: '/dashboard/production',
      },
      {
        key: 'prod_active',
        label: 'En cours en atelier',
        value: inProgress,
        formatted: String(inProgress),
        tone: 'brand',
        link: '/dashboard/production',
      },
      {
        key: 'prod_blocked',
        label: 'En pause / en retard',
        value: pausedOrLate,
        formatted: String(pausedOrLate),
        tone: pausedOrLate > 0 ? 'danger' : 'success',
        link: '/dashboard/production',
      },
      {
        key: 'prod_ontime',
        label: 'Taux respect délais',
        value: onTimePct,
        formatted: `${onTimePct} %`,
        tone: 'success',
        link: '/dashboard/production',
      },
    ];

    const actions: CockpitActionItem[] = [];
    if (toValidate > 0) {
      actions.push({
        id: 'prod-val',
        title: `${toValidate} commande(s) à valider / planifier`,
        detail: 'Validation technique avant lancement en impression',
        severity: 'warning',
        count: toValidate,
        category: 'Atelier',
        link: '/dashboard/production',
      });
    }
    if (pausedOrLate > 0) {
      actions.push({
        id: 'prod-block',
        title: `${pausedOrLate} dossier(s) bloqué(s) ou en retard`,
        detail: 'Vérifier BAT, pannes ou ruptures de matière',
        severity: 'danger',
        count: pausedOrLate,
        category: 'Atelier',
        link: '/dashboard/production',
      });
    }
    if (overdueMaintenance > 0) {
      actions.push({
        id: 'prod-maint',
        title: `${overdueMaintenance} équipement(s) en maintenance due / panne`,
        detail: 'Interventions de maintenance préventive/corrective',
        severity: 'warning',
        count: overdueMaintenance,
        category: 'Maintenance',
        link: '/dashboard/maintenance',
      });
    }

    const charts: CockpitChartSeries[] = [
      {
        id: 'stage_load',
        title: 'Charge par étape d’atelier',
        kind: 'bar',
        xKey: 'stage',
        series: [{ key: 'count', label: 'Commandes', color: '#4d6100' }],
        data: byStage.map((s) => ({
          stage: s.productionStatus,
          count: s._count.id,
        })),
      },
      {
        id: 'machine_hours',
        title: 'Heures estimées par machine',
        kind: 'bar',
        xKey: 'machine',
        series: [{ key: 'hours', label: 'Heures estimées', color: '#0284c7' }],
        data: machineUsage.map((m) => ({
          machine: m.equipmentNameSnapshot,
          hours: Number(m._sum.estimatedTimeHours ?? 0),
        })),
      },
    ];

    return { kpis, actions, charts };
  }

  // ── 6. RESPONSABLE ACHATS ───────────────────────────────────────────────────
  private async buildPurchasingCockpit(subFilter: { subsidiaryId?: string }) {
    const startMonth = new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      1,
    );
    const [
      stockLevels,
      stockItems,
      activePos,
      monthPurchasesAgg,
      approvedNeeds,
      expectedDeliveries,
      nonConformities,
      monthlySeries,
    ] = await Promise.all([
      this.prisma.itemStock.findMany({
        where: subFilter,
        select: { stock: true, totalValue: true, averageCost: true },
      }),
      this.prisma.item.findMany({
        where: { type: 'STOCK_PRODUCT', isActive: true },
        select: {
          minThreshold: true,
          stockLevels: { where: subFilter, select: { stock: true } },
        },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          ...subFilter,
          status: {
            in: [
              PurchaseOrderStatus.ORDERED,
              PurchaseOrderStatus.PARTIALLY_RECEIVED,
            ],
          },
        },
      }),
      this.prisma.purchaseOrder.aggregate({
        _sum: { totalAmount: true },
        where: {
          ...subFilter,
          orderDate: { gte: startMonth },
          status: { not: PurchaseOrderStatus.CANCELLED },
        },
      }),
      this.prisma.needRequest.count({
        where: { ...subFilter, status: NeedRequestStatus.APPROVED },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          ...subFilter,
          expectedDeliveryDate: { lt: new Date() },
          status: {
            in: [
              PurchaseOrderStatus.ORDERED,
              PurchaseOrderStatus.PARTIALLY_RECEIVED,
            ],
          },
        },
      }),
      this.prisma.purchaseNonConformity.count({
        where: { ...subFilter, supplierCreditNoteId: null },
      }),
      this.prisma.purchaseOrder.findMany({
        where: { ...subFilter, status: { not: PurchaseOrderStatus.CANCELLED } },
        select: { orderDate: true, totalAmount: true },
        orderBy: { orderDate: 'asc' },
      }),
    ]);

    const stockValue = stockLevels.reduce(
      (s, l) =>
        s +
        (Number(l.totalValue) > 0
          ? Number(l.totalValue)
          : Number(l.stock) * Number(l.averageCost || 0)),
      0,
    );
    const belowThreshold = stockItems.filter((it) => {
      if (it.minThreshold == null) return false;
      const qty = it.stockLevels.reduce((s, l) => s + Number(l.stock), 0);
      return qty <= Number(it.minThreshold);
    }).length;
    const monthTotal = Number(monthPurchasesAgg._sum.totalAmount ?? 0);

    const kpis: CockpitKpi[] = [
      {
        key: 'stock_cmp',
        label: 'Valeur stock (CMP)',
        value: stockValue,
        formatted: fcfa(stockValue),
        tone: 'brand',
        link: '/dashboard/stock',
      },
      {
        key: 'low_stock',
        label: 'Articles sous seuil critique',
        value: belowThreshold,
        formatted: String(belowThreshold),
        tone: belowThreshold > 0 ? 'danger' : 'success',
        link: '/dashboard/stock',
      },
      {
        key: 'open_pos',
        label: 'Commandes fournisseurs en cours',
        value: activePos,
        formatted: String(activePos),
        tone: 'default',
        link: '/dashboard/purchasing',
      },
      {
        key: 'month_purchases',
        label: 'Achats du mois',
        value: monthTotal,
        formatted: fcfa(monthTotal),
        tone: 'default',
        link: '/dashboard/purchase-analytics',
      },
    ];

    const actions: CockpitActionItem[] = [];
    if (approvedNeeds > 0) {
      actions.push({
        id: 'pur-needs',
        title: `${approvedNeeds} besoin(s) approuvé(s) à transformer en BC`,
        detail: 'Générer les bons de commande fournisseurs',
        severity: 'warning',
        count: approvedNeeds,
        category: 'Besoins',
        link: '/dashboard/need-requests',
      });
    }
    if (expectedDeliveries > 0) {
      actions.push({
        id: 'pur-deliv',
        title: `${expectedDeliveries} livraison(s) fournisseur(s) en retard`,
        detail: 'Réception attendue dépassée',
        severity: 'danger',
        count: expectedDeliveries,
        category: 'Achats',
        link: '/dashboard/purchasing',
      });
    }
    if (nonConformities > 0) {
      actions.push({
        id: 'pur-nc',
        title: `${nonConformities} non-conformité(s) sans avoir`,
        detail: 'Suivi litige fournisseur',
        severity: 'warning',
        count: nonConformities,
        category: 'Non-conformités',
        link: '/dashboard/purchasing',
      });
    }

    const byMonth = new Map<string, number>();
    for (const po of monthlySeries) {
      const m = po.orderDate.toISOString().slice(0, 7);
      byMonth.set(m, (byMonth.get(m) ?? 0) + Number(po.totalAmount));
    }

    const charts: CockpitChartSeries[] = [
      {
        id: 'purchases_monthly',
        title: 'Évolution des achats mensuels',
        kind: 'area',
        xKey: 'month',
        series: [{ key: 'total', label: 'Achats (FCFA)', color: '#4d6100' }],
        data: [...byMonth.entries()]
          .slice(-12)
          .map(([month, total]) => ({ month, total: Math.round(total) })),
      },
    ];

    return { kpis, actions, charts };
  }

  // ── 7. RESPONSABLE RH ───────────────────────────────────────────────────────
  private async buildHrCockpit(subFilter: { subsidiaryId?: string }) {
    const now = new Date();
    const currentPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    const last30 = new Date(todayStart.getTime() - 29 * 86400_000);

    const [
      activeEmployees,
      onLeaveEmployees,
      todayAttendance,
      monthPayrollAgg,
      activeAdvancesAgg,
      pendingLeaves,
      pendingRegs,
      pendingSignPayrolls,
      attendance30d,
    ] = await Promise.all([
      this.prisma.employee.count({
        where: { ...subFilter, isActive: true, status: EmployeeStatus.ACTIVE },
      }),
      this.prisma.employee.count({
        where: {
          ...subFilter,
          isActive: true,
          status: EmployeeStatus.ON_LEAVE,
        },
      }),
      this.prisma.attendanceRecord.count({
        where: {
          ...subFilter,
          attendanceDate: { gte: todayStart },
          status: {
            in: [
              AttendanceStatus.PRESENT,
              AttendanceStatus.LATE,
              AttendanceStatus.LEFT,
            ],
          },
        },
      }),
      this.prisma.payrollRecord.aggregate({
        _sum: {
          netSalary: true,
          deductions: true,
          cnpsEmployer: true,
          cfcEmployer: true,
          fne: true,
          totalEmployerCost: true,
        },
        where: { ...subFilter, payrollPeriod: currentPeriod },
      }),
      this.prisma.salaryAdvanceLoan.aggregate({
        _sum: { remainingAmount: true },
        where: {
          ...subFilter,
          status: {
            in: [AdvanceLoanStatus.DISBURSED, AdvanceLoanStatus.REPAYING],
          },
        },
      }),
      this.prisma.leaveRequest.count({
        where: { ...subFilter, status: LeaveRequestStatus.REQUESTED },
      }),
      this.prisma.attendanceRegularization.count({
        where: { ...subFilter, status: RegularizationStatus.PENDING },
      }),
      this.prisma.payrollRecord.count({
        where: {
          ...subFilter,
          // Émargement possible uniquement après règlement du lot.
          status: PayrollStatus.PAID,
        },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { ...subFilter, attendanceDate: { gte: last30 } },
        select: { attendanceDate: true, status: true },
      }),
    ]);

    const presencePct =
      activeEmployees > 0
        ? Math.min(
            100,
            Math.round((todayAttendance / activeEmployees) * 1000) / 10,
          )
        : 0;
    const totalPayrollCost = Number(
      monthPayrollAgg._sum.totalEmployerCost ?? 0,
    );
    const activeAdvances = Number(activeAdvancesAgg._sum.remainingAmount ?? 0);

    const kpis: CockpitKpi[] = [
      {
        key: 'hr_headcount',
        label: 'Effectif actif / en congé',
        value: activeEmployees,
        formatted: `${activeEmployees} actifs (${onLeaveEmployees} congé)`,
        tone: 'brand',
        link: '/dashboard/hr',
      },
      {
        key: 'hr_presence',
        label: 'Taux de présence du jour',
        value: presencePct,
        formatted: `${presencePct} %`,
        tone: presencePct >= 80 ? 'success' : 'warning',
        link: '/dashboard/hr',
      },
      {
        key: 'hr_payroll',
        label: `Masse salariale (${currentPeriod})`,
        value: totalPayrollCost,
        formatted: fcfa(totalPayrollCost),
        tone: 'default',
        link: '/dashboard/hr',
      },
      {
        key: 'hr_advances',
        label: 'Avances / Prêts en cours',
        value: activeAdvances,
        formatted: fcfa(activeAdvances),
        tone: activeAdvances > 0 ? 'warning' : 'success',
        link: '/dashboard/hr',
      },
    ];

    const actions: CockpitActionItem[] = [];
    if (pendingLeaves > 0) {
      actions.push({
        id: 'hr-leaves',
        title: `${pendingLeaves} demande(s) de congé à valider`,
        detail: 'Arbitrage Manager / RH requis',
        severity: 'warning',
        count: pendingLeaves,
        category: 'Congés',
        link: '/dashboard/hr',
      });
    }
    if (pendingRegs > 0) {
      actions.push({
        id: 'hr-regs',
        title: `${pendingRegs} régularisation(s) de pointage à traiter`,
        detail: 'Oublis de badge / missions extérieures',
        severity: 'warning',
        count: pendingRegs,
        category: 'Pointage',
        link: '/dashboard/hr',
      });
    }
    if (pendingSignPayrolls > 0) {
      actions.push({
        id: 'hr-sign',
        title: `${pendingSignPayrolls} bulletin(s) en attente d’émargement`,
        detail: 'Suivi des signatures salariés',
        severity: 'info',
        count: pendingSignPayrolls,
        category: 'Paie',
        link: '/dashboard/hr/signing',
      });
    }

    const dailyAttendance = new Map<
      string,
      { date: string; present: number; late: number }
    >();
    for (const rec of attendance30d) {
      const d = rec.attendanceDate.toISOString().slice(0, 10);
      const entry = dailyAttendance.get(d) ?? { date: d, present: 0, late: 0 };
      if (rec.status === AttendanceStatus.LATE) entry.late += 1;
      else entry.present += 1;
      dailyAttendance.set(d, entry);
    }

    const net = Number(monthPayrollAgg._sum.netSalary ?? 0);
    const ded = Number(monthPayrollAgg._sum.deductions ?? 0);
    const employer =
      Number(monthPayrollAgg._sum.cnpsEmployer ?? 0) +
      Number(monthPayrollAgg._sum.cfcEmployer ?? 0) +
      Number(monthPayrollAgg._sum.fne ?? 0);

    const charts: CockpitChartSeries[] = [
      {
        id: 'hr_attendance_30d',
        title: 'Assiduité & retards (30 derniers jours)',
        kind: 'bar',
        xKey: 'date',
        series: [
          { key: 'present', label: 'Présents', color: '#16a34a' },
          { key: 'late', label: 'Retards', color: '#f59e0b' },
        ],
        data: [...dailyAttendance.values()].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      },
      {
        id: 'hr_payroll_split',
        title: `Répartition masse salariale (${currentPeriod})`,
        kind: 'donut',
        xKey: 'name',
        series: [{ key: 'value', label: 'Montant', color: '#4d6100' }],
        data: [
          { name: 'Net versé', value: Math.round(net) },
          { name: 'Retenues salariales', value: Math.round(ded) },
          { name: 'Charges patronales', value: Math.round(employer) },
        ].filter((d) => d.value > 0),
      },
    ];

    return { kpis, actions, charts };
  }

  private async computeReceivablesBuckets(
    subFilter: { subsidiaryId?: string },
    now: Date,
  ) {
    const invoices = await this.prisma.customerInvoice.findMany({
      where: { ...subFilter, status: { in: ['ISSUED', 'PARTIALLY_PAID'] } },
      select: {
        dueDate: true,
        issuedAt: true,
        netToPay: true,
        amountPaid: true,
      },
    });
    const buckets: Record<string, number> = {
      '0-30j': 0,
      '31-60j': 0,
      '61-90j': 0,
      '+90j': 0,
    };
    for (const inv of invoices) {
      const due = Math.max(0, Number(inv.netToPay) - Number(inv.amountPaid));
      if (due <= 0) continue;
      const refDate = inv.dueDate ?? inv.issuedAt;
      const ageDays = Math.max(
        0,
        Math.floor((now.getTime() - refDate.getTime()) / 86400_000),
      );
      if (ageDays <= 30) buckets['0-30j'] += due;
      else if (ageDays <= 60) buckets['31-60j'] += due;
      else if (ageDays <= 90) buckets['61-90j'] += due;
      else buckets['+90j'] += due;
    }
    return buckets;
  }

  private async computePayablesBuckets(
    subFilter: { subsidiaryId?: string },
    now: Date,
  ) {
    const debts = await this.prisma.supplierDebt.findMany({
      where: {
        ...subFilter,
        status: {
          in: [
            DebtStatus.A_PAYER,
            DebtStatus.EN_ATTENTE,
            DebtStatus.PARTIELLEMENT_PAYE,
          ],
        },
      },
      select: { dueDate: true, amount: true },
    });
    const buckets: Record<string, number> = {
      '0-30j': 0,
      '31-60j': 0,
      '61-90j': 0,
      '+90j': 0,
    };
    for (const d of debts) {
      const rem = Math.max(0, Number(d.amount));
      if (rem <= 0) continue;
      const ageDays = Math.max(
        0,
        Math.floor((now.getTime() - d.dueDate.getTime()) / 86400_000),
      );
      if (ageDays <= 30) buckets['0-30j'] += rem;
      else if (ageDays <= 60) buckets['31-60j'] += rem;
      else if (ageDays <= 90) buckets['61-90j'] += rem;
      else buckets['+90j'] += rem;
    }
    return buckets;
  }
}
