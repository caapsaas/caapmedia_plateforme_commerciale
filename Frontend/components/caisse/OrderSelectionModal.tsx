import { getOrderOutstandingAmount } from '../../services/apiE-commerce/apiOrders';
import React, { useState, useMemo } from 'react';
import { Order, OrderStatus, PaymentStatus, Contact } from '../../types';
import { useI18n } from '../../i18n';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';

interface OrderSelectionModalProps {
    isOpen: boolean;
    onClose: () => void;
    orders: Order[];
    contacts: Contact[];
    onOrderSelect: (order: Order) => void;
}

// `order.date` était affiché brut (ISO) au lieu d'une date localisée.
const fmtDate = (date?: string | null, language = 'fr') => {
    if (!date) return '—';
    const d = new Date(date);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString(language);
};

const OrderSelectionModal: React.FC<OrderSelectionModalProps> = ({ isOpen, onClose, orders, contacts, onOrderSelect }) => {
    const { t, formatCurrency, language } = useI18n();
    const [searchTerm, setSearchTerm] = useState('');

    const searchableOrders = useMemo(() => {
        return orders.filter(order => order.paymentStatus !== PaymentStatus.PAID && order.status !== OrderStatus.CANCELLED);
    }, [orders]);

    const filteredOrders = useMemo(() => {
        if (!searchTerm) return searchableOrders;

        const lowercasedTerm = searchTerm.toLowerCase();
        
        return searchableOrders.filter(order => {
            const customer = contacts.find(c => c.id === order.customerId);
            return (
                order.id.toLowerCase().includes(lowercasedTerm) ||
                order.customerName.toLowerCase().includes(lowercasedTerm) ||
                (customer && customer.phone.includes(lowercasedTerm))
            );
        });
    }, [searchableOrders, contacts, searchTerm]);
    const { pageItems: pageOrders, meta: ordersMeta, setPage } = useClientPagination(filteredOrders);

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl" onClick={e => e.stopPropagation()}>
                <div className="p-6 border-b">
                    <h3 className="text-lg font-bold text-slate-900">{t('cashRegister.orderSelectionModal.title')}</h3>
                </div>
                <div className="p-6">
                    <input
                        type="search"
                        placeholder={t('cashRegister.orderSelectionModal.searchPlaceholder')}
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="w-full px-4 py-2 border border-slate-300 rounded-md mb-4"
                    />
                    <div className="max-h-80 overflow-y-auto">
                        {filteredOrders.length === 0 ? (
                            <EmptyState icon="order" title={t('filter.noResults')} />
                        ) : (
                        <table className="w-full text-sm text-left">
                            <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)] sticky top-0">
                                <tr>
                                    <th className="px-4 py-2">{t('order.orderId')}</th>
                                    <th className="px-4 py-2">{t('order.customer')}</th>
                                    <th className="px-4 py-2">{t('order.date')}</th>
                                    <th className="px-4 py-2 text-right">{t('order.remainingBalance')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {pageOrders.map(order => (
                                    <tr key={order.id} onClick={() => onOrderSelect(order)} className="hover:bg-slate-100 cursor-pointer">
                                        <td className="px-4 py-3 font-semibold">{order.id}</td>
                                        <td className="px-4 py-3">{order.customerName}</td>
                                        <td className="px-4 py-3">{fmtDate(order.date, language)}</td>
                                        <td className="px-4 py-3 text-right font-bold text-red-600">{formatCurrency(getOrderOutstandingAmount(order))}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        )}
                    </div>
                    <Pagination meta={ordersMeta} onPageChange={setPage} />
                </div>
            </div>
        </div>
    );
};

export default OrderSelectionModal;
