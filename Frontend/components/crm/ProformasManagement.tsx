import { Link } from '@tanstack/react-router';
import ConvertProformaModal from './ConvertProformaModal';
import { Eye, History, X } from 'lucide-react';
import { isSuperAdmin as hasSuperAdminRole } from '../../utils/isSuperAdmin';
import ShareProformaModal from './ShareProformaModal';
import { useAuth } from '../../context/AuthContext';
import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import {
  getProformasPaginated,
  getProformaStatusCounts,
  deleteProforma,
  acceptProforma,
  markProformaAsViewed,
  convertProforma,
  rejectProforma,
  reviseProforma,
  getProformaVersions,
  getProforma,
  Proforma,
  ProformaVersionSummary,
} from '../../services/apiCrm/apiProformas';
import { ProformaStatus } from '../../types';
import IconPlus from '../icons/IconPlus';
import ConfirmationModal from '../common/ConfirmationModal';
import CreateProformaModal from './CreateProformaModal';
import ProformaTemplateModal from './ProformaTemplateModal';
import Pagination from '../common/Pagination';
import {
  Badge,
  BadgeVariant,
  Button,
  DataTable,
  DataTableColumn,
  PageHeader,
  RowActionItem,
  RowActionMenu,
  TabBar,
} from '../ui';

const PROFORMAS_PAGE_SIZE = 10;
const SEARCH_DELAY_MS = 300;
const statusActionClass =
  'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-600 disabled:opacity-50';
const STATUS_VARIANTS: Record<string, BadgeVariant> = {
  DRAFT: 'neutral',
  SENT: 'warning',
  VIEWED: 'info',
  ACCEPTED: 'success',
  CONVERTED: 'success',
  REJECTED: 'danger',
  EXPIRED: 'neutral',
  SUPERSEDED: 'neutral',
};
// Mêmes statuts que ProformasService.revise côté serveur.
const REVISABLE_STATUSES = ['SENT', 'VIEWED', 'REJECTED', 'EXPIRED'];
const TAB_TO_STATUS = {
  all: undefined,
  draft: ProformaStatus.DRAFT,
  sent: ProformaStatus.SENT,
  viewed: ProformaStatus.VIEWED,
  accepted: ProformaStatus.ACCEPTED,
  converted: ProformaStatus.CONVERTED,
  rejected: ProformaStatus.REJECTED,
  expired: ProformaStatus.EXPIRED,
  superseded: ProformaStatus.SUPERSEDED,
};
type ProformaTab = keyof typeof TAB_TO_STATUS;

const ProformasManagement: React.FC = () => {
  const { user } = useAuth();
  const readOnly = hasSuperAdminRole(user);
  const activeRole = user?.activeRole ?? user?.userRole;

  const { t, formatCurrency, language } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [sharingProforma, setSharingProforma] = useState<Proforma | null>(null);
  const [selectedProforma, setSelectedProforma] = useState<Proforma | null>(null);
  const [deletingProforma, setDeletingProforma] = useState<Proforma | null>(null);
  const [viewingProforma, setViewingProforma] = useState<Proforma | null>(null);
  const [historyProforma, setHistoryProforma] = useState<Proforma | null>(null);
  const [rejectingProforma, setRejectingProforma] = useState<Proforma | null>(null);
  const [convertingProforma, setConvertingProforma] = useState<Proforma | null>(null);
  const [activeTab, setActiveTab] = useState<ProformaTab>('all');
  const [page, setPage] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  // Filtre et page changent ensemble : jamais la page 2 d'un nouveau filtre.
  const handleTabChange = (tab: ProformaTab) => {
    setActiveTab(tab);
    setPage(1);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data: paginatedProformas, isLoading, isError, refetch } = useQuery({
    queryKey: ['proformas', 'paginated', page, activeTab, search],
    queryFn: () =>
      getProformasPaginated({
        page,
        limit: PROFORMAS_PAGE_SIZE,
        status: TAB_TO_STATUS[activeTab],
        search: search || undefined,
      }),
  });

  const { data: statusCounts } = useQuery({
    queryKey: ['proformas', 'status-counts'],
    queryFn: getProformaStatusCounts,
  });

  const { data: versionsHistory = [], isLoading: isLoadingVersions } = useQuery<ProformaVersionSummary[]>({
    queryKey: ['proforma-versions', historyProforma?.id],
    queryFn: () => getProformaVersions(historyProforma!.id),
    enabled: !!historyProforma?.id,
  });

  const proformas = paginatedProformas?.data || [];
  const meta = paginatedProformas?.meta;

  const invalidateProformas = () => {
    queryClient.invalidateQueries({ queryKey: ['proformas'] });
  };

  const deleteMutation = useMutation({
    mutationFn: deleteProforma,
    onSuccess: () => {
      invalidateProformas();
      setDeletingProforma(null);
    },
  });

  const viewMutation = useMutation({
    mutationFn: markProformaAsViewed,
    onSuccess: () => {
      invalidateProformas();
      toast.success(t('proforma.viewedSuccess'));
    },
    onError: () => {
      invalidateProformas();
      toast.error(t('proforma.viewedError'));
    },
  });

  const acceptMutation = useMutation({
    mutationFn: acceptProforma,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['proformas'] });
      toast.success(t('proforma.acceptSuccess'), t('proforma.acceptSuccessMessage'));
    },
    onError: (error: any) => {
      invalidateProformas();
      toast.error(t('proforma.acceptError'), error?.response?.data?.message || t('proforma.acceptErrorMessage'));
    },
  });

  const convertMutation = useMutation({
    mutationFn: convertProforma,
    onSuccess: () => {
      setConvertingProforma(null);
      invalidateProformas();
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      toast.success(t('proforma.convertSuccess'), t('proforma.convertSuccessMessage'));
    },
    onError: (error: any) => {
      invalidateProformas();
      toast.error(t('proforma.convertError'), error?.response?.data?.message || t('proforma.convertErrorMessage'));
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => rejectProforma(id),
    onSuccess: () => {
      setRejectingProforma(null);
      queryClient.invalidateQueries({ queryKey: ['proformas'] });
      toast.success(t('proforma.rejectSuccess'), t('proforma.rejectSuccessMessage'));
    },
    onError: (error: any) => {
      invalidateProformas();
      toast.error(t('proforma.rejectError'), error?.response?.data?.message || t('proforma.rejectErrorMessage'));
    },
  });

  const reviseMutation = useMutation({
    mutationFn: reviseProforma,
    onSuccess: (newDraft) => {
      invalidateProformas();
      toast.success(
        t('proforma.reviseSuccess'),
        `${newDraft.proformaNumber} · V${newDraft.versionNumber ?? 2}`,
      );
      setSelectedProforma(newDraft);
    },
    onError: (error: any) => {
      toast.error(
        t('proforma.acceptError'),
        error?.response?.data?.message || 'Impossible de réviser cette proforma.',
      );
    },
  });

  const statusPending =
    viewMutation.isPending ||
    acceptMutation.isPending ||
    rejectMutation.isPending ||
    convertMutation.isPending ||
    reviseMutation.isPending;

  const getTranslatedStatus = (status: string) => t(`proforma.statuses.${status}`);

  const tabs = (Object.keys(TAB_TO_STATUS) as ProformaTab[]).map((tab) => ({
    tab,
    label: t(`proforma.tabs.${tab}`),
    count: statusCounts?.[tab] ?? 0,
  }));

  const handleOpenVersionPreview = async (versionId: string) => {
    try {
      const full = await getProforma(versionId);
      setHistoryProforma(null);
      setViewingProforma(full);
    } catch {
      toast.error(t('proforma.acceptError'), 'Impossible de charger cette version.');
    }
  };

  const getMenuItems = (proforma: Proforma): RowActionItem[] => {
    const { status } = proforma;
    const versionNumber = proforma.versionNumber ?? 1;
    const isPendingDecision = status === 'SENT' || status === 'VIEWED';
    const items: (RowActionItem | false)[] = [
      { id: 'preview', label: t('proforma.previewPdf'), onClick: () => setViewingProforma(proforma) },
      (versionNumber > 1 || status === 'SUPERSEDED' || !!proforma.rootProformaId) && {
        id: 'history',
        label: t('proforma.versionHistory'),
        onClick: () => setHistoryProforma(proforma),
      },
      !readOnly && status === 'DRAFT' && {
        id: 'edit',
        label: t('proforma.actions.edit'),
        onClick: () => setSelectedProforma(proforma),
      },
      !readOnly && isPendingDecision && {
        id: 'resend',
        label: t('proforma.actions.resend'),
        onClick: () => setSharingProforma(proforma),
      },
      !readOnly && status === 'SENT' && {
        id: 'viewed',
        label: t('proforma.markViewed'),
        disabled: statusPending,
        onClick: () => viewMutation.mutate(proforma.id),
      },
      !readOnly && proforma.isLatest !== false && REVISABLE_STATUSES.includes(status) && {
        id: 'revise',
        label: t('proforma.actions.revise'),
        disabled: statusPending,
        onClick: () => reviseMutation.mutate(proforma.id),
      },
      !readOnly && isPendingDecision && {
        id: 'reject',
        label: t('proforma.actions.reject'),
        danger: true,
        disabled: statusPending,
        onClick: () => setRejectingProforma(proforma),
      },
      !readOnly && status === 'DRAFT' && {
        id: 'delete',
        label: t('proforma.actions.delete'),
        danger: true,
        onClick: () => setDeletingProforma(proforma),
      },
    ];
    return items.filter((item): item is RowActionItem => item !== false);
  };

  // Une seule action visible par ligne : l'étape suivante du devis.
  const renderNextAction = (proforma: Proforma) => {
    if (readOnly) return null;
    switch (proforma.status) {
      case 'DRAFT':
        return (
          <Button size="sm" variant="outline" onClick={() => setSharingProforma(proforma)}>
            {t('proforma.actions.send')}
          </Button>
        );
      case 'SENT':
      case 'VIEWED':
        return (
          <Button
            size="sm"
            variant="outline"
            disabled={statusPending}
            onClick={() => acceptMutation.mutate(proforma.id)}
          >
            {t('proforma.actions.accept')}
          </Button>
        );
      case 'ACCEPTED':
        return (
          <Button
            size="sm"
            variant="outline"
            disabled={statusPending}
            onClick={() => setConvertingProforma(proforma)}
          >
            {t('proforma.actions.convert')}
          </Button>
        );
      default:
        return null;
    }
  };

  const renderOrderReference = (proforma: Proforma) => {
    if (!proforma.orderId) return null;
    const canOpenOrder =
      ['ADMIN', 'FINANCIAL_DIRECTOR'].includes(activeRole ?? '') ||
      (activeRole === 'COMMERCIAL' && proforma.order?.salesRepId === user?.id);
    return (
      <div className="mt-0.5 text-xs text-slate-500">
        {canOpenOrder ? (
          <Link to="/dashboard/sales" hash={proforma.orderId} className="underline underline-offset-2">
            {t('proforma.viewOrder')} · {proforma.orderId}
          </Link>
        ) : (
          `${t('proforma.orderReference')} · ${proforma.orderId}`
        )}
      </div>
    );
  };

  const getEmptyTitle = () => {
    if (search) return t('proformaPage.noResult');
    if (activeTab === 'all') return t('proforma.empty');
    return t('proformaPage.emptyFilter', { filter: t(`proforma.tabs.${activeTab}`) });
  };

  const columns: DataTableColumn<Proforma>[] = [
    {
      key: 'number',
      header: t('proforma.table.number'),
      render: (proforma) => (
        <>
          <button
            type="button"
            onClick={() => setViewingProforma(proforma)}
            className="whitespace-nowrap font-semibold text-slate-900 hover:underline"
          >
            {proforma.proformaNumber}
          </button>
          <span className="ml-2 text-xs text-slate-500">V{proforma.versionNumber ?? 1}</span>
          {renderOrderReference(proforma)}
        </>
      ),
    },
    {
      key: 'client',
      header: t('proforma.table.client'),
      render: (proforma) => (
        <>
          <div className="font-medium">{proforma.clientName}</div>
          <div className="text-xs text-slate-500">{proforma.clientEmail}</div>
        </>
      ),
    },
    {
      key: 'total',
      header: t('proforma.table.totalAmount'),
      numeric: true,
      render: (proforma) => (
        <span className="whitespace-nowrap">{formatCurrency(Number(proforma.totalAmount), 2)}</span>
      ),
    },
    {
      key: 'status',
      header: t('proforma.table.status'),
      render: (proforma) => (
        <Badge variant={STATUS_VARIANTS[proforma.status]}>{getTranslatedStatus(proforma.status)}</Badge>
      ),
    },
    {
      key: 'createdAt',
      header: t('proforma.table.createdAt'),
      render: (proforma) => new Date(proforma.createdAt).toLocaleDateString(language),
    },
    {
      key: 'actions',
      header: t('common.actions'),
      align: 'right',
      render: (proforma) => (
        <div className="flex items-center justify-end gap-1 whitespace-nowrap">
          {renderNextAction(proforma)}
          <RowActionMenu
            items={getMenuItems(proforma)}
            label={`${t('common.actions')} ${proforma.proformaNumber}`}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[
          { label: 'Commerce & Clients', to: '/dashboard/crm' },
          { label: t('proforma.title') },
        ]}
        title={t('proforma.title')}
        subtitle={t('proformaPage.subtitle')}
        actions={
          !readOnly && (
            <Button leftIcon={<IconPlus className="h-4 w-4" />} onClick={() => setIsCreateModalOpen(true)}>
              {t('proforma.form.create')}
            </Button>
          )
        }
      >
        <TabBar<ProformaTab>
          active={activeTab}
          onChange={handleTabChange}
          tabs={tabs.map(({ tab, label, count }) => ({ value: tab, label, badge: count }))}
        />
      </PageHeader>

      <input
        type="search"
        value={searchInput}
        onChange={(event) => setSearchInput(event.target.value)}
        placeholder={t('proformaPage.search')}
        aria-label={t('proformaPage.search')}
        className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-3 text-sm sm:w-80"
      />

      {isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {t('proformaPage.loadError')}
          <Button size="sm" variant="outline" onClick={() => void refetch()}>
            {t('proforma.previewRetry')}
          </Button>
        </div>
      ) : (
        <DataTable
          data={proformas}
          columns={columns}
          keyExtractor={(proforma) => proforma.id}
          isLoading={isLoading}
          emptyTitle={getEmptyTitle()}
        />
      )}
      {meta && meta.totalPages > 1 && <Pagination meta={meta} onPageChange={setPage} />}

      {/* Modals */}
      {isCreateModalOpen && !readOnly && (
        <CreateProformaModal isOpen={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} />
      )}

      {selectedProforma && (
        <CreateProformaModal
          isOpen={!!selectedProforma}
          onClose={() => setSelectedProforma(null)}
          proformaToEdit={selectedProforma}
        />
      )}

      {sharingProforma && (
        <ShareProformaModal
          key={sharingProforma.id}
          proforma={sharingProforma}
          onClose={() => setSharingProforma(null)}
        />
      )}
      <ProformaTemplateModal
        isOpen={!!viewingProforma}
        onClose={() => setViewingProforma(null)}
        proforma={viewingProforma}
      />

      {/* Historique des révisions V1 -> V2 */}
      {historyProforma && (
        <div
          className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4"
          onClick={() => setHistoryProforma(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-slate-700" />
                <h3 className="text-base font-bold text-slate-900">
                  {t('proforma.versionHistory')} · {historyProforma.proformaNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHistoryProforma(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 p-4">
              {isLoadingVersions ? (
                <p className="py-6 text-center text-sm text-slate-500">{t('common.loading')}</p>
              ) : versionsHistory.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">{t('proforma.empty')}</p>
              ) : (
                versionsHistory.map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                          V{v.versionNumber}
                        </span>
                        <span className="text-sm font-semibold text-slate-800">{v.proformaNumber}</span>
                        <Badge size="sm" variant={STATUS_VARIANTS[v.status]}>
                          {getTranslatedStatus(v.status)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {new Date(v.createdAt).toLocaleDateString(language)} ·{' '}
                        <strong className="text-slate-700">{formatCurrency(Number(v.totalAmount), 2)}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenVersionPreview(v.id)}
                      className={statusActionClass}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {t('proforma.actions.view')}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {convertingProforma && !readOnly && (
        <ConvertProformaModal
          key={convertingProforma.id}
          proforma={convertingProforma}
          isPending={convertMutation.isPending}
          onClose={() => {
            if (!convertMutation.isPending) setConvertingProforma(null);
          }}
          onConfirm={(input) => convertMutation.mutate({ id: convertingProforma.id, ...input })}
        />
      )}

      {rejectingProforma && !readOnly && (
        <ConfirmationModal
          isOpen
          onClose={() => {
            if (!rejectMutation.isPending) setRejectingProforma(null);
          }}
          onConfirm={() => rejectMutation.mutate(rejectingProforma.id)}
          title={t('proforma.actions.reject')}
          message={t('proforma.rejectConfirmation', { number: rejectingProforma.proformaNumber })}
          confirmButtonText={t('proforma.actions.reject')}
          isDangerous
          isLoading={rejectMutation.isPending}
        />
      )}

      {deletingProforma && (
        <ConfirmationModal
          isOpen={!!deletingProforma}
          onClose={() => setDeletingProforma(null)}
          onConfirm={() => deleteMutation.mutate(deletingProforma.id)}
          title={t('proforma.deleteConfirmTitle')}
          message={t('proforma.deleteConfirmMessage', { number: deletingProforma.proformaNumber })}
        />
      )}
    </div>
  );
};

export default ProformasManagement;
