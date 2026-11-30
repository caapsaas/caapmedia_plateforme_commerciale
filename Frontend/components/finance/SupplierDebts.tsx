import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DebtStatus, Subsidiary, SupplierCreditNoteStatus, SupplierDebt, UserRole } from '../../types';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
    applySupplierCreditNote,
    createSupplierCreditNote,
    getSupplierCreditNotes,
} from '../../services/apiFinance/apiDebts';
import { exportToCsv } from '../../utils/csvExporter';
import { exportToPdf } from '../../utils/pdfExporter';
import IconPrint from '../icons/IconPrint';
import IconExport from '../icons/IconExport';
import IconPdf from '../icons/IconPdf';
import IconCoins from '../icons/IconCoins';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import PaySupplierDebtModal from './PaySupplierDebtModal';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import { ErpKpiCard, SegmentedProgressBar } from '../ui';
import ErpSelect from '../ui/ErpSelect';
import { Receipt } from 'lucide-react';

interface SupplierDebtsProps {
    // `null` = vue consolidée toutes filiales (SUPER_ADMIN, "Toutes les
    // filiales" — voir Finance.tsx). Auparavant `effectiveSubsidiary`
    // retombait toujours sur la première filiale de la liste, empêchant
    // le SUPER_ADMIN de voir les dettes (payées ou non) des autres filiales.
    subsidiary: Subsidiary | null;
    supplierDebts: SupplierDebt[];
    isLoading?: boolean;
}

// `debt.dueDate` était affiché brut (ISO, ex: "2026-08-15T00:00:00.000Z")
// au lieu d'une date localisée.
const fmtDate = (date?: string | null, language = 'fr') => {
    if (!date) return '—';
    const d = new Date(date);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString(language);
};

const SupplierDebts: React.FC<SupplierDebtsProps> = ({ subsidiary, supplierDebts: allSupplierDebts, isLoading = false }) => {
    const { t, formatCurrency, language } = useI18n();
    const { user } = useAuth();
    // Le paiement d'une dette fournisseur prélève le Coffre-fort/la Banque
    // (comptes autorisés au rôle super-admin) : réservé au SUPER_ADMIN, comme tout
    // décaissement SAFE/BANQUE (voir Pages/Disbursement.tsx). Les autres
    // rôles voient la liste mais ne peuvent pas payer.
    // activeRole prime sur userRole (apercu de role SUPER_ADMIN, voir Purchasing.tsx pour le meme correctif).
    const toast = useToast();
    const queryClient = useQueryClient();
    const activeRole = user?.activeRole ?? user?.userRole;
    const canPayDebt = activeRole === UserRole.SUPER_ADMIN || activeRole === UserRole.FINANCIAL_DIRECTOR;
    const isConsolidated = subsidiary === null;
    const supplierDebts = isConsolidated
        ? allSupplierDebts
        : allSupplierDebts.filter(d => d.subsidiaryId === subsidiary.id);
    const { pageItems: pageDebts, meta: debtsMeta, setPage } = useClientPagination(supplierDebts);
    const totalDebts = supplierDebts.filter(d => d.status !== DebtStatus.PAYER).reduce((acc, debt) => acc + Number(debt.amount), 0);
    const colSpan = isConsolidated ? 7 : 6;

    const [debtToPay, setDebtToPay] = useState<SupplierDebt | null>(null);
    const [showCreditNoteModal, setShowCreditNoteModal] = useState(false);
    const [creditNoteForm, setCreditNoteForm] = useState({
        supplierDebtId: '',
        creditNoteNumber: '',
        amount: '',
        reason: '',
    });

    const { data: creditNotes = [] } = useQuery({
        queryKey: ['supplierCreditNotes'],
        queryFn: getSupplierCreditNotes,
    });

    const createCreditNoteMutation = useMutation({
        mutationFn: () =>
            createSupplierCreditNote({
                supplierDebtId: creditNoteForm.supplierDebtId,
                creditNoteNumber: creditNoteForm.creditNoteNumber.trim(),
                amount: parseFloat(creditNoteForm.amount) || 0,
                reason: creditNoteForm.reason.trim(),
            }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['supplierCreditNotes'] });
            setShowCreditNoteModal(false);
            setCreditNoteForm({ supplierDebtId: '', creditNoteNumber: '', amount: '', reason: '' });
            toast.success(t('supplierDebts.creditNotes.createSuccess'));
        },
        onError: (err: any) => toast.error(err?.response?.data?.message || t('common.error')),
    });

    const applyCreditNoteMutation = useMutation({
        mutationFn: (id: string) => applySupplierCreditNote(id),
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['supplierCreditNotes'] }),
                queryClient.invalidateQueries({ queryKey: ['supplierDebts'] }),
                queryClient.invalidateQueries({ queryKey: ['purchaseOrders'] }),
            ]);
            toast.success(t('supplierDebts.creditNotes.applySuccess'));
        },
        onError: (err: any) => toast.error(err?.response?.data?.message || t('common.error')),
    });

    const getStatusClass = (status: SupplierDebt['status']) => {
        switch (status) {
            case DebtStatus.PAYER: return 'bg-green-100 text-green-800';
            case DebtStatus.PARTIELLEMENT_PAYE: return 'bg-amber-100 text-amber-800';
            case DebtStatus.A_PAYER: return 'bg-blue-100 text-blue-800';
            case DebtStatus.EN_ATTENTE: return 'bg-amber-100 text-amber-800';
            default: return 'bg-slate-100 text-slate-800';
        }
    }

    const getTranslatedStatus = (status: SupplierDebt['status']) => {
        switch (status) {
            case DebtStatus.PAYER: return t('supplierDebts.statusPaid');
            case DebtStatus.PARTIELLEMENT_PAYE: return t('supplierDebts.statusPartiallyPaid');
            case DebtStatus.A_PAYER: return t('supplierDebts.statusToPay');
            case DebtStatus.EN_ATTENTE: return t('supplierDebts.statusPending');
            default: return status;
        }
    }

    const handlePrint = () => window.print();

    const exportHeaders = [
        { key: 'supplierName', label: t('supplierDebts.supplier') },
        ...(isConsolidated ? [{ key: 'subsidiaryName', label: 'Filiale' }] : []),
        { key: 'invoiceId', label: t('supplierDebts.invoiceId') },
        { key: 'dueDate', label: t('supplierDebts.dueDate') },
        { key: 'amount', label: t('supplierDebts.amount') },
        { key: 'status', label: t('supplierDebts.status') },
    ];

    const handleExport = () => {
        const data = supplierDebts.map(d => ({
            ...d,
            subsidiaryName: d.subsidiary?.subsidiaryName ?? '—',
            status: getTranslatedStatus(d.status),
        }));
        exportToCsv('dettes_fournisseurs', exportHeaders, data);
    };

    const handleExportPdf = () => {
        const data = supplierDebts.map(d => ({
            ...d,
            subsidiaryName: d.subsidiary?.subsidiaryName ?? '—',
            status: getTranslatedStatus(d.status),
            amount: formatCurrency(d.amount),
            dueDate: fmtDate(d.dueDate, language),
        }));
        exportToPdf(t('supplierDebts.trackingTitle'), exportHeaders, data, 'dettes_fournisseurs');
    };

    const paidDebts = supplierDebts.filter(d => d.status === DebtStatus.PAYER);
    const partialDebts = supplierDebts.filter(d => d.status === DebtStatus.PARTIELLEMENT_PAYE);
    const unpaidDebts = supplierDebts.filter(d => d.status === DebtStatus.A_PAYER || d.status === DebtStatus.EN_ATTENTE);
    const paidAmount = paidDebts.reduce((sum, d) => sum + Number(d.amount), 0);
    const partialAmount = partialDebts.reduce((sum, d) => sum + Number(d.amount), 0);
    const unpaidAmount = unpaidDebts.reduce((sum, d) => sum + Number(d.amount), 0);
    const allDebtsAmount = paidAmount + partialAmount + unpaidAmount;

    return (
        <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 no-print items-stretch">
                 <div className="lg:col-span-4">
                    <ErpKpiCard
                        label={t('supplierDebts.totalDebts')}
                        value={formatCurrency(totalDebts)}
                        icon={<Receipt className="w-5 h-5" />}
                        tone="amber"
                        hint={t('supplierDebts.totalDebtsDesc')}
                        className="h-full"
                    />
                 </div>
                 <div className="lg:col-span-8">
                    <SegmentedProgressBar
                        title="Répartition des factures fournisseurs"
                        totalLabel={`${supplierDebts.length} facture(s)`}
                        totalValue={formatCurrency(allDebtsAmount)}
                        className="h-full flex flex-col justify-between"
                        segments={[
                            {
                                key: 'paid',
                                label: 'Payées',
                                countLabel: `${paidDebts.length} fact.`,
                                value: paidAmount,
                                formattedValue: formatCurrency(paidAmount),
                                barClass: 'bg-emerald-500',
                                dotClass: 'bg-emerald-500',
                            },
                            {
                                key: 'partial',
                                label: 'Partiellement payées',
                                countLabel: `${partialDebts.length} fact.`,
                                value: partialAmount,
                                formattedValue: formatCurrency(partialAmount),
                                barClass: 'bg-amber-400',
                                dotClass: 'bg-amber-400',
                            },
                            {
                                key: 'unpaid',
                                label: 'À payer',
                                countLabel: `${unpaidDebts.length} fact.`,
                                value: unpaidAmount,
                                formattedValue: formatCurrency(unpaidAmount),
                                barClass: 'bg-rose-500',
                                dotClass: 'bg-rose-500',
                            },
                        ]}
                    />
                 </div>
            </div>

            <div className="bg-white p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                    <h3 className="text-base font-semibold text-slate-900">{t('supplierDebts.trackingTitle')}</h3>
                    <div className="flex flex-wrap gap-2 no-print self-start md:self-center">
                        <button onClick={handlePrint} className="flex items-center space-x-2 px-3 py-2 bg-slate-200 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-300 transition-colors">
                            <IconPrint className="h-4 w-4" />
                            <span>{t('common.print')}</span>
                        </button>
                        <button onClick={handleExport} className="flex items-center space-x-2 px-3 py-2 bg-slate-200 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-300 transition-colors">
                            <IconExport className="h-4 w-4" />
                            <span>{t('common.export')}</span>
                        </button>
                        <button onClick={handleExportPdf} className="flex items-center space-x-2 px-3 py-2 bg-slate-200 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-300 transition-colors">
                            <IconPdf className="h-4 w-4" />
                            <span>{t('common.exportPdf')}</span>
                        </button>
                    </div>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-[13px] text-left text-slate-700">
                        <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                            <tr>
                                <th scope="col" className="px-4 py-2.5">{t('supplierDebts.supplier')}</th>
                                {isConsolidated && <th scope="col" className="px-4 py-2.5">Filiale</th>}
                                <th scope="col" className="px-4 py-2.5">{t('supplierDebts.invoiceId')}</th>
                                <th scope="col" className="px-4 py-2.5">{t('supplierDebts.dueDate')}</th>
                                <th scope="col" className="px-4 py-2.5 text-right">{t('supplierDebts.amount')}</th>
                                <th scope="col" className="px-4 py-2.5 text-center">{t('supplierDebts.status')}</th>
                                <th scope="col" className="px-4 py-2.5 text-center no-print">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <TableSkeleton rows={8} columns={colSpan} />
                            ) : supplierDebts.length === 0 ? (
                                <tr>
                                    <td colSpan={colSpan}>
                                        <EmptyState icon="truck" title={t('supplierDebts.trackingTitle')} />
                                    </td>
                                </tr>
                            ) : pageDebts.map((debt) => (
                                <tr key={debt.id} className="bg-white border-b border-slate-100 hover:bg-slate-50/70 transition-colors">
                                    <td className="px-4 py-3 font-medium text-slate-900">{debt.supplierName}</td>
                                    {isConsolidated && (
                                        <td className="px-4 py-3 text-slate-500">{debt.subsidiary?.subsidiaryName ?? '—'}</td>
                                    )}
                                    <td className="px-4 py-3">
                                        {debt.invoiceUrl ? (
                                            <a href={debt.invoiceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-800 hover:underline">
                                                {debt.invoiceId}
                                            </a>
                                        ) : (
                                            debt.invoiceId
                                        )}
                                    </td>
                                    <td className="px-4 py-3">{fmtDate(debt.dueDate, language)}</td>
                                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(debt.amount)}</td>
                                    <td className="px-4 py-3 text-center">
                                        <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getStatusClass(debt.status)}`}>
                                            {getTranslatedStatus(debt.status)}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-center no-print">
                                        {debt.status !== DebtStatus.PAYER && canPayDebt && (
                                            <button
                                                onClick={() => setDebtToPay(debt)}
                                                className="p-2 text-slate-500 hover:text-orange-600 hover:bg-orange-100 rounded-full transition-colors"
                                                title={t('supplierDebts.pay')}
                                            >
                                                <IconCoins className="h-5 w-5" />
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {!isLoading && <Pagination meta={debtsMeta} onPageChange={setPage} />}
            </div>

            <div className="bg-white p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-slate-800">
                        {t('supplierDebts.creditNotes.title')}
                    </h3>
                    {canPayDebt && (
                        <button
                            onClick={() => setShowCreditNoteModal(true)}
                            className="h-9 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#adc40f] transition-colors"
                        >
                            {t('supplierDebts.creditNotes.add')}
                        </button>
                    )}
                </div>
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
                    <table className="w-full text-[13px] text-left text-slate-700">
                        <thead className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider bg-[var(--muted)] border-b border-[var(--border)]">
                            <tr>
                                <th className="px-4 py-2.5">{t('supplierDebts.creditNotes.number')}</th>
                                <th className="px-4 py-2.5">{t('supplierDebts.supplier')}</th>
                                <th className="px-4 py-2.5">{t('supplierDebts.invoiceId')}</th>
                                <th className="px-4 py-2.5 text-right">{t('supplierDebts.amount')}</th>
                                <th className="px-4 py-2.5 text-center">{t('supplierDebts.status')}</th>
                                <th className="px-4 py-2.5 text-center no-print">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                            {creditNotes.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-400">
                                        —
                                    </td>
                                </tr>
                            ) : creditNotes.map((cn) => (
                                <tr key={cn.id} className="hover:bg-slate-50/70 transition-colors">
                                    <td className="px-4 py-2 font-mono text-xs text-slate-800">{cn.creditNoteNumber}</td>
                                    <td className="px-4 py-2">{cn.supplierName}</td>
                                    <td className="px-4 py-2">{cn.supplierDebt?.invoiceId ?? '—'}</td>
                                    <td className="px-4 py-2 text-right font-semibold tabular-nums">{formatCurrency(cn.amount)}</td>
                                    <td className="px-4 py-2 text-center">
                                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${cn.status === SupplierCreditNoteStatus.APPLIED ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'}`}>
                                            {cn.status}
                                        </span>
                                    </td>
                                    <td className="px-4 py-2 text-center no-print">
                                        {canPayDebt && cn.status === SupplierCreditNoteStatus.ACTIVE && (
                                            <button
                                                onClick={() => applyCreditNoteMutation.mutate(cn.id)}
                                                disabled={applyCreditNoteMutation.isPending}
                                                className="px-2.5 py-1 text-xs font-semibold bg-emerald-600 text-white rounded hover:bg-emerald-700 disabled:opacity-50"
                                            >
                                                {t('supplierDebts.creditNotes.apply')}
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {showCreditNoteModal && (
                <div className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4" onClick={() => setShowCreditNoteModal(false)}>
                    <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-lg font-bold text-slate-800">{t('supplierDebts.creditNotes.createTitle')}</h3>
                        <ErpSelect
                            value={creditNoteForm.supplierDebtId}
                            onChange={(val) => setCreditNoteForm((p) => ({ ...p, supplierDebtId: val }))}
                            placeholder={`-- ${t('supplierDebts.creditNotes.selectDebt')} --`}
                            ariaLabel={t('supplierDebts.creditNotes.selectDebt')}
                            size="md"
                            className="w-full"
                            options={[
                                { value: '', label: `-- ${t('supplierDebts.creditNotes.selectDebt')} --` },
                                ...supplierDebts
                                    .filter((d) => d.status !== DebtStatus.PAYER)
                                    .map((d) => ({
                                        value: d.id,
                                        label: `${d.supplierName} — ${d.invoiceId} (${formatCurrency(d.amount)})`,
                                    })),
                            ]}
                        />
                        <input
                            type="text"
                            placeholder={t('supplierDebts.creditNotes.number')}
                            value={creditNoteForm.creditNoteNumber}
                            onChange={(e) => setCreditNoteForm((p) => ({ ...p, creditNoteNumber: e.target.value }))}
                            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                        />
                        <input
                            type="number"
                            min="1"
                            placeholder={t('supplierDebts.amount')}
                            value={creditNoteForm.amount}
                            onChange={(e) => setCreditNoteForm((p) => ({ ...p, amount: e.target.value }))}
                            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                        />
                        <textarea
                            rows={2}
                            placeholder={t('supplierDebts.creditNotes.reason')}
                            value={creditNoteForm.reason}
                            onChange={(e) => setCreditNoteForm((p) => ({ ...p, reason: e.target.value }))}
                            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                        />
                        <div className="flex justify-end gap-2">
                            <button onClick={() => setShowCreditNoteModal(false)} className="px-4 py-2 text-sm bg-slate-200 rounded-md">{t('common.cancel')}</button>
                            <button
                                onClick={() => createCreditNoteMutation.mutate()}
                                disabled={createCreditNoteMutation.isPending || !creditNoteForm.supplierDebtId || !creditNoteForm.creditNoteNumber || !creditNoteForm.amount}
                                className="px-4 py-2 text-sm font-semibold bg-[#c6e911] text-slate-900 rounded-md disabled:opacity-50"
                            >
                                {t('common.save')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <PaySupplierDebtModal
                isOpen={!!debtToPay}
                onClose={() => setDebtToPay(null)}
                debtId={debtToPay?.id ?? null}
                subsidiaryId={debtToPay?.subsidiaryId ?? ''}
                supplierName={debtToPay?.supplierName ?? ''}
                reference={debtToPay?.invoiceId ?? ''}
                totalAmount={debtToPay?.purchaseOrder?.totalAmount ?? debtToPay?.amount ?? 0}
                amountPaid={debtToPay?.purchaseOrder?.amountPaid ?? 0}
                remainingAmount={debtToPay?.amount ?? 0}
            />
        </div>
    );
};

export default SupplierDebts;
