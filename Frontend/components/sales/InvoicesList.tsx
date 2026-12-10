import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import {
  CustomerInvoice,
  CustomerInvoiceStatus,
  fetchInvoicePdfBlob,
  getInvoices,
} from '../../services/apiE-commerce/apiInvoices';
import Pagination from '../common/Pagination';
import PdfDocumentPreviewModal, { PdfDocumentPreviewTarget } from '../common/PdfDocumentPreviewModal';
import CreditNoteModal from './CreditNoteModal';
import { Badge, BadgeVariant, Button, DataTable, DataTableColumn } from '../ui';

const PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;
const STATUS_VARIANTS: Record<CustomerInvoiceStatus, BadgeVariant> = {
  ISSUED: 'danger',
  PARTIALLY_PAID: 'warning',
  PAID: 'success',
  CREDITED: 'neutral',
};

const InvoicesList: React.FC = () => {
  const { t, formatCurrency, language } = useI18n();
  const { user } = useAuth();
  const isReadOnlyAdmin = isSuperAdmin(user);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [creditNoteInvoice, setCreditNoteInvoice] = useState<CustomerInvoice | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PdfDocumentPreviewTarget | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['invoices', 'list', page, search],
    queryFn: () => getInvoices({ page, limit: PAGE_SIZE, search: search || undefined }),
  });

  const columns: DataTableColumn<CustomerInvoice>[] = [
    {
      key: 'number',
      header: t('fiscalInvoice.number'),
      render: (invoice) => (
        <>
          <div className="whitespace-nowrap font-semibold">{invoice.invoiceNumber}</div>
          <div className="text-xs text-slate-500">{invoice.orderId}</div>
        </>
      ),
    },
    {
      key: 'customer',
      header: t('fiscalInvoice.customer'),
      render: (invoice) => (
        <>
          <div className="font-medium">{invoice.customerName}</div>
          <div className="text-xs text-slate-500">{invoice.customerCompany}</div>
        </>
      ),
    },
    {
      key: 'date',
      header: t('fiscalInvoice.date'),
      render: (invoice) => new Date(invoice.issuedAt).toLocaleDateString(language),
    },
    {
      key: 'net',
      header: t('taxConfig.netToPay'),
      numeric: true,
      render: (invoice) => formatCurrency(Number(invoice.netToPay)),
    },
    {
      key: 'paid',
      header: t('fiscalInvoice.paid'),
      numeric: true,
      render: (invoice) => formatCurrency(Number(invoice.amountPaid)),
    },
    {
      key: 'status',
      header: t('fiscalInvoice.status'),
      render: (invoice) => (
        <Badge variant={STATUS_VARIANTS[invoice.status]}>{t(`fiscalInvoice.statuses.${invoice.status}`)}</Badge>
      ),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      align: 'right',
      render: (invoice) => (
        <div className="flex justify-end gap-2">
          {!isReadOnlyAdmin && invoice.status !== 'CREDITED' && (
            <Button size="sm" variant="outline" onClick={() => setCreditNoteInvoice(invoice)}>
              {t('creditNote.issueAction')}
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Eye className="h-3.5 w-3.5" />}
            onClick={() =>
              setPreviewTarget({
                title: `${t('ordersFlow.invoiceDocTitle')} · ${invoice.invoiceNumber}`,
                subtitle: `${invoice.customerName} · ${formatCurrency(Number(invoice.netToPay))}`,
                filename: `${invoice.invoiceNumber}.pdf`,
                loadPdf: () => fetchInvoicePdfBlob(invoice.id),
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
    <div className="space-y-5">
      <input
        type="search"
        value={searchInput}
        onChange={(event) => setSearchInput(event.target.value)}
        placeholder={t('fiscalInvoice.search')}
        aria-label={t('fiscalInvoice.search')}
        className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-3 text-sm sm:w-80"
      />
      {isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {t('fiscalInvoice.loadError')}
          <Button size="sm" variant="outline" onClick={() => void refetch()}>
            {t('proforma.previewRetry')}
          </Button>
        </div>
      ) : (
        <DataTable
          data={data?.data ?? []}
          columns={columns}
          keyExtractor={(invoice) => invoice.id}
          isLoading={isLoading}
          emptyTitle={t(search ? 'proformaPage.noResult' : 'fiscalInvoice.empty')}
        />
      )}
      {data && data.meta.totalPages > 1 && <Pagination meta={data.meta} onPageChange={setPage} />}
      {creditNoteInvoice && (
        <CreditNoteModal
          isOpen
          onClose={() => setCreditNoteInvoice(null)}
          invoice={creditNoteInvoice}
        />
      )}
      <PdfDocumentPreviewModal target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
};

export default InvoicesList;
