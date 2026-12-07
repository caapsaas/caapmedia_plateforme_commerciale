import React, { useMemo } from 'react';
import { ShoppingCart, TrendingUp, Truck } from 'lucide-react';
import { StockChartData } from '../../types';
import { useI18n } from '../../i18n';
import PurchaseChart from '../../Pages/PurchaseChart';
import StockChart from '../../Pages/StockChart';
import { PurchaseAnalysis } from '../../services/apiStatistic/apiAnalytics';
import EmptyState from '../ui/EmptyState';
import { ErpKpiCard } from '../ui';

interface PurchaseAnalysisViewProps {
  data: PurchaseAnalysis;
}

const PurchaseAnalysisView: React.FC<PurchaseAnalysisViewProps> = ({ data }) => {
  const { t, formatCurrency, formatNumber } = useI18n();

  const spendingBySupplier = useMemo((): StockChartData[] => {
    const byName = new Map<string, number>();
    for (const s of data.spendingBySupplier) {
      const label = s.supplierName || 'Fournisseur';
      byName.set(label, (byName.get(label) ?? 0) + Number(s._sum.totalAmount || 0));
    }
    return [...byName.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({
        key: name,
        value,
        nameKey: name,
      }));
  }, [data.spendingBySupplier]);

  const topPurchasedProducts = useMemo(() => {
    return data.topPurchasedProducts.map((p) => ({
      name: p.productName,
      quantity: p._sum.quantity || 0,
    }));
  }, [data.topPurchasedProducts]);

  const purchaseOverTime = useMemo(
    () =>
      (data.purchaseHistory ?? []).map((p) => ({
        key: new Date(p.date).toLocaleDateString('fr-FR', {
          day: '2-digit',
          month: '2-digit',
        }),
        purchases: Number(p.total || 0),
      })),
    [data.purchaseHistory],
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <ErpKpiCard
          label={t('purchaseAnalysis.totalPurchaseValue')}
          value={formatCurrency(data.totalPurchaseValue)}
          icon={<ShoppingCart className="w-5 h-5" />}
          tone="sky"
          hint="Montant engagé sur la période"
        />
        <ErpKpiCard
          label={t('purchaseAnalysis.totalOrders')}
          value={formatNumber(data.totalOrders)}
          icon={<Truck className="w-5 h-5" />}
          tone="indigo"
          hint="Bons de commande"
        />
        <ErpKpiCard
          label={t('purchaseAnalysis.averageOrderValue')}
          value={formatCurrency(data.averageOrderValue)}
          icon={<TrendingUp className="w-5 h-5" />}
          tone="lime"
          hint="Montant moyen par bon"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
          <h3 className="text-[13px] font-semibold text-slate-900 mb-3">
            {t('purchaseAnalysis.purchasesOverTime')}
          </h3>
          <PurchaseChart data={purchaseOverTime} />
        </div>
        <div className="lg:col-span-5 bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs min-w-0">
          <h3 className="text-[13px] font-semibold text-slate-900 mb-3">
            {t('purchaseAnalysis.spendingBySupplier')}
          </h3>
          <StockChart data={spendingBySupplier} centerLabel="Achats" />
        </div>
      </div>

      <div className="bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
        <h3 className="text-[13px] font-semibold text-slate-900 mb-3">
          {t('purchaseAnalysis.topPurchasedProducts')}
        </h3>
        {topPurchasedProducts.length === 0 ? (
          <EmptyState icon="stock" title="Aucun produit acheté sur cette période" />
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
            <table className="w-full text-xs text-left text-slate-600">
              <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50/90 border-b border-[var(--border)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5">{t('stock.name')}</th>
                  <th scope="col" className="px-4 py-2.5 text-right">{t('sales.quantity')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {topPurchasedProducts.map((product) => (
                  <tr key={product.name} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{product.name}</td>
                    <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                      {formatNumber(product.quantity)}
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

export default PurchaseAnalysisView;
