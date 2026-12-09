import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Eye, FileDown, FileSpreadsheet, FileText, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import { getApiErrorMessage } from '../../utils/apiError';
import IconPlus from '../icons/IconPlus';
import Pagination from '../common/Pagination';
import QuoteSheet from './QuoteSheet';
import QuotesToProformaModal from './QuotesToProformaModal';
import { Badge, BadgeVariant, Button, DataTable, DataTableColumn, PageHeader, RowActionItem, RowActionMenu, TabBar } from '../ui';
import { Quote, QuoteStatus, cancelQuote, copyQuote, downloadQuoteFile, getQuotes } from '../../services/apiCrm/apiQuotes';

const QUOTES_PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;
const NEW_QUOTE = 'new';
const STATUS_VARIANTS: Record<QuoteStatus, BadgeVariant> = {
    DRAFT: 'neutral',
    VALIDATED: 'info',
    CONVERTED: 'success',
    CANCELLED: 'danger',
};
const TAB_TO_STATUS = { all: undefined, DRAFT: 'DRAFT', VALIDATED: 'VALIDATED', CONVERTED: 'CONVERTED', CANCELLED: 'CANCELLED' } as const;
type QuoteTab = keyof typeof TAB_TO_STATUS;

/** Liste des devis (fiches de coût) : filtres par statut, recherche, actions. */
const QuotesManagement: React.FC = () => {
    const { t, formatCurrency, language } = useI18n();
    const { user } = useAuth();
    const readOnly = isSuperAdmin(user);
    const toast = useToast();
    const queryClient = useQueryClient();
    const [tab, setTab] = useState<QuoteTab>('all');
    const [page, setPage] = useState(1);
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [openId, setOpenId] = useState<string | null>(null);
    // Devis validés cochés pour la proforma, conservés d'une page à l'autre.
    const [selected, setSelected] = useState<Record<string, Quote>>({});
    const [toProforma, setToProforma] = useState(false);
    const selectedQuotes = Object.values(selected);
    const toggle = (quote: Quote) =>
        setSelected((prev) => {
            const { [quote.id]: removed, ...rest } = prev;
            return removed ? rest : { ...prev, [quote.id]: quote };
        });

    useEffect(() => {
        const timer = setTimeout(() => {
            setSearch(searchInput.trim());
            setPage(1);
        }, SEARCH_DELAY_MS);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const { data, isLoading, isError, refetch } = useQuery({
        queryKey: ['quotes', 'list', page, tab, search],
        queryFn: () => getQuotes({ page, limit: QUOTES_PAGE_SIZE, status: TAB_TO_STATUS[tab], search: search || undefined }),
    });

    const onError = (err: unknown) => toast.error(t('quotes.title'), getApiErrorMessage(err, t('quotes.actionError')));
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ['quotes'] });
    const cancel = useMutation({ mutationFn: cancelQuote, onSuccess: refresh, onError });
    const copy = useMutation({
        mutationFn: copyQuote,
        onSuccess: (quote) => {
            refresh();
            setOpenId(quote.id);
        },
        onError,
    });

    const menuItems = (quote: Quote): RowActionItem[] => [
        { id: 'open', label: t('quotes.actions.open'), icon: <Eye className="h-4 w-4" />, onClick: () => setOpenId(quote.id) },
        { id: 'pdf', label: 'PDF', icon: <FileDown className="h-4 w-4" />, onClick: () => downloadQuoteFile(quote, 'pdf').catch(onError) },
        { id: 'csv', label: t('quotes.spreadsheet'), icon: <FileSpreadsheet className="h-4 w-4" />, onClick: () => downloadQuoteFile(quote, 'csv').catch(onError) },
        ...(readOnly
            ? []
            : [
                  { id: 'copy', label: t('quotes.actions.copy'), icon: <Copy className="h-4 w-4" />, onClick: () => copy.mutate(quote.id), disabled: copy.isPending },
                  ...(quote.status === 'DRAFT' || quote.status === 'VALIDATED'
                      ? [{ id: 'cancel', label: t('quotes.actions.cancel'), icon: <X className="h-4 w-4" />, danger: true, onClick: () => cancel.mutate(quote.id) }]
                      : []),
              ]),
    ];

    const columns: DataTableColumn<Quote>[] = [
        ...(readOnly
            ? []
            : [
                  {
                      key: 'select',
                      header: '',
                      render: (quote: Quote) =>
                          quote.status === 'VALIDATED' ? (
                              <input
                                  type="checkbox"
                                  className="h-4 w-4 accent-[#84CC16]"
                                  aria-label={t('quotesToProforma.select', { number: quote.quoteNumber })}
                                  checked={!!selected[quote.id]}
                                  onChange={() => toggle(quote)}
                              />
                          ) : null,
                  },
              ]),
        {
            key: 'number',
            header: t('quotes.table.number'),
            render: (quote) => (
                <button type="button" onClick={() => setOpenId(quote.id)} className="whitespace-nowrap font-semibold text-slate-900 hover:underline">
                    {quote.quoteNumber}
                </button>
            ),
        },
        {
            key: 'client',
            header: t('quotes.table.client'),
            render: (quote) => (
                <>
                    <div className="font-medium">{quote.clientName}</div>
                    {quote.clientCompany && <div className="text-xs text-slate-500">{quote.clientCompany}</div>}
                </>
            ),
        },
        {
            key: 'service',
            header: t('quotes.table.service'),
            render: (quote) => `${quote.serviceItem.name} × ${quote.quantity.toLocaleString(language)}`,
        },
        { key: 'total', header: t('quotes.table.totalTtc'), numeric: true, render: (quote) => formatCurrency(Number(quote.totalTtc)) },
        { key: 'margin', header: t('quotes.table.margin'), numeric: true, render: (quote) => `${Number(quote.realMarginPercent)} %` },
        {
            key: 'status',
            header: t('quotes.table.status'),
            render: (quote) => <Badge variant={STATUS_VARIANTS[quote.status]}>{t(`quotes.status.${quote.status}`)}</Badge>,
        },
        { key: 'createdAt', header: t('quotes.table.createdAt'), render: (quote) => new Date(quote.createdAt).toLocaleDateString(language) },
        {
            key: 'actions',
            header: t('common.actions'),
            align: 'right',
            render: (quote) => <RowActionMenu items={menuItems(quote)} label={`${t('common.actions')} ${quote.quoteNumber}`} />,
        },
    ];

    const tabs = (Object.keys(TAB_TO_STATUS) as QuoteTab[]).map((value) => ({
        value,
        label: value === 'all' ? t('quotes.tabs.all') : t(`quotes.status.${value}`),
    }));

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[{ label: 'Commerce & Clients', to: '/dashboard/crm' }, { label: t('quotes.title') }]}
                title={t('quotes.title')}
                subtitle={t('quotes.subtitle')}
                actions={
                    !readOnly && (
                        <Button leftIcon={<IconPlus className="h-4 w-4" />} onClick={() => setOpenId(NEW_QUOTE)}>
                            {t('quotes.create')}
                        </Button>
                    )
                }
            >
                <TabBar<QuoteTab>
                    active={tab}
                    onChange={(next) => {
                        setTab(next);
                        setPage(1);
                    }}
                    tabs={tabs}
                />
            </PageHeader>

            <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder={t('quotes.search')}
                aria-label={t('quotes.search')}
                className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-3 text-sm sm:w-80"
            />
            {selectedQuotes.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-slate-50 px-3 py-2 text-sm" role="status">
                    <span>{t('quotesToProforma.selected', { count: selectedQuotes.length })}</span>
                    <Button size="sm" leftIcon={<FileText className="h-4 w-4" />} onClick={() => setToProforma(true)}>
                        {t('quotesToProforma.open')}
                    </Button>
                    <button type="button" className="text-slate-600 hover:underline" onClick={() => setSelected({})}>
                        {t('quotesToProforma.clear')}
                    </button>
                </div>
            )}

            {isError ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {t('quotes.loadError')}
                    <Button size="sm" variant="outline" onClick={() => void refetch()}>
                        {t('quotes.retry')}
                    </Button>
                </div>
            ) : (
                <DataTable
                    data={data?.data ?? []}
                    columns={columns}
                    keyExtractor={(quote) => quote.id}
                    isLoading={isLoading}
                    emptyTitle={search ? t('quotes.noResult') : t('quotes.empty')}
                />
            )}
            {data?.meta && data.meta.totalPages > 1 && <Pagination meta={data.meta} onPageChange={setPage} />}

            {toProforma && (
                <QuotesToProformaModal
                    quotes={selectedQuotes}
                    onClose={() => setToProforma(false)}
                    onCreated={() => {
                        setToProforma(false);
                        setSelected({});
                    }}
                />
            )}
            {openId && <QuoteSheet quoteId={openId === NEW_QUOTE ? null : openId} onClose={() => setOpenId(null)} />}
        </div>
    );
};

export default QuotesManagement;
