import { getOrderOutstandingAmount } from '../../services/apiE-commerce/apiOrders';
import React, { useMemo, useState } from 'react';
import { Subsidiary, CreditAccount, UserRole } from '../../types';
import { getCustomerReceivables, CustomerReceivablesStats } from '../../services/apiStatistic/apiFinanceStats';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { exportToCsv } from '../../utils/csvExporter';
import { exportToPdf } from '../../utils/pdfExporter';
import IconPrint from '../icons/IconPrint';
import IconExport from '../icons/IconExport';
import IconPdf from '../icons/IconPdf';
import IconCash from '../icons/IconCash';
import IconEye from '../icons/IconEye';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getOrders, recordOrderPayment, settleReceivables, getOrderPaymentAccounts, PaymentAccount } from '../../services/apiE-commerce/apiOrders';
import ErpSelect from '../ui/ErpSelect';
import { getPublicContact } from '../../services/apiCrm/apicontacts';
import { getContactById } from '../../services/apiCrm/apicontacts';
import { CustomerPaymentMethod, Order, PaymentStatus, Contact } from '../../types';
import KpiCard from '../../Pages/KpiCard';
import IconCreditCard from '../icons/IconCreditCard';
import CreditDetailsModal from './CreditDetailsModal';
import CreditPaymentModal from './CreditPaymentModal';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';

interface CreditManagementProps {
    subsidiary: Subsidiary;
}


const CreditManagement: React.FC<CreditManagementProps> = ({ subsidiary }) => {
    const { t, formatCurrency } = useI18n();
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    // "Encaisser" est réservé au CAISSIER — le SUPER_ADMIN (vue consolidée
    // toutes filiales) ne doit voir que le suivi, jamais l'action d'encaissement.
    const activeRole = user?.activeRole ?? user?.userRole;
    const canRecordPayment = activeRole === UserRole.CAISSIER;
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedAccount, setSelectedAccount] = useState<CreditAccount | null>(null);
    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
    const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
    const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
    const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
    const [batchMethod, setBatchMethod] = useState<CustomerPaymentMethod>(CustomerPaymentMethod.CASH);
    const [batchAccountId, setBatchAccountId] = useState('');
    const [batchReference, setBatchReference] = useState('');

    // 1. Récupération des commandes avec statuts UNPAID et PARTIALLY_PAID
    const { data: orders = [], isLoading: isLoadingOrders } = useQuery<Order[]>({
        queryKey: ['orders', 'unpaid'],
        queryFn: () => getOrders({
            paymentStatus: PaymentStatus.UNPAID
        }).then(orders1 =>
            getOrders({
                paymentStatus: PaymentStatus.PARTIALLY_PAID
            }).then(orders2 => [...orders1, ...orders2])
        )
    });

    // 2. Récupération des informations clients pour obtenir les noms de société
    const { data: clients = {} } = useQuery<Record<string, Contact>>({
        queryKey: ['clients'],
        queryFn: async () => {
            const uniqueCustomerIds = [...new Set(orders.map(order => order.customerId))];
            const clientsData: Record<string, Contact> = {};

            await Promise.all(
                uniqueCustomerIds.map(async (customerId) => {
                    try {
                        const client = await getPublicContact(customerId);
                        clientsData[customerId] = client;
                    } catch (error) {
                        console.warn(`Impossible de récupérer le client ${customerId}:`, error);
                    }
                })
            );

            return clientsData;
        },
        enabled: orders.length > 0
    });

    // 3. Transformation des commandes en format de crédit pour l'affichage
    const transformedCredits = useMemo(() => {
        return orders.map(order => {
            const client = clients[order.customerId];
            return {
                id: order.id,
                clientName: order.customerName,
                companyName: client?.company || '',
                balance: getOrderOutstandingAmount(order), // Solde restant dû
                lastPaymentDate: order.paymentStatus === PaymentStatus.PARTIALLY_PAID ? order.paymentDueDate : '', // Date d'échéance pour partiellement payées
                orderDate: order.date, // Date de la commande
                paymentDueDate: order.paymentDueDate, // Date d'échéance de paiement
                subsidiaryId: order.subsidiaryId,
                originalOrder: order // Conserver la commande originale pour les actions
            };
        });
    }, [orders, clients]);

    // 4. Filtrage pour la barre de recherche
    const filteredCredits = useMemo(() => {
        // On ne montre que les crédits avec un solde > 0, hors commandes
        // annulées (une commande annulée n'est jamais une créance — voir
        // aussi balancesheet.service.ts::getCustomerReceivables, même règle).
        const activeCredits = transformedCredits.filter(
            c => Math.round(c.balance) > 0 && c.originalOrder.status !== 'CANCELLED',
        );
        const lowercasedTerm = searchTerm.toLowerCase();
        if (!lowercasedTerm) return activeCredits;
        return activeCredits.filter(credit =>
            credit.clientName.toLowerCase().includes(lowercasedTerm) ||
            (credit.companyName && credit.companyName.toLowerCase().includes(lowercasedTerm))
        );
    }, [transformedCredits, searchTerm]);
    const { pageItems: pageCredits, meta: creditsMeta, setPage } = useClientPagination(filteredCredits);

    // Calcul du total des dettes clients à partir des commandes filtrées
    const totalCustomerDebts = useMemo(() => {
        return filteredCredits.reduce((total, credit) => {
            const balance = Number(credit.balance) || 0;
            return total + balance;
        }, 0);
    }, [filteredCredits]);

    const { data: totalReceivablesData = { totalReceivables: 0 }, isLoading: isLoadingReceivable } = useQuery<CustomerReceivablesStats>({
        queryKey: ['totalReceivables'],
        queryFn: () => getCustomerReceivables({
            period: 'all_time',
        })
    });

    const handlePrint = () => {
        window.print();
        toast.info('Impression lancée', 'La page est en cours d\'impression.');
    };

    const handleExport = () => {
        try {
            const headers = [
                { key: 'clientName', label: t('credit.customerName') },
                { key: 'companyName', label: t('credit.company') },
                { key: 'balance', label: t('credit.balanceDue') },
                { key: 'lastPaymentDate', label: t('credit.lastPaymentDate') },
            ];
            exportToCsv('comptes_credits', headers, filteredCredits);
            toast.success('Export CSV réussi!', 'Les données ont été exportées au format CSV.');
        } catch (error) {
            toast.error('Erreur d\'export', 'Une erreur est survenue lors de l\'export CSV.');
        }
    };

    const handleExportPdf = () => {
        try {
            const headers = [
                { key: 'clientName', label: t('credit.customerName') },
                { key: 'companyName', label: t('credit.company') },
                { key: 'lastPaymentDate', label: t('credit.lastPaymentDate') },
                { key: 'balance', label: t('credit.balanceDue') },
            ];
            const data = filteredCredits.map(d => ({ ...d, balance: formatCurrency(d.balance) }));
            exportToPdf(t('credit.customerCreditTracking'), headers, data, 'credits_clients');
            toast.success('Export PDF réussi!', 'Les données ont été exportées au format PDF.');
        } catch (error) {
            toast.error('Erreur d\'export', 'Une erreur est survenue lors de l\'export PDF.');
        }
    };

    const handleViewDetails = (account: any) => {
        // Créer un objet compatible avec CreditAccount pour le modal
        const creditAccount: CreditAccount = {
            id: account.originalOrder.id,
            clientName: account.clientName,
            companyName: account.companyName,
            balance: account.balance,
            lastPaymentDate: account.lastPaymentDate,
            subsidiaryId: account.subsidiaryId,
            // Ajouter les propriétés attendues par le modal
            ...(account.originalOrder.customerId && { contactId: account.originalOrder.customerId })
        } as CreditAccount;

        setSelectedAccount(creditAccount);
        setIsDetailsModalOpen(true);
    };

    const handleRecordPayment = (account: any) => {
        // Créer un objet compatible avec CreditAccount pour le modal
        const creditAccount: CreditAccount = {
            id: account.originalOrder.id,
            clientName: account.clientName,
            companyName: account.companyName,
            balance: account.balance,
            lastPaymentDate: account.lastPaymentDate,
            subsidiaryId: account.subsidiaryId,
            // Ajouter les propriétés attendues par le modal
            ...(account.originalOrder.customerId && { contactId: account.originalOrder.customerId })
        } as CreditAccount;

        setSelectedAccount(creditAccount);
        setIsPaymentModalOpen(true);
    };

    // Mutation pour enregistrer un paiement
    const { mutate: recordPaymentMutate } = useMutation({
        mutationFn: ({ orderId, amount, paymentMethod }: { orderId: string; amount: number; paymentMethod: CustomerPaymentMethod }) =>
            recordOrderPayment({ orderId, amount, paymentMethod }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['orders', 'unpaid'] });
            toast.success('Paiement enregistré!', 'Le paiement a été enregistré avec succès.');
            setIsPaymentModalOpen(false);
        },
        onError: () => {
            toast.error('Erreur de paiement', 'Une erreur est survenue lors de l\'enregistrement du paiement.');
        }
    });

    const handlePaymentSubmit = (orderId: string, amount: number, paymentMethod: CustomerPaymentMethod) => {
        recordPaymentMutate({ orderId, amount, paymentMethod });
    };

    const selectedCredits = useMemo(
        () => filteredCredits.filter((c) => selectedOrderIds.includes(c.id)),
        [filteredCredits, selectedOrderIds],
    );
    const selectedTotal = useMemo(
        () => selectedCredits.reduce((s, c) => s + Number(c.balance || 0), 0),
        [selectedCredits],
    );

    const { data: paymentAccounts = [] } = useQuery<PaymentAccount[]>({
        queryKey: ['order-payment-accounts', subsidiary?.id, user?.id],
        queryFn: getOrderPaymentAccounts,
        enabled: canRecordPayment && isBatchModalOpen,
    });

    const isBatchCash = batchMethod === CustomerPaymentMethod.CASH;
    const isBatchBank = [
        CustomerPaymentMethod.BANK_TRANSFER,
        CustomerPaymentMethod.CARD,
        CustomerPaymentMethod.CHECK,
    ].includes(batchMethod);

    const { mutate: settleBatchMutate, isPending: isSettlingBatch } = useMutation({
        mutationFn: () =>
            settleReceivables({
                allocations: selectedCredits.map((c) => ({ orderId: c.id, amount: c.balance })),
                paymentMethod: batchMethod,
                ...(isBatchCash ? { cashRegisterId: batchAccountId } : {}),
                ...(isBatchBank || (!isBatchCash && batchAccountId) ? { bankAccountId: batchAccountId } : {}),
                ...(batchReference.trim() ? { transactionReference: batchReference.trim() } : {}),
            }),
        onSuccess: (res) => {
            void queryClient.invalidateQueries({ queryKey: ['orders'] });
            void queryClient.invalidateQueries({ queryKey: ['totalReceivables'] });
            void queryClient.invalidateQueries({ queryKey: ['treasury-accounts'] });
            toast.success(
                'Règlement groupé enregistré',
                `${res.settledCount} commande(s) encaissée(s) (${formatCurrency(res.totalSettled)}).`,
            );
            setSelectedOrderIds([]);
            setIsBatchModalOpen(false);
            setBatchAccountId('');
            setBatchReference('');
        },
        onError: (err: any) => {
            toast.error('Erreur', err?.response?.data?.message || 'Impossible de régler la sélection.');
        },
    });

    const toggleSelectOrder = (id: string) => {
        setSelectedOrderIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
        );
    };

    const kpiData = {
        titleKey: 'credit.totalReceivables',
        value: formatCurrency(isNaN(totalCustomerDebts) ? 0 : totalCustomerDebts),
        change: '', // Ajout de la propriété 'change' manquante
        icon: <IconCreditCard className="h-6 w-6 text-slate-500" />,
        changeType: 'increase' as const,
        descriptionKey: 'credit.totalReceivablesDesc'
    };

    const isLoading = isLoadingReceivable || isLoadingOrders;

    return (
        <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 no-print">
                <KpiCard {...kpiData} />
            </div>

            <div className="bg-white p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                    <h3 className="text-[15px] font-semibold text-slate-900">{t('credit.customerCreditTracking')}</h3>

                    <div className="flex flex-wrap gap-2 no-print">
                        {canRecordPayment && selectedOrderIds.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setIsBatchModalOpen(true)}
                                className="flex items-center space-x-2 px-3 py-2 bg-[#c6e911] text-slate-900 text-sm font-semibold rounded-md hover:bg-[#adc40f] transition-colors"
                            >
                                <IconCash className="h-4 w-4" />
                                <span>Régler sélection ({selectedOrderIds.length} · {formatCurrency(selectedTotal)})</span>
                            </button>
                        )}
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
                                {canRecordPayment && <th scope="col" className="px-3 py-2.5 w-8 no-print"></th>}
                                <th scope="col" className="px-4 py-2.5">{t('credit.customerName')}</th>
                                <th scope="col" className="px-4 py-2.5">{t('credit.company')}</th>
                                <th scope="col" className="px-4 py-2.5">{t('credit.lastPaymentDate')}</th>
                                <th scope="col" className="px-4 py-2.5 text-right">{t('credit.balanceDue')}</th>
                                <th scope="col" className="px-4 py-2.5 text-center no-print">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <TableSkeleton rows={5} columns={canRecordPayment ? 6 : 5} />
                            ) : filteredCredits.length > 0 ? (
                                pageCredits.map((account) => (
                                    <tr key={`credit-${account.id}-${account.clientName}`} className="border-b border-[var(--border)] last:border-b-0 hover:bg-slate-50">
                                        {canRecordPayment && (
                                            <td className="px-3 py-3 no-print">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedOrderIds.includes(account.id)}
                                                    onChange={() => toggleSelectOrder(account.id)}
                                                    aria-label={`Sélectionner ${account.clientName}`}
                                                    className="h-4 w-4 rounded border-slate-300 text-[#c6e911] focus:ring-[#c6e911]"
                                                />
                                            </td>
                                        )}
                                        <td className="px-4 py-3 font-medium text-slate-900">{account.clientName}</td>
                                        <td className="px-4 py-3">{account.companyName}</td>
                                        <td className="px-4 py-3">{account.lastPaymentDate ? new Date(account.lastPaymentDate).toLocaleDateString('fr-FR') : t('common.notAvailable')}</td>
                                        <td className="px-4 py-3 text-right font-bold text-red-600">{formatCurrency(account.balance)}</td>
                                        <td className="px-4 py-3 text-center no-print">
                                            <button onClick={() => handleViewDetails(account)} className="font-medium text-[#c6e911] hover:text-[#adc40f] mr-4"><IconEye className="h-4 w-4" /></button>
                                            {canRecordPayment && (
                                                <button onClick={() => handleRecordPayment(account)} className="font-medium text-green-600 hover:text-green-800"><IconCash className="h-4 w-4" /></button>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr key="no-credits-row">
                                    <td colSpan={canRecordPayment ? 6 : 5}>
                                        <EmptyState
                                            icon={searchTerm ? 'search' : 'finance'}
                                            title={searchTerm ? "Aucun crédit ne correspond à votre recherche." : "Aucun crédit client en cours."}
                                        />
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <Pagination meta={creditsMeta} onPageChange={setPage} />
            </div>
            {isDetailsModalOpen && selectedAccount && (
                <CreditDetailsModal
                    isOpen={isDetailsModalOpen}
                    onClose={() => setIsDetailsModalOpen(false)}
                    account={selectedAccount}
                />
            )}
            {canRecordPayment && isPaymentModalOpen && selectedAccount && (
                <CreditPaymentModal
                    isOpen={isPaymentModalOpen}
                    onClose={() => setIsPaymentModalOpen(false)}
                    account={selectedAccount}
                />
            )}
            {canRecordPayment && isBatchModalOpen && (
                <div className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4" onClick={() => !isSettlingBatch && setIsBatchModalOpen(false)}>
                    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
                        <div>
                            <h3 className="text-lg font-bold text-slate-900">Règlement groupé ({selectedCredits.length} commande(s))</h3>
                            <p className="text-sm text-slate-600">Total à encaisser : <strong>{formatCurrency(selectedTotal)}</strong></p>
                        </div>
                        <ErpSelect<CustomerPaymentMethod>
                            label={t('cashRegister.paymentMethod')}
                            value={batchMethod}
                            onChange={(val) => { setBatchMethod(val); setBatchAccountId(''); }}
                            options={[
                                { value: CustomerPaymentMethod.CASH, label: t('payment.CASH') },
                                { value: CustomerPaymentMethod.MOBILE_MONEY, label: t('newOrder.paymentMethod_MOBILE_MONEY') },
                                { value: CustomerPaymentMethod.PAYCAAP, label: t('newOrder.paymentMethod_PAYCAAP') },
                                { value: CustomerPaymentMethod.BANK_TRANSFER, label: t('payment.BANK_TRANSFER') },
                                { value: CustomerPaymentMethod.CARD, label: t('newOrder.paymentMethod_CARD') },
                                { value: CustomerPaymentMethod.CHECK, label: t('payment.CHECK') },
                            ]}
                            size="md"
                            className="w-full"
                        />
                        <ErpSelect
                            label={isBatchCash ? t('cashRegister.cashAccount') : t('cashRegister.bankAccount')}
                            required={isBatchCash || isBatchBank}
                            value={batchAccountId}
                            onChange={setBatchAccountId}
                            options={[
                                { value: '', label: isBatchCash ? t('cashRegister.selectCashAccount') : t('cashRegister.selectBankAccount') },
                                ...paymentAccounts
                                    .filter((a) => isBatchCash ? a.accountType === 'CASH_REGISTER' : isBatchBank ? a.accountType === 'BANQUE' : true)
                                    .map((a) => ({ value: a.id, label: a.accountName })),
                            ]}
                            size="md"
                            className="w-full"
                        />
                        <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Référence (optionnelle)</label>
                            <input
                                type="text"
                                value={batchReference}
                                onChange={(e) => setBatchReference(e.target.value)}
                                placeholder="Réf virement, reçu mobile, chèque..."
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                        </div>
                        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                            <button
                                type="button"
                                onClick={() => setIsBatchModalOpen(false)}
                                disabled={isSettlingBatch}
                                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={() => settleBatchMutate()}
                                disabled={isSettlingBatch || selectedCredits.length === 0 || ((isBatchCash || isBatchBank) && !batchAccountId)}
                                className="rounded-lg bg-[#c6e911] px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-[#adc40f] disabled:opacity-50"
                            >
                                {isSettlingBatch ? t('common.saving') : t('cashRegister.checkoutButton')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CreditManagement;
