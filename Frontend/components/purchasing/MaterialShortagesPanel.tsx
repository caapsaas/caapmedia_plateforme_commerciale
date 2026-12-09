import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../../i18n';
import { getMaterialShortages, MaterialShortageGroup } from '../../services/apiPurchasing/apiMaterialNeeds';
import { CreatePurchaseOrderDto } from '../../services/apiPurchasing/apiPurchase_order';
import { PaymentTerms } from '../../types/models';
import { Button } from '../ui';

const DEFAULT_DELIVERY_DAYS = 7;

const inDays = (days: number) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
};

interface Props {
    onCreate: (dto: CreatePurchaseOrderDto) => void;
    isCreating: boolean;
}

/** Proposition d'achat : manques matière des commandes ouvertes, par fournisseur principal. */
const MaterialShortagesPanel: React.FC<Props> = ({ onCreate, isCreating }) => {
    const { t, formatCurrency } = useI18n();
    const { data: groups = [], isLoading, isError } = useQuery({
        queryKey: ['materialShortages'],
        queryFn: getMaterialShortages,
    });
    const [quantities, setQuantities] = useState<Record<string, number>>({});

    if (isLoading) return <p className="p-6 text-sm text-slate-500">{t('materialNeeds.loading')}</p>;
    if (isError) return <p className="p-6 text-sm text-red-600">{t('materialNeeds.error')}</p>;
    if (!groups.length) return <p className="p-6 text-sm text-slate-500">{t('materialNeeds.noShortage')}</p>;

    const qty = (itemId: string, fallback: number) => quantities[itemId] ?? fallback;
    const propose = (group: MaterialShortageGroup) => {
        if (!group.supplierId) return;
        onCreate({
            supplierId: group.supplierId,
            expectedDeliveryDate: inDays(DEFAULT_DELIVERY_DAYS),
            paymentTerms: PaymentTerms.CREDIT,
            items: group.lines
                .map((line) => ({
                    productId: line.itemId,
                    quantity: qty(line.itemId, line.quantity),
                    purchasePrice: line.purchasePrice,
                }))
                .filter((line) => line.quantity > 0),
        });
    };

    return (
        <div className="space-y-4">
            {groups.map((group) => (
                <section
                    key={group.supplierId ?? 'none'}
                    className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-white p-4"
                >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-semibold text-slate-900">
                            {group.supplierName ?? t('materialNeeds.noSupplier')}
                        </h3>
                        {group.supplierId ? (
                            <Button size="sm" disabled={isCreating} onClick={() => propose(group)}>
                                {t('materialNeeds.createPurchaseOrder')}
                            </Button>
                        ) : (
                            <span className="text-xs text-amber-700">{t('materialNeeds.setSupplierHint')}</span>
                        )}
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-left text-xs uppercase text-slate-500">
                                    <th className="py-1 pr-2">{t('materialNeeds.item')}</th>
                                    <th className="py-1 pr-2">{t('materialNeeds.orders')}</th>
                                    <th className="py-1 pr-2">{t('materialNeeds.quantity')}</th>
                                    <th className="py-1 text-right">{t('materialNeeds.price')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {group.lines.map((line) => (
                                    <tr key={line.itemId} className="border-t border-slate-100">
                                        <td className="py-1.5 pr-2">{line.itemName}</td>
                                        <td className="py-1.5 pr-2">{line.orderCount}</td>
                                        <td className="py-1.5 pr-2">
                                            <input
                                                type="number"
                                                min={0}
                                                aria-label={`${t('materialNeeds.quantity')} ${line.itemName}`}
                                                className="w-28 rounded border border-slate-300 px-2 py-1"
                                                value={qty(line.itemId, line.quantity)}
                                                onChange={(e) =>
                                                    setQuantities((prev) => ({
                                                        ...prev,
                                                        [line.itemId]: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                                                    }))
                                                }
                                            />
                                        </td>
                                        <td className="py-1.5 text-right">{formatCurrency(line.purchasePrice)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            ))}
        </div>
    );
};

export default MaterialShortagesPanel;
