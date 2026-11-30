import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import { downloadInvoicePdf, getInvoices, issueInvoice } from '../../services/apiE-commerce/apiInvoices';
import { Order, OrderStatus, UserRole } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import ConfirmationModal from '../common/ConfirmationModal';
import { Button } from '../ui';

const ISSUER_ROLES = [UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR, UserRole.CAISSIER];
const READER_ROLES = [...ISSUER_ROLES, UserRole.COMMERCIAL];

/** Facture définitive d'une commande : émission unique, puis téléchargement. */
const CustomerInvoiceSection: React.FC<{ order: Order }> = ({ order }) => {
    const { t } = useI18n();
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [isConfirming, setIsConfirming] = useState(false);

    const role = user?.activeRole ?? user?.userRole;
    const isReadOnlyAdmin = isSuperAdmin(user);
    const canRead = isReadOnlyAdmin || (!!role && READER_ROLES.includes(role));
    const canIssue =
        !isReadOnlyAdmin && !!role && ISSUER_ROLES.includes(role) && order.status !== OrderStatus.CANCELLED;
    const showError = (error: unknown) => toast.error(getApiErrorMessage(error, t('fiscalInvoice.error')));

    const { data, isLoading, isError } = useQuery({
        queryKey: ['invoices', 'order', order.id],
        queryFn: () => getInvoices({ orderId: order.id, page: 1, limit: 1 }),
        enabled: canRead,
    });
    const issue = useMutation({
        mutationFn: () => issueInvoice(order.id),
        onSuccess: created => {
            toast.success(t('fiscalInvoice.issued'), created.invoiceNumber);
            void queryClient.invalidateQueries({ queryKey: ['invoices'] });
        },
        onError: showError,
        onSettled: () => setIsConfirming(false),
    });
    const download = useMutation({ mutationFn: downloadInvoicePdf, onError: showError });

    if (!canRead) return null;
    if (isLoading) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;
    if (isError) return <p role="alert" className="text-sm text-red-700">{t('fiscalInvoice.loadError')}</p>;

    const invoice = data?.data[0];
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] p-4">
            <span className="text-sm font-semibold text-slate-800">
                {invoice?.invoiceNumber ?? t('fiscalInvoice.none')}
            </span>
            {invoice ? (
                <Button size="sm" variant="outline" disabled={download.isPending} onClick={() => download.mutate(invoice)}>
                    {t('fiscalInvoice.download')}
                </Button>
            ) : canIssue && (
                <Button size="sm" onClick={() => setIsConfirming(true)}>{t('fiscalInvoice.issue')}</Button>
            )}
            {isConfirming && (
                <ConfirmationModal
                    isOpen
                    onClose={() => { if (!issue.isPending) setIsConfirming(false); }}
                    onConfirm={() => issue.mutate()}
                    title={t('fiscalInvoice.issue')}
                    message={t('fiscalInvoice.confirm')}
                    confirmButtonText={t('fiscalInvoice.issue')}
                    isLoading={issue.isPending}
                />
            )}
        </div>
    );
};

export default CustomerInvoiceSection;
