import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { StockMovementType, UserRole } from '../../types/models';
import { getStockMovements } from '../../services/apiPurchasing/apiStockMovements';
import { useI18n } from '../../i18n';
import { useHasRole } from '../../hooks/useHasRole';
import IconPlus from '../icons/IconPlus';
import ManualStockMovementModal from './ManualStockMovementModal';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import { ErpSelect } from '../ui';

const IN_TYPES = new Set<StockMovementType>([
    StockMovementType.PURCHASE_RECEIPT,
    StockMovementType.CUSTOMER_RETURN,
    StockMovementType.POSITIVE_ADJUSTMENT,
    StockMovementType.TRANSFER_IN,
]);

const MANUAL_MOVEMENT_ROLES = [UserRole.ADMIN, UserRole.PURCHASING_MANAGER];

interface StockMovementsJournalProps {
    subsidiaryId?: string;
    readOnly: boolean;
}

const StockMovementsJournal: React.FC<StockMovementsJournalProps> = ({ subsidiaryId, readOnly }) => {
    const { t, formatCurrency } = useI18n();
    const { hasRole } = useHasRole();
    const [typeFilter, setTypeFilter] = useState<StockMovementType | ''>('');
    const [isModalOpen, setIsModalOpen] = useState(false);

    const { data: movements = [], isLoading } = useQuery({
        queryKey: ['stock-movements', typeFilter, subsidiaryId],
        queryFn: () => getStockMovements({
            ...(typeFilter ? { type: typeFilter } : {}),
            ...(subsidiaryId ? { subsidiaryId } : {}),
        }),
    });
    const { pageItems: pageMovements, meta: movementsMeta, setPage } = useClientPagination(movements);

    return (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-100 flex-wrap gap-3">
                <h3 className="text-base font-semibold text-slate-800">{t('stockMovements.title')}</h3>
                <div className="flex items-center gap-3">
                    <ErpSelect<StockMovementType | ''>
                        ariaLabel={t('stockMovements.type')}
                        value={typeFilter}
                        onChange={(val) => setTypeFilter(val)}
                        options={[
                            { value: '', label: t('stockMovements.allTypes') },
                            ...Object.values(StockMovementType).map(type => ({
                                value: type,
                                label: t(`stockMovements.types.${type}`),
                            })),
                        ]}
                        className="min-w-[195px]"
                    />
                    {!readOnly && hasRole(MANUAL_MOVEMENT_ROLES) && (
                        <button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-[#c6e911] text-slate-800 text-sm font-bold rounded-lg hover:bg-[#adc40f] transition-colors">
                            <IconPlus className="h-4 w-4" />
                            <span>{t('stockMovements.manual.newMovement')}</span>
                        </button>
                    )}
                </div>
            </div>

            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-400 uppercase tracking-wide border-b border-slate-200">
                        <tr>
                            <th className="px-5 py-3 text-left font-semibold">{t('stockMovements.date')}</th>
                            <th className="px-5 py-3 text-left font-semibold">{t('stockMovements.product')}</th>
                            <th className="px-5 py-3 text-left font-semibold">{t('stockMovements.type')}</th>
                            <th className="px-5 py-3 text-center font-semibold">{t('stockMovements.direction')}</th>
                            <th className="px-5 py-3 text-right font-semibold">{t('stockMovements.quantity')}</th>
                            <th className="px-5 py-3 text-right font-semibold">{t('stockMovements.unitCost')}</th>
                            <th className="px-5 py-3 text-right font-semibold">{t('stockMovements.totalCost')}</th>
                            <th className="px-5 py-3 text-right font-semibold">{t('stockMovements.cmpAfter')}</th>
                            <th className="px-5 py-3 text-left font-semibold">{t('stockMovements.reason')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {isLoading ? (
                            Array.from({ length: 5 }).map((_, i) => (
                                <tr key={i}>
                                    <td colSpan={9} className="px-5 py-3">
                                        <div className="h-3 bg-slate-100 rounded animate-pulse" style={{ width: `${60 + i * 7}%`, opacity: 1 - i * 0.15 }} />
                                    </td>
                                </tr>
                            ))
                        ) : movements.length === 0 ? (
                            <tr>
                                <td colSpan={9}>
                                    <EmptyState
                                        icon="stock"
                                        title={t('stockMovements.empty')}
                                        description={typeFilter ? 'Essayez de supprimer le filtre.' : undefined}
                                    />
                                </td>
                            </tr>
                        ) : pageMovements.map(movement => {
                            const isIn = IN_TYPES.has(movement.type);
                            return (
                                <tr key={movement.id} className="hover:bg-slate-50 transition-colors">
                                    <td className="px-5 py-3 text-slate-500 whitespace-nowrap text-xs">
                                        {new Date(movement.createdAt).toLocaleString('fr-FR')}
                                    </td>
                                    <td className="px-5 py-3 font-semibold text-slate-800">{movement.item?.name ?? '—'}</td>
                                    <td className="px-5 py-3 text-slate-500 text-xs">{t(`stockMovements.types.${movement.type}`)}</td>
                                    <td className="px-5 py-3 text-center">
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${isIn ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                            {isIn ? t('stockMovements.in') : t('stockMovements.out')}
                                        </span>
                                    </td>
                                    <td className={`px-5 py-3 text-right font-bold ${isIn ? 'text-green-600' : 'text-red-600'}`}>
                                        {isIn ? '+' : '−'}{movement.quantity}
                                    </td>
                                    <td className="px-5 py-3 text-right tabular-nums text-slate-600 text-xs">
                                        {movement.unitCost != null ? formatCurrency(Number(movement.unitCost)) : '—'}
                                    </td>
                                    <td className="px-5 py-3 text-right tabular-nums font-medium text-slate-800 text-xs">
                                        {movement.totalCost != null ? formatCurrency(Number(movement.totalCost)) : '—'}
                                    </td>
                                    <td className="px-5 py-3 text-right tabular-nums text-slate-500 text-xs">
                                        {movement.cmpAfter != null ? formatCurrency(Number(movement.cmpAfter)) : '—'}
                                    </td>
                                    <td className="px-5 py-3 text-slate-400 text-xs">{movement.reason || '—'}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                <Pagination meta={movementsMeta} onPageChange={setPage} />
            </div>

            <ManualStockMovementModal isOpen={!readOnly && isModalOpen} onClose={() => setIsModalOpen(false)} />
        </div>
    );
};

export default StockMovementsJournal;
