import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Barcode,
  Boxes,
  DollarSign,
  Layers,
  MapPin,
  Package,
  Ruler,
  ShieldAlert,
} from 'lucide-react';
import { StockItem, StockMovementType } from '../../types/models';
import { getStockMovements } from '../../services/apiPurchasing/apiStockMovements';
import { useI18n } from '../../i18n';
import { categoryToKeyMap, rangeToKeyMap } from '../../constants';
import { ErpKpiCard, MetadataGrid, SegmentedTickMeter } from '../ui';

const IN_TYPES = new Set<StockMovementType>([
  StockMovementType.PURCHASE_RECEIPT,
  StockMovementType.CUSTOMER_RETURN,
  StockMovementType.POSITIVE_ADJUSTMENT,
  StockMovementType.TRANSFER_IN,
]);

export interface ProductOverviewPanelProps {
  item: StockItem;
  subsidiaryId?: string;
  onClose: () => void;
  onEdit?: (item: StockItem) => void;
}

/**
 * Fiche détaillée Produit / Stock inspirée de VANTUS Inventory > Products :
 * - Hero produit avec pastilles état & grille de métadonnées 2x4 icônée,
 * - Gauche : Stock Overview avec jauges à bâtonnets verticaux (SegmentedTickMeter),
 * - Droite : Historique des mouvements de stock filtré pour cet article.
 */
const ProductOverviewPanel: React.FC<ProductOverviewPanelProps> = ({
  item,
  subsidiaryId,
  onClose,
  onEdit,
}) => {
  const { t, formatCurrency } = useI18n();

  const { data: allMovements = [], isLoading: isLoadingMovements } = useQuery({
    queryKey: ['stock-movements', 'product-detail', item.id, subsidiaryId],
    queryFn: () => getStockMovements(subsidiaryId ? { subsidiaryId } : {}),
  });

  const productMovements = useMemo(
    () =>
      allMovements.filter(
        (m: any) => m.itemId === item.id || m.item?.id === item.id || m.item?.name === item.name,
      ),
    [allMovements, item.id, item.name],
  );

  const unitLabel = item.baseUnit ? item.baseUnit.symbol || item.baseUnit.name : 'Unité';
  const minThreshold = item.minThreshold ?? 0;
  const maxReference = Math.max(item.stock, minThreshold > 0 ? minThreshold * 3 : 100);
  const isOut = item.stock <= 0;
  const isLow = item.minThreshold != null && item.stock < item.minThreshold;
  const cmpUnit = item.averageCost && item.averageCost > 0 ? item.averageCost : (item.costPrice ?? 0);
  const stockValue = item.stockValue ?? item.stock * cmpUnit;
  const healthTone: 'rose' | 'amber' | 'emerald' = isOut ? 'rose' : isLow ? 'amber' : 'emerald';

  return (
    <div className="space-y-5">
      {/* Barre retour + action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] bg-white border border-[var(--border)] text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Retour au catalogue</span>
        </button>

        {onEdit && (
          <button
            type="button"
            onClick={() => onEdit(item)}
            className="h-9 px-4 rounded-[var(--radius-sm)] bg-[#c6e911] hover:bg-[#b4d60e] text-slate-900 text-xs font-semibold cursor-pointer transition-colors"
          >
            Modifier la fiche
          </button>
        )}
      </div>

      {/* Hero Product Details (style VANTUS) */}
      <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          {/* Identité visuelle */}
          <div className="flex items-start gap-4 min-w-0 lg:max-w-xs">
            <div className="h-14 w-14 rounded-[var(--radius-md)] bg-[#F4FCE3] border border-[#DCF29D] text-[#3F5300] flex items-center justify-center shrink-0">
              <Package className="h-7 w-7" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 truncate">{item.name}</h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    isOut
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : isLow
                        ? 'bg-amber-50 text-amber-700 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {isOut ? 'Rupture' : isLow ? 'Sous seuil' : 'Actif · En stock'}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-400">{item.sku || item.id.slice(0, 10)}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                    item.stockManaged
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {item.stockManaged ? 'Suivi stock activé' : 'Sans suivi stock'}
                </span>
              </div>
            </div>
          </div>

          {/* Grille de métadonnées 2x4 avec icônes */}
          <div className="flex-1">
            <MetadataGrid
              columns={4}
              items={[
                {
                  label: 'Référence / SKU',
                  value: item.sku || item.id.slice(0, 8),
                  icon: <Barcode className="h-3.5 w-3.5" />,
                },
                {
                  label: t('stock.category'),
                  value: t(categoryToKeyMap[item.category] || item.category),
                  icon: <Layers className="h-3.5 w-3.5" />,
                },
                {
                  label: t('stock.range'),
                  value: item.productRange ? t(rangeToKeyMap[item.productRange] || item.productRange) : 'Standard',
                  icon: <Boxes className="h-3.5 w-3.5" />,
                },
                {
                  label: t('stock.warehouse'),
                  value: item.warehouse || 'Entrepôt principal',
                  icon: <MapPin className="h-3.5 w-3.5" />,
                },
                {
                  label: 'Unité de base',
                  value: unitLabel,
                  icon: <Ruler className="h-3.5 w-3.5" />,
                },
                {
                  label: t('stock.cmp'),
                  value: cmpUnit > 0 ? formatCurrency(Number(cmpUnit)) : '—',
                  icon: <DollarSign className="h-3.5 w-3.5" />,
                },
                {
                  label: t('stock.lastPurchaseCost'),
                  value: item.costPrice != null ? formatCurrency(Number(item.costPrice)) : '—',
                  icon: <DollarSign className="h-3.5 w-3.5" />,
                },
                {
                  label: 'Seuil minimum',
                  value: item.minThreshold != null ? `${item.minThreshold} ${unitLabel}` : 'Non défini',
                  icon: <ShieldAlert className="h-3.5 w-3.5" />,
                },
                {
                  label: 'Stock actuel',
                  value: `${item.stock.toLocaleString('fr-FR')} ${unitLabel}`,
                  icon: <Package className="h-3.5 w-3.5" />,
                },
              ]}
            />
          </div>
        </div>
      </div>

      {/* 3 KPIs rapides (style VANTUS) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ErpKpiCard
          label="Quantité disponible"
          value={`${item.stock.toLocaleString('fr-FR')} ${unitLabel}`}
          tone={healthTone}
          hint={minThreshold > 0 ? `Seuil alerte : ${minThreshold} ${unitLabel}` : 'Sans seuil mini'}
        />
        <ErpKpiCard
          label="Valeur immobilisée (CMP)"
          value={formatCurrency(stockValue)}
          tone="sky"
          hint="Basée sur le Coût Moyen Pondéré"
        />
        <ErpKpiCard
          label="Mouvements enregistrés"
          value={productMovements.length}
          tone="indigo"
          hint="Entrées, sorties et ajustements"
        />
      </div>

      {/* Split bas : Stock Overview (gauche) + Historique mouvements (droite) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-5">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Aperçu du Stock</h4>
            <p className="text-xs text-slate-500 mt-0.5">
              {isOut
                ? 'Rupture constatée — réapprovisionnement urgent requis.'
                : isLow
                  ? 'Niveau sous le seuil de sécurité configuré.'
                  : 'Couverture de stock saine pour les commandes et l’atelier.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-[var(--radius-md)] bg-slate-50/80 border border-[var(--border)]">
              <p className="text-[11px] text-slate-400">Valeur stock</p>
              <p className="text-sm font-bold tabular-nums text-slate-900 mt-0.5">
                {formatCurrency(stockValue)}
              </p>
            </div>
            <div className="p-3 rounded-[var(--radius-md)] bg-slate-50/80 border border-[var(--border)]">
              <p className="text-[11px] text-slate-400">Seuil alerte</p>
              <p className="text-sm font-bold tabular-nums text-slate-900 mt-0.5">
                {minThreshold > 0 ? `${minThreshold} ${unitLabel}` : 'Aucun'}
              </p>
            </div>
          </div>

          <div className="space-y-4 pt-1">
            <SegmentedTickMeter
              label="Stock Disponible"
              statusLabel={isOut ? 'Rupture' : isLow ? 'Réappro. conseillé' : 'Prêt pour production'}
              statusTone={healthTone}
              barTone={isOut ? 'rose' : isLow ? 'amber' : 'cyan'}
              currentValue={item.stock}
              maxValue={maxReference}
              currentText={`${item.stock.toLocaleString('fr-FR')} ${unitLabel}`}
              maxText={`Cible ${maxReference.toLocaleString('fr-FR')}`}
            />

            {minThreshold > 0 && (
              <SegmentedTickMeter
                label="Marge de sécurité"
                statusLabel={item.stock >= minThreshold ? 'Au-dessus du seuil' : 'Déficit'}
                statusTone={item.stock >= minThreshold ? 'emerald' : 'rose'}
                barTone={item.stock >= minThreshold ? 'emerald' : 'rose'}
                currentValue={Math.min(item.stock, minThreshold * 2)}
                maxValue={minThreshold * 2}
                currentText={`${item.stock.toLocaleString('fr-FR')} ${unitLabel}`}
                maxText={`Seuil ${minThreshold.toLocaleString('fr-FR')}`}
              />
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">Derniers mouvements</h4>
            <span className="text-xs text-slate-400">{productMovements.length} opération(s)</span>
          </div>

          {isLoadingMovements ? (
            <div className="p-5 space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-9 bg-slate-50 rounded animate-pulse" />
              ))}
            </div>
          ) : productMovements.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              Aucun mouvement enregistré pour cet article.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide border-b border-[var(--border)]">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">Date</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Type</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Quantité</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Motif</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {productMovements.slice(0, 10).map((m: any) => {
                    const isIn = IN_TYPES.has(m.type);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                          {new Date(m.createdAt).toLocaleDateString('fr-FR')}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-700">
                          {t(`stockMovements.types.${m.type}`)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-bold tabular-nums ${
                            isIn ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isIn ? `+${m.quantity}` : `-${m.quantity}`}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 truncate max-w-[180px]">
                          {m.reason || '—'}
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
    </div>
  );
};

export default ProductOverviewPanel;
