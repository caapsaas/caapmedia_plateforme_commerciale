import React, { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  TrendingUp,
  ShoppingCart,
  Landmark,
  ClipboardList,
  Package,
  AlertTriangle,
  Clock,
  FileWarning,
  ShieldAlert,
  ArrowUpRight,
  Plus,
  CreditCard,
  Users,
  Boxes,
  Wallet,
  Factory,
  Banknote,
  CalendarOff,
  FolderKanban,
} from 'lucide-react';
import { RaciRole, StockChartData, SalesChartData } from '../../types';
import { categoryToKeyMap } from '../../constants';
import SalesChart from '../../Pages/SalesChart';
import StockChart from '../../Pages/StockChart';
import { useI18n } from '../../i18n';
import { getMyRaciCockpit } from '../../services/apiRaci/apiRaci';
import { DashboardStats } from '../../services/apiStatistic/apiAnalytics';
import {
  AlertStackCard,
  AlertStackItem,
  Badge,
  ErpKpiCard,
  InlineProgress,
  QuickActionItem,
  QuickActionsBar,
} from '../ui';

interface DashboardViewProps {
  data: DashboardStats;
  onNavigateTab?: (tab: 'banks' | 'safe' | 'cash' | 'expenseBox') => void;
}

const PRODUCTION_STAGE_LABEL: Record<string, { label: string; variant: 'info' | 'warning' | 'primary' | 'success' }> = {
  PREPRESS: { label: 'Pré-presse', variant: 'info' },
  PRINTING: { label: 'Impression', variant: 'warning' },
  FINISHING: { label: 'Finition', variant: 'primary' },
  READY_FOR_DELIVERY: { label: 'Prêt livraison', variant: 'success' },
};

const DashboardView: React.FC<DashboardViewProps> = ({ data, onNavigateTab }) => {
  const { t, formatCurrency, formatNumber, language } = useI18n();
  const navigate = useNavigate();
  const [raciFilter, setRaciFilter] = useState<'ALL' | RaciRole>('ALL');

  const { data: raciCockpit } = useQuery({
    queryKey: ['raci-cockpit', 'dashboard', raciFilter],
    queryFn: () => getMyRaciCockpit({ role: raciFilter }),
  });

  const stockChartData: StockChartData[] = data.stockByCategory.map((item) => ({
    key: item.category,
    value: item._sum.stock || 0,
    nameKey: categoryToKeyMap[item.category] || item.category,
  }));

  const salesChartData: SalesChartData[] = data.salesPerformance.map((item) => ({
    key: item.date,
    sales: item.sales,
  }));

  const alerts = data.alerts;
  const stockSummary = data.stockSummary;
  const summaries = data.summaries;

  const alertItems: AlertStackItem[] = [];
  if (alerts) {
    if (alerts.pendingBankTransactionsCount > 0) {
      alertItems.push({
        id: 'pending-bank',
        tone: 'warning',
        icon: <Clock className="w-4 h-4" />,
        title: `${alerts.pendingBankTransactionsCount} paiement(s) bancaire(s) en attente`,
        description: 'À valider en Finance pour application au compte',
        to: '/dashboard/finance',
      });
    }
    if (alerts.lowStockCount > 0) {
      alertItems.push({
        id: 'low-stock',
        tone: 'danger',
        icon: <AlertTriangle className="w-4 h-4" />,
        title: `${alerts.lowStockCount} article(s) sous le seuil critique`,
        description: `${stockSummary?.outOfStockCount ?? 0} en rupture de stock`,
        to: '/dashboard/stock',
      });
    }
    if (alerts.overdueSupplierDebtsCount > 0) {
      alertItems.push({
        id: 'overdue-debts',
        tone: 'danger',
        icon: <FileWarning className="w-4 h-4" />,
        title: `${alerts.overdueSupplierDebtsCount} facture(s) fournisseur échue(s)`,
        description: `Total échu : ${formatCurrency(alerts.overdueSupplierDebtsAmount)}`,
        to: '/dashboard/finance',
      });
    }
    if (alerts.pendingOrdersValidationCount > 0) {
      alertItems.push({
        id: 'pending-orders',
        tone: 'info',
        icon: <ClipboardList className="w-4 h-4" />,
        title: `${alerts.pendingOrdersValidationCount} commande(s) à valider`,
        description: 'File de validation commerciale & production',
        to: '/dashboard/production',
      });
    }
    if (alerts.pendingPurchaseOrdersCount > 0) {
      alertItems.push({
        id: 'pending-po',
        tone: 'info',
        icon: <ShoppingCart className="w-4 h-4" />,
        title: `${alerts.pendingPurchaseOrdersCount} bon(s) de commande en attente`,
        description: 'Réceptions fournisseur à traiter',
        to: '/dashboard/purchasing',
      });
    }
    if (alerts.pendingAccountingRequestsCount > 0) {
      alertItems.push({
        id: 'accounting-requests',
        tone: 'violet',
        icon: <ShieldAlert className="w-4 h-4" />,
        title: `${alerts.pendingAccountingRequestsCount} demande(s) d'accès comptabilité`,
        description: 'En attente de revue administrateur',
        to: '/dashboard/accounting-access-requests',
      });
    }
  }

  const quickActions: QuickActionItem[] = [
    { id: 'new-order', label: 'Nouvelle commande', icon: <Plus className="w-4 h-4" />, to: '/dashboard/sales', tone: 'lime' },
    { id: 'caisse', label: 'Caisse & Encaisser', icon: <Banknote className="w-4 h-4" />, to: '/dashboard/caisse', tone: 'emerald' },
    { id: 'disbursement', label: 'Décaissement', icon: <CreditCard className="w-4 h-4" />, to: '/dashboard/disbursement', tone: 'indigo' },
    { id: 'finance', label: 'Finance & Dettes', icon: <Wallet className="w-4 h-4" />, to: '/dashboard/finance', tone: 'amber' },
    { id: 'purchasing', label: 'Bons d’achat', icon: <ShoppingCart className="w-4 h-4" />, to: '/dashboard/purchasing', tone: 'sky' },
    { id: 'production', label: 'Suivi Production', icon: <Factory className="w-4 h-4" />, to: '/dashboard/production', tone: 'indigo' },
    { id: 'stock', label: 'État du Stock', icon: <Boxes className="w-4 h-4" />, to: '/dashboard/stock', tone: 'rose' },
    { id: 'crm', label: 'Clients & CRM', icon: <Users className="w-4 h-4" />, to: '/dashboard/crm', tone: 'emerald' },
  ];

  const productionList = summaries?.productionOrdersProgress ?? [];
  const debtList = summaries?.upcomingSupplierDebts ?? [];
  const lowStockList = summaries?.lowStockAlerts ?? [];

  return (
    <div className="space-y-5">
      {/* Bandeau KPI (5 indicateurs sur données réelles uniquement) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <ErpKpiCard
          label={t('analytics.dashboard.totalSalesMonth')}
          value={formatCurrency(data.totalSales)}
          icon={<TrendingUp className="w-5 h-5" />}
          tone="lime"
          delta={
            data.salesDeltaPct !== null && data.salesDeltaPct !== undefined
              ? { value: data.salesDeltaPct, label: 'vs période préc.' }
              : undefined
          }
          hint={data.salesDeltaPct == null ? 'Période sélectionnée' : undefined}
        />

        <ErpKpiCard
          label="Achats (Période)"
          value={formatCurrency(data.totalPurchases ?? 0)}
          icon={<ShoppingCart className="w-5 h-5" />}
          tone="sky"
          delta={
            data.purchasesDeltaPct !== null && data.purchasesDeltaPct !== undefined
              ? { value: data.purchasesDeltaPct, label: 'vs période préc.', invertColor: true }
              : undefined
          }
          hint={data.purchasesDeltaPct == null ? 'Bons non annulés' : undefined}
        />

        <ErpKpiCard
          label="Trésorerie disponible"
          value={formatCurrency(data.treasuryTotal ?? 0)}
          icon={<Landmark className="w-5 h-5" />}
          tone="emerald"
          hint="Tous comptes actifs"
          actionLabel="Détails"
          onClick={onNavigateTab ? () => onNavigateTab('banks') : undefined}
        />

        <ErpKpiCard
          label="Commandes actives"
          value={formatNumber(data.activeOrdersCount ?? 0)}
          icon={<ClipboardList className="w-5 h-5" />}
          tone="indigo"
          hint={`${formatNumber(data.newCustomers)} nouveaux clients`}
          actionLabel="Suivi"
          onClick={() => navigate({ to: '/dashboard/production' })}
        />

        <ErpKpiCard
          label="Stock & Références"
          value={`${formatNumber(stockSummary?.totalItems ?? 0)} réf.`}
          icon={<Package className="w-5 h-5" />}
          tone={stockSummary && stockSummary.lowStockCount > 0 ? 'amber' : 'slate'}
          hint={
            stockSummary && stockSummary.lowStockCount > 0
              ? `${stockSummary.lowStockCount} sous seuil critique`
              : `${formatNumber(stockSummary?.totalQuantity ?? 0)} unités au total`
          }
          actionLabel="Stock"
          onClick={() => navigate({ to: '/dashboard/stock' })}
        />
      </div>

      {/* Ligne analytique + Rail Alertes (12 colonnes) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white p-4 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[13px] font-semibold text-slate-900">
              {t('analytics.dashboard.weeklySalesPerformance')}
            </h3>
            <Link
              to="/dashboard/sales-analytics"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Analyse ventes
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <SalesChart data={salesChartData} />
        </div>

        <div className="lg:col-span-4 bg-white p-4 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[13px] font-semibold text-slate-900">
              {t('analytics.dashboard.stockDistributionByCategory')}
            </h3>
            <Link
              to="/dashboard/stock"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Catalogue
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <StockChart data={stockChartData} centerLabel="Unités" />
        </div>

        <div className="lg:col-span-3 min-w-0">
          <AlertStackCard
            title="Alertes & Validations"
            actionLabel="Notifications"
            actionTo="/dashboard/notifications"
            items={alertItems}
            emptyText="Aucune alerte critique ou validation en attente."
            className="h-full"
          />
        </div>
      </div>

      {/* Ligne de synthèses opérationnelles (3 colonnes compactes) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 1. Production en cours */}
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[13px] font-semibold text-slate-900">
              Commandes en production
            </h3>
            <Link
              to="/dashboard/production"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Tout voir
            </Link>
          </div>
          {productionList.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Aucune commande actuellement en production.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] font-medium text-slate-400 border-b border-slate-100">
                  <tr>
                    <th className="py-2 pr-2 font-medium">Client / Réf</th>
                    <th className="py-2 px-2 font-medium">Étape</th>
                    <th className="py-2 pl-2 font-medium text-right">Avancement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productionList.map((ord) => {
                    const stage = PRODUCTION_STAGE_LABEL[ord.productionStatus] ?? {
                      label: ord.productionStatus,
                      variant: 'neutral' as const,
                    };
                    return (
                      <tr key={ord.id}>
                        <td className="py-2.5 pr-2">
                          <div className="font-medium text-slate-800 truncate max-w-[140px]">
                            {ord.customerName}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {ord.reference}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <Badge variant={stage.variant} size="sm">
                            {stage.label}
                          </Badge>
                        </td>
                        <td className="py-2.5 pl-2">
                          <InlineProgress value={ord.progressPct} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 2. Échéances fournisseurs */}
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[13px] font-semibold text-slate-900">
              Dettes fournisseurs à suivre
            </h3>
            <Link
              to="/dashboard/finance"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Tout voir
            </Link>
          </div>
          {debtList.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Aucune dette fournisseur en cours.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] font-medium text-slate-400 border-b border-slate-100">
                  <tr>
                    <th className="py-2 pr-2 font-medium">Fournisseur</th>
                    <th className="py-2 px-2 font-medium">Échéance</th>
                    <th className="py-2 pl-2 font-medium text-right">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {debtList.map((debt) => {
                    const isOverdue = new Date(debt.dueDate) < new Date();
                    return (
                      <tr key={debt.id}>
                        <td className="py-2.5 pr-2">
                          <div className="font-medium text-slate-800 truncate max-w-[140px]">
                            {debt.supplierName}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {debt.invoiceId}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <Badge variant={isOverdue ? 'danger' : 'warning'} size="sm">
                            {new Date(debt.dueDate).toLocaleDateString(language)}
                          </Badge>
                        </td>
                        <td className="py-2.5 pl-2 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatCurrency(debt.amount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 3. Articles sous seuil critique */}
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-[13px] font-semibold text-slate-900">
              Niveaux de stock critiques
            </h3>
            <Link
              to="/dashboard/stock"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Tout voir
            </Link>
          </div>
          {lowStockList.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Tous les articles sont au-dessus du seuil d’alerte.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] font-medium text-slate-400 border-b border-slate-100">
                  <tr>
                    <th className="py-2 pr-2 font-medium">Article</th>
                    <th className="py-2 px-2 font-medium text-right">Stock / Seuil</th>
                    <th className="py-2 pl-2 font-medium text-right">Niveau</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lowStockList.map((item) => {
                    const pct =
                      item.minThreshold > 0
                        ? Math.min(100, Math.round((item.stock / item.minThreshold) * 100))
                        : 0;
                    return (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-2">
                          <div className="font-medium text-slate-800 truncate max-w-[140px]">
                            {item.name}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {item.category}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums text-slate-700 whitespace-nowrap">
                          <span className={item.stock <= 0 ? 'font-bold text-rose-600' : 'font-semibold'}>
                            {formatNumber(item.stock)}
                          </span>
                          <span className="text-slate-400"> / {formatNumber(item.minThreshold)}</span>
                        </td>
                        <td className="py-2.5 pl-2">
                          <InlineProgress
                            value={pct}
                            tone={item.stock <= 0 ? 'rose' : 'amber'}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Mes actions RACI (R / A / C / I) */}
      <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-slate-700" />
            <h3 className="text-[13px] font-semibold text-slate-900">
              {t('raci.cockpitTitle')}
            </h3>
            {raciCockpit && raciCockpit.counts.overdue > 0 && (
              <Badge variant="danger" size="sm">
                {raciCockpit.counts.overdue} {t('raci.overdue')}
              </Badge>
            )}
            {raciCockpit && raciCockpit.counts.leaveConflicts > 0 && (
              <Badge variant="warning" size="sm">
                <CalendarOff className="w-3 h-3 mr-1 inline" />
                {raciCockpit.counts.leaveConflicts} {t('raci.leaveWarning')}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'R', 'A', 'C', 'I'] as const).map((rf) => {
              const count =
                rf === 'ALL'
                  ? (raciCockpit?.counts.R ?? 0) +
                    (raciCockpit?.counts.A ?? 0) +
                    (raciCockpit?.counts.C ?? 0) +
                    (raciCockpit?.counts.I ?? 0)
                  : (raciCockpit?.counts[rf] ?? 0);
              return (
                <button
                  key={rf}
                  type="button"
                  onClick={() => setRaciFilter(rf)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                    raciFilter === rf
                      ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border-[#D9F19C]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {rf === 'ALL' ? t('raci.allRoles') : rf} ({count})
                </button>
              );
            })}
            <Link
              to="/dashboard/projects"
              className="ml-2 text-xs font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900"
            >
              {t('raci.openProjects')}
            </Link>
          </div>
        </div>

        {!raciCockpit || raciCockpit.items.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-400">
            {t('raci.emptyCockpit')}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {raciCockpit.items.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-xs flex flex-col justify-between gap-1.5 hover:border-slate-300"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-slate-800 line-clamp-1">{item.title}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.myRoles.map((r) => (
                      <Badge key={r} variant="info" size="sm">
                        {r}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="truncate">{item.matrix.title}</span>
                  {item.dueDate && (
                    <span className={item.isOverdue ? 'text-rose-600 font-semibold' : ''}>
                      {new Date(item.dueDate).toLocaleDateString(language)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bandeau Actions rapides */}
      <QuickActionsBar items={quickActions} />
    </div>
  );
};

export default DashboardView;
