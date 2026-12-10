import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import { UserRole } from '../../types';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import { getApiErrorMessage } from '../../utils/apiError';
import {
  approveCreditNote,
  CustomerCreditNote,
  fetchCreditNotePdfBlob,
  getCreditNotes,
} from '../../services/apiE-commerce/apiCreditNotes';
import { getOrderPaymentAccounts, PaymentAccount } from '../../services/apiE-commerce/apiOrders';
import Pagination from '../common/Pagination';
import PdfDocumentPreviewModal, { PdfDocumentPreviewTarget } from '../common/PdfDocumentPreviewModal';
import { Badge, BadgeVariant, Button, DataTable, DataTableColumn } from '../ui';
import ConfirmationModal from '../common/ConfirmationModal';
import ErpSelect from '../ui/ErpSelect';

const APPROVER_ROLES = [UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR];
const STATUS_VARIANTS: Record<string, BadgeVariant> = {
  DRAFT: 'warning',
  APPROVED: 'info',
  ISSUED: 'success',
};

const CreditNotesList: React.FC = () => {
  const { t, formatCurrency, language } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [approvingNote, setApprovingNote] = useState<CustomerCreditNote | null>(null);
  const [treasuryAccountId, setTreasuryAccountId] = useState('');
  const [previewTarget, setPreviewTarget] = useState<PdfDocumentPreviewTarget | null>(null);

  const role = user?.activeRole ?? user?.userRole;
  const canApprove = !isSuperAdmin(user) && !!role && APPROVER_ROLES.includes(role);

  const { data, isLoading } = useQuery({
    queryKey: ['credit-notes', 'list', page],
    queryFn: () => getCreditNotes({ page, limit: 10 }),
  });

  const { data: accounts = [] } = useQuery<PaymentAccount[]>({
    queryKey: ['order-payment-accounts'],
    queryFn: getOrderPaymentAccounts,
    enabled: canApprove && approvingNote?.settlementMode === 'REFUND',
  });

  const approve = useMutation({
    mutationFn: () =>
      approveCreditNote(
        approvingNote!.id,
        approvingNote?.settlementMode === 'REFUND' && treasuryAccountId
          ? treasuryAccountId
          : undefined,
      ),
    onSuccess: (approved) => {
      toast.success(t('creditNote.approved'), approved.creditNoteNumber);
      void queryClient.invalidateQueries({ queryKey: ['credit-notes'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      setApprovingNote(null);
      setTreasuryAccountId('');
    },
    onError: (err) => toast.error(getApiErrorMessage(err, t('creditNote.error'))),
  });

  const columns: DataTableColumn<CustomerCreditNote>[] = [
    {
      key: 'number',
      header: t('creditNote.number'),
      render: (note) => (
        <>
          <div className="whitespace-nowrap font-semibold text-rose-700">{note.creditNoteNumber}</div>
          <div className="text-xs text-slate-500">{note.invoice?.invoiceNumber}</div>
        </>
      ),
    },
    {
      key: 'customer',
      header: t('fiscalInvoice.customer'),
      render: (note) => (
        <>
          <div className="font-medium">{note.invoice?.customerName ?? '—'}</div>
          <div className="text-xs text-slate-500 truncate max-w-[220px]">{note.reason}</div>
        </>
      ),
    },
    {
      key: 'date',
      header: t('fiscalInvoice.date'),
      render: (note) => new Date(note.approvedAt ?? note.createdAt).toLocaleDateString(language),
    },
    {
      key: 'total',
      header: t('creditNote.total'),
      numeric: true,
      render: (note) => formatCurrency(Number(note.totalCredit)),
    },
    {
      key: 'status',
      header: t('fiscalInvoice.status'),
      render: (note) => (
        <Badge variant={STATUS_VARIANTS[note.status] ?? 'neutral'}>
          {t(`creditNote.statuses.${note.status}`)}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      align: 'right',
      render: (note) => (
        <div className="flex justify-end gap-2">
          {canApprove && note.status === 'DRAFT' && (
            <Button size="sm" onClick={() => setApprovingNote(note)}>
              {t('creditNote.approve')}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={() =>
              setPreviewTarget({
                title: `${t('ordersFlow.creditNoteDocTitle')} · ${note.creditNoteNumber}`,
                subtitle: `${formatCurrency(Number(note.totalCredit))} · ${t(`creditNote.statuses.${note.status}`)}`,
                filename: `${note.creditNoteNumber}.pdf`,
                loadPdf: () => fetchCreditNotePdfBlob(note.id),
              })
            }
          >
            {t('ordersFlow.previewPdf')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <DataTable
        data={data?.data ?? []}
        columns={columns}
        keyExtractor={(n) => n.id}
        isLoading={isLoading}
        emptyTitle={t('creditNote.empty')}
      />
      {data && data.meta.totalPages > 1 && <Pagination meta={data.meta} onPageChange={setPage} />}

      {approvingNote && (
        <ConfirmationModal
          isOpen
          onClose={() => {
            if (!approve.isPending) {
              setApprovingNote(null);
              setTreasuryAccountId('');
            }
          }}
          onConfirm={() => approve.mutate()}
          title={t('creditNote.approveTitle')}
          message={t('creditNote.approveConfirm', { number: approvingNote.creditNoteNumber })}
          confirmButtonText={t('creditNote.approve')}
          isLoading={approve.isPending}
        >
          {approvingNote.settlementMode === 'REFUND' && (
            <div className="mt-3">
              <ErpSelect
                label={t('creditNote.refundAccountLabel')}
                value={treasuryAccountId}
                onChange={setTreasuryAccountId}
                options={[
                  { value: '', label: t('creditNote.refundLaterOption') },
                  ...accounts.map((a) => ({ value: a.id, label: a.accountName })),
                ]}
                size="sm"
                className="w-full"
              />
            </div>
          )}
        </ConfirmationModal>
      )}
      <PdfDocumentPreviewModal target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
};

export default CreditNotesList;
