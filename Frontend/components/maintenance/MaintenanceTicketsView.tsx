import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import {
  getMaintenanceTickets,
  linkMaintenanceFinance,
  MaintenanceTicket,
  updateMaintenanceStatus,
} from '../../services/apiMaintenance/apiMaintenance_record';
import { MaintenanceTicketStatus } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import Pagination from '../common/Pagination';
import { Badge, BadgeVariant, Button, DataTable, DataTableColumn, RowActionItem, RowActionMenu, TabBar } from '../ui';

const PAGE_SIZE = 10;
const STATUSES: MaintenanceTicketStatus[] = ['OPEN', 'IN_PROGRESS', 'CLOSED'];
const STATUS_VARIANTS: Record<MaintenanceTicketStatus, BadgeVariant> = {
  OPEN: 'warning',
  IN_PROGRESS: 'info',
  CLOSED: 'success',
};
type StatusFilter = MaintenanceTicketStatus | 'ALL';

interface MaintenanceTicketsViewProps {
  subsidiaryId?: string;
  readOnly: boolean;
}

const MaintenanceTicketsView: React.FC<MaintenanceTicketsViewProps> = ({ subsidiaryId, readOnly }) => {
  const { t, formatCurrency, language } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['maintenance-tickets', subsidiaryId, filter, page],
    queryFn: () =>
      getMaintenanceTickets({
        page,
        limit: PAGE_SIZE,
        subsidiaryId,
        status: filter === 'ALL' ? undefined : filter,
      }),
  });

  const { mutate, isPending } = useMutation({
    mutationFn: (run: () => Promise<void>) => run(),
    onSuccess: () => {
      toast.success(t('workshop.saved'));
      void queryClient.invalidateQueries({ queryKey: ['maintenance-tickets'] });
    },
    onError: (error) => toast.error(getApiErrorMessage(error, t('workshop.error'))),
  });

  const getActions = (ticket: MaintenanceTicket): RowActionItem[] => {
    const isLinked = !!ticket.expenseRecordId || !!ticket.needRequestId;
    return [
      ...STATUSES.filter((status) => status !== ticket.status).map((status) => ({
        id: status,
        label: t(`maintenanceTickets.statuses.${status}`),
        disabled: isPending,
        onClick: () => mutate(() => updateMaintenanceStatus(ticket.id, status)),
      })),
      ...(isLinked ? [] : (['EXPENSE', 'NEED_REQUEST'] as const)).map((kind) => ({
        id: kind,
        label: t(`maintenanceTickets.create.${kind}`),
        // Une dépense sans montant serait refusée par le serveur.
        disabled: isPending || (kind === 'EXPENSE' && Number(ticket.maintenanceCost) <= 0),
        onClick: () => mutate(() => linkMaintenanceFinance(ticket.id, kind)),
      })),
    ];
  };

  const getFinanceLabel = (ticket: MaintenanceTicket) => {
    if (ticket.expenseRecordId) return t('maintenanceTickets.linked.EXPENSE');
    if (ticket.needRequestId) return t('maintenanceTickets.linked.NEED_REQUEST');
    return t('maintenanceTickets.linked.NONE');
  };

  const columns: DataTableColumn<MaintenanceTicket>[] = [
    {
      key: 'machine',
      header: t('maintenanceTickets.machine'),
      render: (ticket) => (
        <>
          <div className="font-medium">{ticket.equipment?.equipmentName}</div>
          <div className="text-xs text-slate-500">{t(`maintenanceTickets.types.${ticket.type ?? 'CORRECTIVE'}`)}</div>
        </>
      ),
    },
    {
      key: 'work',
      header: t('maintenanceTickets.work'),
      render: (ticket) => (
        <>
          <div>{ticket.description}</div>
          <div className="text-xs text-slate-500">
            {new Date(ticket.maintenanceDate).toLocaleDateString(language)} · {ticket.technician}
          </div>
        </>
      ),
    },
    {
      key: 'cost',
      header: t('maintenanceTickets.cost'),
      numeric: true,
      render: (ticket) => (
        <>
          <div className="whitespace-nowrap">{formatCurrency(Number(ticket.maintenanceCost))}</div>
          <div className="text-xs font-normal text-slate-500">{getFinanceLabel(ticket)}</div>
        </>
      ),
    },
    {
      key: 'status',
      header: t('maintenanceTickets.status'),
      render: (ticket) => {
        const status = ticket.status ?? 'OPEN';
        return <Badge variant={STATUS_VARIANTS[status]}>{t(`maintenanceTickets.statuses.${status}`)}</Badge>;
      },
    },
    ...(readOnly
      ? []
      : [{
          key: 'actions',
          header: t('common.actions'),
          align: 'right' as const,
          render: (ticket: MaintenanceTicket) => (
            <RowActionMenu items={getActions(ticket)} label={t('common.actions')} />
          ),
        }]),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabBar<StatusFilter>
          active={filter}
          onChange={(status) => {
            setFilter(status);
            setPage(1);
          }}
          tabs={(['ALL', ...STATUSES] as StatusFilter[]).map((value) => ({
            value,
            label: t(`maintenanceTickets.statuses.${value}`),
          }))}
        />
        <div className="flex gap-4 text-sm font-medium text-slate-700">
          <Link to="/dashboard/equipements" className="underline underline-offset-4">
            {t('maintenanceTickets.machines')}
          </Link>
          <Link to="/dashboard/maintenance" className="underline underline-offset-4">
            {t('maintenanceTickets.newTicket')}
          </Link>
        </div>
      </div>
      {isError ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {t('maintenanceTickets.loadError')}
          <Button size="sm" variant="outline" onClick={() => void refetch()}>{t('proforma.previewRetry')}</Button>
        </div>
      ) : (
        <DataTable
          data={data?.data ?? []}
          columns={columns}
          keyExtractor={(ticket) => ticket.id}
          isLoading={isLoading}
          emptyTitle={t('maintenanceTickets.empty')}
        />
      )}
      {data && data.meta.totalPages > 1 && <Pagination meta={data.meta} onPageChange={setPage} />}
    </div>
  );
};

export default MaintenanceTicketsView;
