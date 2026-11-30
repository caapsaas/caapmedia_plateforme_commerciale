import { useAuth } from '../../context/AuthContext';
import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getOrders, recordOrderPayment, getOrderPaymentAccounts, getFixedOrderPaymentMethod, getOrderOutstandingAmount } from '../../services/apiE-commerce/apiOrders';
import { useI18n } from '../../i18n';
import { CreditAccount, CustomerPaymentMethod, Order } from '../../types';
import EmptyState from '../ui/EmptyState';
import ErpSelect from '../ui/ErpSelect';

interface CreditPaymentModalProps {
    isOpen: boolean;
    onClose: () => void;
    account: CreditAccount;
}

const CreditPaymentModal: React.FC<CreditPaymentModalProps> = ({ isOpen, onClose, account }) => {
    const { t, formatCurrency } = useI18n();
    const { user, subsidiary } = useAuth();
    const queryClient = useQueryClient();

    const customerId = (account as any).contactId;
    const { data: result, isLoading: isLoadingOrders } = useQuery({
        queryKey: ['customerOrdersForPayment', customerId],
        queryFn: () => getOrders({ customerId }),
        enabled: !!customerId && isOpen,
    });

    const orders = Array.isArray(result) ? result : (result as any)?.data || [];
    const unpaidOrders = useMemo(() => orders.filter((o: Order) => o.paymentStatus !== 'PAID'), [orders]);

    const [selectedOrderId, setSelectedOrderId] = useState<string>('');
    const [amount, setAmount] = useState<number>(0);
    const [chosenPaymentMethod, setPaymentMethod] = useState<CustomerPaymentMethod>(CustomerPaymentMethod.CARD);

    const [accountId, setAccountId] = useState('');
    const selectedOrder = useMemo(() => unpaidOrders.find((o: Order) => o.id === selectedOrderId), [unpaidOrders, selectedOrderId]);
    const remainingBalance = selectedOrder ? getOrderOutstandingAmount(selectedOrder) : 0;

    const fixedPaymentMethod = getFixedOrderPaymentMethod(selectedOrder?.paymentMethod);
    const paymentMethod = fixedPaymentMethod ?? chosenPaymentMethod;
    const isAmountValid = amount >= 0.01 && amount <= remainingBalance && Number(amount.toFixed(2)) === amount;
    const isCashPayment = paymentMethod === CustomerPaymentMethod.CASH;
    const isBankingPayment = [CustomerPaymentMethod.CARD, CustomerPaymentMethod.BANK_TRANSFER, CustomerPaymentMethod.CHECK].includes(paymentMethod);
    const requiresAccount = isCashPayment || isBankingPayment;
    const { data: paymentAccounts = [] } = useQuery({
        queryKey: ['order-payment-accounts', subsidiary?.id, user?.id],
        queryFn: getOrderPaymentAccounts,
        enabled: isOpen && requiresAccount && !!user,
    });

    useEffect(() => {
        if (unpaidOrders.length > 0 && !selectedOrderId) {
            const firstOrder = unpaidOrders[0];
            setSelectedOrderId(firstOrder.id);
            setAmount(getOrderOutstandingAmount(firstOrder));
        }
    }, [unpaidOrders, selectedOrderId]);

    const { mutate: processPayment, isPending: isProcessing } = useMutation({
        mutationFn: recordOrderPayment,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['treasury-accounts'] });
            queryClient.invalidateQueries({ queryKey: ['customerOrdersForPayment', customerId] });
            queryClient.invalidateQueries({ queryKey: ['credit'] });
            queryClient.invalidateQueries({ queryKey: ['totalReceivables'] });
            onClose();
        },
        onError: (error) => {
            console.error("Payment failed", error);
        }
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedOrderId || !isAmountValid || (requiresAccount && !accountId)) return;
        processPayment({
            orderId: selectedOrderId,
            amount,
            paymentMethod,
            cashRegisterId: isCashPayment ? accountId : undefined,
            bankAccountId: isBankingPayment ? accountId : undefined,
        });
    };

    if (!isOpen) return null;

    const paymentMethods = Object.values(CustomerPaymentMethod).filter(
        method => ![CustomerPaymentMethod.CUSTOMER_CREDIT, CustomerPaymentMethod.PAY_ON_DELIVERY].includes(method)
    );

    return (
        <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl" onClick={e => e.stopPropagation()}>
                <form onSubmit={handleSubmit}>
                    <div className="p-6 border-b">
                        <h3 className="text-xl font-bold text-slate-800">{t('credit.recordPayment')} - {account.clientName}</h3>
                    </div>
                    <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
                        {isLoadingOrders ? (
                            <div className="space-y-4 animate-pulse">
                                <div>
                                    <div className="h-4 w-40 bg-slate-200 rounded mb-2" />
                                    <div className="h-9 w-full bg-slate-200 rounded" />
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <div className="h-4 w-32 bg-slate-200 rounded mb-2" />
                                        <div className="h-9 w-full bg-slate-200 rounded" />
                                    </div>
                                    <div>
                                        <div className="h-4 w-32 bg-slate-200 rounded mb-2" />
                                        <div className="h-9 w-full bg-slate-200 rounded" />
                                    </div>
                                </div>
                            </div>
                        ) : unpaidOrders.length === 0 ? (
                            <EmptyState icon="order" title="Aucune commande impayée à encaisser pour ce client." />
                        ) : (
                            <>
                                <div>
                                    <label htmlFor="orderId" className="block text-sm font-medium text-slate-700">Commande à encaisser <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                    <ErpSelect
                                        value={selectedOrderId}
                                        onChange={(orderId) => {
                                            setSelectedOrderId(orderId);
                                            setAccountId('');
                                            const order = unpaidOrders.find((o: Order) => o.id === orderId);
                                            if (order) {
                                                setAmount(getOrderOutstandingAmount(order));
                                            }
                                        }}
                                        ariaLabel="Commande à encaisser"
                                        size="md"
                                        className="mt-1 w-full"
                                        options={unpaidOrders.map((order: Order) => ({
                                            value: order.id,
                                            label: `Commande ${order.id.substring(0, 8)} du ${new Date(order.date).toLocaleDateString()} - Solde: ${formatCurrency(order.totalAmount - order.amountPaid)}`,
                                        }))}
                                    />
                                </div>
                                {selectedOrderId && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label htmlFor="amount" className="block text-sm font-medium text-slate-700">Montant à encaisser <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                            <input type="number" id="amount" value={amount} onChange={(e) => setAmount(parseFloat(e.target.value))} max={remainingBalance} min="0.01" step="0.01" className="mt-1 block w-full border-slate-300 rounded-md shadow-sm" required />
                            {amount > remainingBalance && <p className="mt-1 text-xs text-red-600">{t('cashRegister.amountAboveBalance')}</p>}
                                            <p className="text-xs text-slate-500 mt-1">Solde restant sur cette commande : {formatCurrency(remainingBalance, 2)}</p>
                                        </div>
                                        <div>
                                            <label htmlFor="paymentMethod" className="block text-sm font-medium text-slate-700">Moyen de paiement <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                            {fixedPaymentMethod ? (
                                                <p>{t(`payment.${fixedPaymentMethod}`)}</p>
                                            ) : (
                                                <ErpSelect<CustomerPaymentMethod>
                                                    value={paymentMethod}
                                                    onChange={(val) => {
                                                        setPaymentMethod(val);
                                                        setAccountId('');
                                                    }}
                                                    ariaLabel="Moyen de paiement"
                                                    size="md"
                                                    className="mt-1 w-full"
                                                    options={paymentMethods.map(method => ({
                                                        value: method,
                                                        label: t(`payment.${method}`),
                                                    }))}
                                                />
                                            )}
                                        </div>
                                        {requiresAccount && (
                                            <div>
                                                <label className="block text-sm font-medium text-slate-700">
                                                    {isCashPayment ? t('cashRegister.cashAccount') : t('cashRegister.bankAccount')}
                                                </label>
                                                <ErpSelect
                                                    value={accountId}
                                                    onChange={(val) => setAccountId(val)}
                                                    placeholder={isCashPayment ? t('cashRegister.selectCashAccount') : t('cashRegister.selectBankAccount')}
                                                    ariaLabel={isCashPayment ? t('cashRegister.cashAccount') : t('cashRegister.bankAccount')}
                                                    size="md"
                                                    className="mt-1 w-full"
                                                    options={[
                                                        { value: '', label: isCashPayment ? t('cashRegister.selectCashAccount') : t('cashRegister.selectBankAccount') },
                                                        ...paymentAccounts
                                                            .filter((account) => account.accountType === (isCashPayment ? 'CASH_REGISTER' : 'BANQUE'))
                                                            .map((account) => ({
                                                                value: account.id,
                                                                label: account.accountName,
                                                            })),
                                                    ]}
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                    <div className="px-6 py-4 bg-slate-50 flex justify-end space-x-3 rounded-b-lg">
                        <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300">{t('common.cancel')}</button>
                        <button type="submit" disabled={isProcessing || !selectedOrderId || !isAmountValid || (requiresAccount && !accountId)} className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:bg-slate-400">
                            {isProcessing ? t('common.loading') : t('credit.recordPayment')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default CreditPaymentModal;
