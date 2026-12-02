import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useClientPagination } from '../../hooks/useClientPagination';
import { useI18n } from '../../i18n';
import { advanceSavTicket, getSavTickets, rejectSavTicket } from '../../services/apiE-commerce/apiSav';
import { AfterSalesTicket, SavTicketStatus, UserRole } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import Pagination from '../common/Pagination';
import { Badge, BadgeVariant, Button, DataTable, DataTableColumn } from '../ui';

const MAX_REASON_LENGTH = 500;
const REJECT_ROLES = [UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR];
const ADVANCE_ROLES = [...REJECT_ROLES, UserRole.COMMERCIAL];
const STATUS_VARIANTS: Record<SavTicketStatus, BadgeVariant> = {
    OPEN: 'warning',
    IN_REPRINT: 'info',
    READY_FOR_DELIVERY: 'success',
    CLOSED: 'neutral',
    REJECTED: 'danger',
};

/** Sans réimpression, un dossier ouvert se clôture directement. */
const getNextStatus = ({ status, isFreeReprint }: AfterSalesTicket): SavTicketStatus | null => {
    switch (status) {
        case 'OPEN': return isFreeReprint ? 'IN_REPRINT' : 'CLOSED';
        case 'IN_REPRINT': return 'READY_FOR_DELIVERY';
        case 'READY_FOR_DELIVERY': return 'CLOSED';
        default: return null;
    }
};

const SavView: React.FC<{ subsidiaryId?: string }> = ({ subsidiaryId }) => {
    const { t, language } = useI18n();
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [rejecting, setRejecting] = useState<AfterSalesTicket | null>(null);
    const [reason, setReason] = useState('');

    const role = user?.activeRole ?? user?.userRole;
    const hasRole = (roles: UserRole[]) => !isSuperAdmin(user) && !!role && roles.includes(role);

    const { data = [], isLoading, isError, refetch } = useQuery({
        queryKey: ['sav-tickets', subsidiaryId],
        queryFn: () => getSavTickets({ subsidiaryId }),
    });
    const { pageItems, meta, setPage } = useClientPagination(data);

    const { mutate, isPending } = useMutation({
        mutationFn: (run: () => Promise<AfterSalesTicket>) => run(),
        onSuccess: () => {
            toast.success(t('workshop.saved'));
            setRejecting(null);
            setReason('');
            void queryClient.invalidateQueries({ queryKey: ['sav-tickets'] });
            void queryClient.invalidateQueries({ queryKey: ['orders'] });
        },
        onError: error => toast.error(getApiErrorMessage(error, t('workshop.error'))),
    });

    const columns: DataTableColumn<AfterSalesTicket>[] = [
        {
            key: 'number',
            header: t('sav.number'),
            render: ticket => (
                <>
                    <div className="whitespace-nowrap font-semibold">{ticket.ticketNumber}</div>
                    <div className="text-xs text-slate-500">{new Date(ticket.createdAt).toLocaleDateString(language)}</div>
                </>
            ),
        },
        {
            key: 'order',
            header: t('sav.order'),
            render: ticket => (
                <>
                    <div className="font-medium">{ticket.order?.customerName}</div>
                    <div className="text-xs text-slate-500">{ticket.orderId}</div>
                </>
            ),
        },
        { key: 'reason', header: t('sav.reason'), render: ticket => ticket.reason },
        {
            key: 'status',
            header: t('sav.status'),
            render: ticket => <Badge variant={STATUS_VARIANTS[ticket.status]}>{t(`sav.statuses.${ticket.status}`)}</Badge>,
        },
        {
            key: 'actions',
            header: t('common.actions'),
            align: 'right',
            render: ticket => {
                const next = getNextStatus(ticket);
                if (!next) return null;
                return (
                    <div className="flex justify-end gap-2 whitespace-nowrap">
                        {hasRole(ADVANCE_ROLES) && (
                            <Button
                                size="sm"
                                variant="outline"
                                disabled={isPending}
                                onClick={() => mutate(() => advanceSavTicket(ticket.id, { status: next }))}
                            >
                                {t(`sav.next.${next}`)}
                            </Button>
                        )}
                        {hasRole(REJECT_ROLES) && (
                            <Button size="sm" variant="ghost" disabled={isPending} onClick={() => setRejecting(ticket)}>
                                {t('sav.reject')}
                            </Button>
                        )}
                    </div>
                );
            },
        },
    ];

    if (isError) {
        return (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {t('sav.loadError')}
                <Button size="sm" variant="outline" onClick={() => void refetch()}>{t('proforma.previewRetry')}</Button>
            </div>
        );
    }
    return (
        <div className="space-y-4">
            {rejecting && (
                <form
                    className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-white p-4"
                    onSubmit={event => {
                        event.preventDefault();
                        mutate(() => rejectSavTicket(rejecting.id, reason.trim()));
                    }}
                >
                    <label className="block text-sm font-medium text-slate-700">
                        {t('sav.rejectReason')} {rejecting.ticketNumber}
                        <textarea
                            rows={2}
                            maxLength={MAX_REASON_LENGTH}
                            value={reason}
                            onChange={event => setReason(event.target.value)}
                            className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-3 py-2 text-sm"
                        />
                    </label>
                    <div className="flex gap-2">
                        <Button type="submit" size="sm" variant="destructive" disabled={!reason.trim() || isPending}>
                            {t('sav.reject')}
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => { setRejecting(null); setReason(''); }}>
                            {t('common.cancel')}
                        </Button>
                    </div>
                </form>
            )}
            <DataTable
                data={pageItems}
                columns={columns}
                keyExtractor={ticket => ticket.id}
                isLoading={isLoading}
                emptyTitle={t('sav.empty')}
            />
            <Pagination meta={meta} onPageChange={setPage} />
        </div>
    );
};

export default SavView;
