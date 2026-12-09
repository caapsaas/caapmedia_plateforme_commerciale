import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../../i18n';
import { getOrderMaterialNeeds } from '../../services/apiPurchasing/apiMaterialNeeds';

/** Matière prévue au devis, réservée, consommée, et écart de coût prévu / réel. */
const OrderMaterialNeedsSection: React.FC<{ orderId: string }> = ({ orderId }) => {
    const { t, formatCurrency } = useI18n();
    const { data: needs = [], isLoading, isError } = useQuery({
        queryKey: ['orderMaterialNeeds', orderId],
        queryFn: () => getOrderMaterialNeeds(orderId),
    });

    if (isLoading) return <p className="text-sm text-slate-500">{t('materialNeeds.loading')}</p>;
    if (isError) return <p className="text-sm text-red-600">{t('materialNeeds.error')}</p>;
    if (!needs.length) return <p className="text-sm text-slate-500">{t('materialNeeds.none')}</p>;

    const fmtQty = (value: number, unit: string | null) => `${value}${unit ? ` ${unit}` : ''}`;
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-sm">
                <thead>
                    <tr className="text-left text-xs uppercase text-slate-500">
                        <th className="py-1 pr-2">{t('materialNeeds.item')}</th>
                        <th className="py-1 pr-2">{t('materialNeeds.planned')}</th>
                        <th className="py-1 pr-2">{t('materialNeeds.reserved')}</th>
                        <th className="py-1 pr-2">{t('materialNeeds.consumed')}</th>
                        <th className="py-1 text-right">{t('materialNeeds.costGap')}</th>
                    </tr>
                </thead>
                <tbody>
                    {needs.map((need) => {
                        const gap = need.consumedQty > 0 ? need.consumedCost - need.plannedCost : null;
                        return (
                            <tr key={need.id} className="border-t border-slate-100">
                                <td className="py-1.5 pr-2">{need.itemName}</td>
                                <td className="py-1.5 pr-2">{fmtQty(need.plannedQty, need.unit)}</td>
                                <td className="py-1.5 pr-2">
                                    {fmtQty(need.reservedQty, need.unit)}
                                    {need.missingQty > 0 && (
                                        <div className="text-xs text-red-600">
                                            {t('materialNeeds.missing', { qty: fmtQty(need.missingQty, need.unit) })}
                                        </div>
                                    )}
                                </td>
                                <td className="py-1.5 pr-2">{fmtQty(need.consumedQty, need.unit)}</td>
                                <td className={`py-1.5 text-right ${gap && gap > 0 ? 'text-red-600' : 'text-slate-700'}`}>
                                    {gap === null ? '—' : formatCurrency(gap)}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};

export default OrderMaterialNeedsSection;
