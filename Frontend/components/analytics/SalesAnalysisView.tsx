import React, { useMemo } from 'react';
import { Banknote, ShoppingBag, TrendingUp, Wallet } from 'lucide-react';
import { StockChartData } from '../../types';
import { useI18n } from '../../i18n';
import { categoryToKeyMap } from '../../constants';
import StockChart from '../../Pages/StockChart';
import { SalesAnalysis } from '../../services/apiStatistic/apiAnalytics';
import EmptyState from '../ui/EmptyState';
import { EntityCell, ErpKpiCard, InlineProgress } from '../ui';

interface SalesAnalysisViewProps {
  data: SalesAnalysis;
}

const SalesAnalysisView: React.FC<SalesAnalysisViewProps> = ({ data }) => {
  const { t, formatCurrency, formatNumber } = useI18n();

  const topProducts = useMemo(() => {
    return data.topSellingProducts.map((p) => ({
      name: p.productName,
      quantity: p._sum.quantity || 0,
      revenue: p._sum.totalPrice || 0,
    }));
  }, [data.topSellingProducts]);

  const maxProductRevenue = Math.max(...topProducts.map((p) => p.revenue), 1);

  const salesByCategory = useMemo((): StockChartData[] => {
    return data.salesByCategory.map((item) => ({
      key: item.category,
      value: item.total,
      nameKey: categoryToKeyMap[item.category] || item.category,
    }));
  }, [data.salesByCategory]);

  const topCustomers = useMemo(() => {
    return data.topCustomers.map((c) => ({
      name: c.customerName,
      totalSpent: c.totalSpent,
    }));
  }, [data.topCustomers]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <ErpKpiCard
          label={t('salesAnalysis.totalRevenue')}
          value={formatCurrency(data.totalRevenue)}
          icon={<Wallet className="w-5 h-5" />}
          tone="lime"
          hint="Ventes encaissées"
        />
        <ErpKpiCard
          label={t('salesAnalysis.orderCount')}
          value={formatNumber(data.orderCount)}
          icon={<ShoppingBag className="w-5 h-5" />}
          tone="indigo"
          hint="Commandes non annulées"
        />
        <ErpKpiCard
          label={t('salesAnalysis.cashSaleCount')}
          value={formatNumber(data.cashSaleCount)}
          icon={<Banknote className="w-5 h-5" />}
          tone="emerald"
          hint="Ventes directes caisse"
        />
        <ErpKpiCard
          label={t('salesAnalysis.averageBasket')}
          value={formatCurrency(data.averageBasket)}
          icon={<TrendingUp className="w-5 h-5" />}
          tone="sky"
          hint="Panier moyen"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
          <h3 className="text-[13px] font-semibold text-slate-900 mb-3">
            {t('salesAnalysis.topProducts')}
          </h3>
          {topProducts.length === 0 ? (
            <EmptyState icon="stock" title="Aucune vente enregistrée sur cette période" />
          ) : (
            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
              <table className="w-full text-xs text-left text-slate-600">
                <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50/90 border-b border-[var(--border)]">
                  <tr>
                    <th scope="col" className="px-4 py-2.5">{t('salesAnalysis.product')}</th>
                    <th scope="col" className="px-4 py-2.5 text-right">{t('salesAnalysis.quantity')}</th>
                    <th scope="col" className="px-4 py-2.5">Part CA</th>
                    <th scope="col" className="px-4 py-2.5 text-right">{t('salesAnalysis.revenue')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {topProducts.map((product) => (
                    <tr key={product.name} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{product.name}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(product.quantity)}</td>
                      <td className="px-4 py-2.5">
                        <InlineProgress value={(product.revenue / maxProductRevenue) * 100} tone="lime" />
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                        {formatCurrency(product.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs min-w-0">
          <h3 className="text-[13px] font-semibold text-slate-900 mb-3">
            {t('salesAnalysis.salesByCategory')}
          </h3>
          <StockChart data={salesByCategory} centerLabel="CA" />
        </div>
      </div>

      <div className="bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
        <h3 className="text-[13px] font-semibold text-slate-900 mb-3">
          {t('salesAnalysis.topCustomers')}
        </h3>
        {topCustomers.length === 0 ? (
          <EmptyState icon="finance" title="Aucun client facturé sur cette période" />
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
            <table className="w-full text-xs text-left text-slate-600">
              <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50/90 border-b border-[var(--border)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5">{t('salesAnalysis.customer')}</th>
                  <th scope="col" className="px-4 py-2.5 text-right">{t('salesAnalysis.totalSpent')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {topCustomers.map((customer) => (
                  <tr key={customer.name} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-2.5">
                      <EntityCell name={customer.name} size="sm" />
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                      {formatCurrency(customer.totalSpent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default SalesAnalysisView;
