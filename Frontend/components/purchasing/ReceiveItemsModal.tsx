import React, { useState } from 'react';
import {
    PurchaseNonConformityAction,
    PurchaseNonConformityIssue,
    PurchaseOrder,
} from '../../types';
import { ReceiveItemsDto, ReceiveNonConformityDto } from '../../services/apiPurchasing/apiPurchase_order';
import { useI18n } from '../../i18n';
import { ErpSelect } from '../ui';

interface ReceiveItemsModalProps {
    isOpen: boolean;
    onClose: () => void;
    purchaseOrder: PurchaseOrder;
    onReceive: (poId: string, payload: ReceiveItemsDto) => void;
}

interface NonConformityDraft {
    enabled: boolean;
    quantityRejected: number;
    issueType: PurchaseNonConformityIssue;
    actionTaken: PurchaseNonConformityAction;
    reason: string;
    createCreditNote: boolean;
}

const ReceiveItemsModal: React.FC<ReceiveItemsModalProps> = ({ isOpen, onClose, purchaseOrder, onReceive }) => {
    const { t } = useI18n();
    const [receivedQuantities, setReceivedQuantities] = useState<Record<string, number>>({});
    const [nonConformities, setNonConformities] = useState<Record<string, NonConformityDraft>>({});
    
    const handleQuantityChange = (purchaseOrderItemId: string, value: string) => {
        const quantity = parseInt(value, 10);
        // item.id (ligne de commande) et non item.productId (article) — c'est
        // l'id attendu par le backend (ReceiveItemsDto.purchaseOrderItemId).
        const item = purchaseOrder.items.find(i => i.id === purchaseOrderItemId);
        if (!item) return;
        
        const maxReceivable = item.quantity - item.quantityReceived - (item.quantityReturned ?? 0);
        const newQuantity = isNaN(quantity) ? 0 : Math.max(0, Math.min(quantity, maxReceivable));

        setReceivedQuantities(prev => ({ ...prev, [purchaseOrderItemId]: newQuantity }));
    };

    const toggleNc = (itemId: string) => {
        setNonConformities(prev => {
            const current = prev[itemId];
            return {
                ...prev,
                [itemId]: current
                    ? { ...current, enabled: !current.enabled }
                    : {
                        enabled: true,
                        quantityRejected: 1,
                        issueType: 'DAMAGED',
                        actionTaken: 'RETURN_TO_SUPPLIER',
                        reason: '',
                        createCreditNote: false,
                    },
            };
        });
    };

    const updateNc = (itemId: string, patch: Partial<NonConformityDraft>) => {
        setNonConformities(prev => {
            const current: NonConformityDraft = prev[itemId] ?? {
                enabled: true,
                quantityRejected: 1,
                issueType: 'DAMAGED',
                actionTaken: 'RETURN_TO_SUPPLIER',
                reason: '',
                createCreditNote: false,
            };
            return {
                ...prev,
                [itemId]: { ...current, ...patch },
            };
        });
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const itemsToReceive = Object.entries(receivedQuantities)
            .map(([purchaseOrderItemId, quantityReceived]) => ({ purchaseOrderItemId, quantityReceived }))
            .filter(item => item.quantityReceived > 0);
        const ncList: ReceiveNonConformityDto[] = Object.entries(nonConformities)
            .filter(([, nc]) => nc.enabled && nc.quantityRejected > 0 && nc.reason.trim().length > 0)
            .map(([purchaseOrderItemId, nc]) => ({
                purchaseOrderItemId,
                quantityRejected: nc.quantityRejected,
                issueType: nc.issueType,
                actionTaken: nc.actionTaken,
                reason: nc.reason.trim(),
                createCreditNote: nc.createCreditNote || undefined,
            }));
        
        if (itemsToReceive.length > 0 || ncList.length > 0) {
            onReceive(purchaseOrder.id, {
                ...(itemsToReceive.length > 0 ? { items: itemsToReceive } : {}),
                ...(ncList.length > 0 ? { nonConformities: ncList } : {}),
            });
        }
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl" onClick={e => e.stopPropagation()}>
                <form onSubmit={handleSubmit}>
                    <div className="p-6 border-b">
                        <h3 className="text-lg font-bold text-slate-900">{t('purchasing.receiveItemsModal.title')}</h3>
                        <p className="text-sm text-slate-500">{t('purchasing.poNumber')}: {purchaseOrder.id}</p>
                    </div>
                    <div className="p-6 max-h-[60vh] overflow-y-auto">
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left">
                                <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                                    <tr>
                                        <th className="px-4 py-2">{t('purchasing.form.product')}</th>
                                        <th className="px-4 py-2 text-center">{t('purchasing.receiveItemsModal.unit')}</th>
                                        <th className="px-4 py-2 text-center">{t('purchasing.receiveItemsModal.ordered')}</th>
                                        <th className="px-4 py-2 text-center">{t('purchasing.receiveItemsModal.alreadyReceived')}</th>
                                        <th className="px-4 py-2 text-center">{t('purchasing.receiveItemsModal.quantityToReceive')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {purchaseOrder.items.map(item => {
                                        const remaining = Math.max(0, item.quantity - item.quantityReceived - (item.quantityReturned ?? 0));
                                        const unit = item.purchaseUnit ?? item.product?.baseUnit;
                                        const unitLabel = unit ? (unit.symbol || unit.name) : null;
                                        const nc = nonConformities[item.id];
                                        return (
                                            <React.Fragment key={item.id}>
                                                <tr className="border-b">
                                                    <td className="px-4 py-3 font-medium">
                                                        <div>{item.productName}</div>
                                                        {remaining > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleNc(item.id)}
                                                                className="mt-1 text-[11px] font-semibold text-amber-700 hover:underline"
                                                            >
                                                                {nc?.enabled ? `− ${t('purchasing.nonConformity.title')}` : `+ ${t('purchasing.nonConformity.add')}`}
                                                            </button>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-center text-slate-500">{unitLabel ?? '—'}</td>
                                                    <td className="px-4 py-3 text-center">{item.quantity}</td>
                                                    <td className="px-4 py-3 text-center">{item.quantityReceived}</td>
                                                    <td className="px-4 py-3">
                                                        <input
                                                            type="number"
                                                            min="0"
                                                            max={remaining}
                                                            value={receivedQuantities[item.id] || ''}
                                                            onChange={e => handleQuantityChange(item.id, e.target.value)}
                                                            className="w-24 p-1 text-center border border-slate-300 rounded-md"
                                                            placeholder="0"
                                                            disabled={remaining === 0}
                                                        />
                                                    </td>
                                                </tr>
                                                {nc?.enabled && (
                                                    <tr className="bg-amber-50/70 border-b">
                                                        <td colSpan={5} className="px-4 py-3">
                                                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end text-xs">
                                                                <div>
                                                                    <label className="block text-slate-600 mb-1">{t('purchasing.nonConformity.qty')}</label>
                                                                    <input
                                                                        type="number"
                                                                        min="1"
                                                                        max={remaining}
                                                                        value={nc.quantityRejected}
                                                                        onChange={e => updateNc(item.id, { quantityRejected: Math.max(1, Number(e.target.value) || 1) })}
                                                                        className="w-full p-1.5 border border-amber-300 rounded bg-white"
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="block text-slate-600 mb-1">{t('purchasing.nonConformity.issueType')}</label>
                                                                    <ErpSelect<PurchaseNonConformityIssue>
                                                                        value={nc.issueType}
                                                                        onChange={val => updateNc(item.id, { issueType: val })}
                                                                        options={[
                                                                            { value: 'DAMAGED', label: t('purchasing.nonConformity.issues.DAMAGED') },
                                                                            { value: 'WRONG_ITEM', label: t('purchasing.nonConformity.issues.WRONG_ITEM') },
                                                                            { value: 'MISSING', label: t('purchasing.nonConformity.issues.MISSING') },
                                                                            { value: 'QUALITY_DEFECT', label: t('purchasing.nonConformity.issues.QUALITY_DEFECT') },
                                                                            { value: 'OTHER', label: t('purchasing.nonConformity.issues.OTHER') },
                                                                        ]}
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="block text-slate-600 mb-1">{t('purchasing.nonConformity.actionTaken')}</label>
                                                                    <ErpSelect<PurchaseNonConformityAction>
                                                                        value={nc.actionTaken}
                                                                        onChange={val => updateNc(item.id, { actionTaken: val })}
                                                                        options={[
                                                                            { value: 'RETURN_TO_SUPPLIER', label: t('purchasing.nonConformity.actions.RETURN_TO_SUPPLIER') },
                                                                            { value: 'CREDIT_NOTE_REQUESTED', label: t('purchasing.nonConformity.actions.CREDIT_NOTE_REQUESTED') },
                                                                            { value: 'ACCEPTED_WITH_DISCOUNT', label: t('purchasing.nonConformity.actions.ACCEPTED_WITH_DISCOUNT') },
                                                                        ]}
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="block text-slate-600 mb-1">{t('purchasing.nonConformity.reason')}</label>
                                                                    <input
                                                                        type="text"
                                                                        required
                                                                        value={nc.reason}
                                                                        onChange={e => updateNc(item.id, { reason: e.target.value })}
                                                                        placeholder="Ex: Colis abîmé"
                                                                        className="w-full p-1.5 border border-amber-300 rounded bg-white"
                                                                    />
                                                                </div>
                                                            </div>
                                                            <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={nc.createCreditNote}
                                                                    onChange={e => updateNc(item.id, { createCreditNote: e.target.checked })}
                                                                />
                                                                {t('purchasing.nonConformity.createCreditNote')}
                                                            </label>
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div className="px-6 py-4 bg-slate-50 flex justify-end space-x-3 rounded-b-lg">
                        <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition-colors">{t('common.cancel')}</button>
                        <button type="submit" className="h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors">{t('common.confirm')}</button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default ReceiveItemsModal;