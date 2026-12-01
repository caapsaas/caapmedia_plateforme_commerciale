import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import { downloadInvoicePdf, getInvoices, issueInvoice } from '../../services/apiE-commerce/apiInvoices';
import { downloadCreditNotePdf, getCreditNotes } from '../../services/apiE-commerce/apiCreditNotes';
import { Order, OrderStatus, UserRole } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import ConfirmationModal from '../common/ConfirmationModal';
import CreditNoteModal from '../sales/CreditNoteModal';
import { Button } from '../ui';

const ISSUER_ROLES = [UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR, UserRole.CAISSIER];
const READER_ROLES = [...ISSUER_ROLES, UserRole.COMMERCIAL];

/** Facture définitive & avoirs d'une commande : émission unique, avoir et téléchargement PDF. */
const CustomerInvoiceSection: React.FC<{ order: Order }> = ({ order }) => {
    const { t, formatCurrency } = useI18n();
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [isConfirming, setIsConfirming] = useState(false);
    const [isCreditModalOpen, setIsCreditModalOpen] = useState(false);

    const role = user?.activeRole ?? user?.userRole;
    const isReadOnlyAdmin = isSuperAdmin(user);
    const canRead = isReadOnlyAdmin || (!!role && READER_ROLES.includes(role));
    const canIssue =
        !isReadOnlyAdmin && !!role && ISSUER_ROLES.includes(role) && order.status !== OrderStatus.CANCELLED;
    const canCreateCreditNote =
        !isReadOnlyAdmin && !!role && READER_ROLES.includes(role);
    const showError = (error: unknown) => toast.error(getApiErrorMessage(error, t('fiscalInvoice.error')));

    const { data, isLoading, isError } = useQuery({
        queryKey: ['invoices', 'order', order.id],
        queryFn: () => getInvoices({ orderId: order.id, page: 1, limit: 1 }),
        enabled: canRead,
    });
    const { data: creditNotesData } = useQuery({
        queryKey: ['credit-notes', 'order', order.id],
        queryFn: () => getCreditNotes({ orderId: order.id, page: 1, limit: 10 }),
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
    const downloadCn = useMutation({ mutationFn: downloadCreditNotePdf, onError: showError });

    if (!canRead) return null;
    if (isLoading) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;
    if (isError) return <p role="alert" className="text-sm text-red-700">{t('fiscalInvoice.loadError')}</p>;

    const invoice = data?.data[0];
    const creditNotes = creditNotesData?.data ?? [];

    return (
        <div className="space-y-2 rounded-lg border border-[var(--border)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-semibold text-slate-800">
                    {invoice?.invoiceNumber ?? t('fiscalInvoice.none')}
                </span>
                {invoice ? (
                    <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="outline" disabled={download.isPending} onClick={() => download.mutate(invoice)}>
                            {t('fiscalInvoice.download')}
                        </Button>
                        {canCreateCreditNote && invoice.status !== 'CREDITED' && (
                            <Button size="sm" variant="outline" onClick={() => setIsCreditModalOpen(true)}>
                                {t('creditNote.issueAction')}
                            </Button>
                        )}
                    </div>
                ) : canIssue && (
                    <Button size="sm" onClick={() => setIsConfirming(true)}>{t('fiscalInvoice.issue')}</Button>
                )}
            </div>

            {creditNotes.length > 0 && (
                <div className="border-t border-slate-100 pt-2 space-y-1">
                    {creditNotes.map((cn) => (
                        <div key={cn.id} className="flex items-center justify-between text-xs text-slate-600">
                            <span>
                                <strong className="text-rose-700">{cn.creditNoteNumber}</strong> · {formatCurrency(Number(cn.totalCredit))} ·{' '}
                                {t(`creditNote.statuses.${cn.status}`)}
                            </span>
                            <Button
                                size="sm"
                                variant="outline"
                                disabled={downloadCn.isPending}
                                onClick={() => downloadCn.mutate(cn)}
                            >
                                PDF
                            </Button>
                        </div>
                    ))}
                </div>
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
            {isCreditModalOpen && invoice && (
                <CreditNoteModal
                    isOpen
                    onClose={() => setIsCreditModalOpen(false)}
                    invoice={invoice}
                />
            )}
        </div>
    );
};

export default CustomerInvoiceSection;
