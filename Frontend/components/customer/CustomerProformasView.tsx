import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileDown, XCircle } from 'lucide-react';
import {
  acceptContactProforma,
  downloadContactProformaPdf,
  getContactProformas,
  rejectContactProforma,
} from '../../services/apiCrm/apicontacts';
import { Proforma } from '../../services/apiCrm/apiProformas';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import Pagination from '../common/Pagination';
import EmptyState from '../ui/EmptyState';

const PAGE_SIZE = 8;

const CustomerProformasView: React.FC = () => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['contact-proformas', page],
    queryFn: () => getContactProformas({ page, limit: PAGE_SIZE }),
  });

  const acceptMutation = useMutation({
    mutationFn: (id: string) => acceptContactProforma(id),
    onSuccess: () => {
      toast.success(t('customerAccount.proformaAcceptedToast'));
      queryClient.invalidateQueries({ queryKey: ['contact-proformas'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || t('common.error.default'));
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => rejectContactProforma(id, reason),
    onSuccess: () => {
      toast.info(t('customerAccount.proformaRejectedToast'));
      setRejectingId(null);
      setRejectReason('');
      queryClient.invalidateQueries({ queryKey: ['contact-proformas'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || t('common.error.default'));
    },
  });

  const proformas = data?.data ?? [];
  const meta = data?.meta;

  const getStatusClass = (status: Proforma['status']) => {
    switch (status) {
      case 'ACCEPTED':
      case 'CONVERTED':
        return 'bg-emerald-100 text-emerald-800';
      case 'REJECTED':
      case 'EXPIRED':
        return 'bg-red-100 text-red-800';
      case 'SUPERSEDED':
        return 'bg-slate-200 text-slate-600';
      default:
        return 'bg-blue-100 text-blue-800';
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-slate-900">{t('customerAccount.myProformas')}</h2>

      {isLoading ? (
        <div className="space-y-3 animate-pulse">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 bg-slate-100 rounded-lg" />
          ))}
        </div>
      ) : proformas.length === 0 ? (
        <EmptyState icon="document" title={t('customerAccount.noProformas')} />
      ) : (
        <div className="space-y-4">
          {proformas.map((proforma) => {
            const isActionable =
              (proforma.status === 'SENT' || proforma.status === 'VIEWED') &&
              new Date(proforma.validityDate) > new Date();

            return (
              <div key={proforma.id} className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900">{proforma.proformaNumber}</span>
                      {proforma.versionNumber && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-semibold">
                          V{proforma.versionNumber}
                        </span>
                      )}
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusClass(proforma.status)}`}>
                        {proforma.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {t('customerAccount.validUntil')}: {new Date(proforma.validityDate).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-bold text-slate-900">
                      {formatCurrency(Number(proforma.totalAmount ?? 0))}
                    </p>
                    {proforma.applyTax ? (
                      <p className="text-[11px] text-slate-500">TTC</p>
                    ) : (
                      <p className="text-[11px] text-slate-500">HT</p>
                    )}
                  </div>
                </div>

                {proforma.items && proforma.items.length > 0 && (
                  <div className="text-xs text-slate-600 border-t border-slate-100 pt-2 space-y-1">
                    {proforma.items.map((item: { id?: string; quantity: number; total?: number | string; description?: string; product?: { name: string } }, idx: number) => (
                      <div key={item.id ?? idx} className="flex justify-between">
                        <span>{item.quantity} × {item.product?.name ?? item.description ?? 'Article'}</span>
                        <span className="font-semibold text-slate-800">{formatCurrency(Number(item.total ?? 0))}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => downloadContactProformaPdf(proforma.id, proforma.proformaNumber)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    <span>{t('customerAccount.downloadProformaPdf')}</span>
                  </button>

                  {isActionable && rejectingId !== proforma.id && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={acceptMutation.isPending}
                        onClick={() => acceptMutation.mutate(proforma.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{t('customerAccount.acceptProforma')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setRejectingId(proforma.id); setRejectReason(''); }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-red-300 text-red-700 bg-white text-xs font-semibold hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{t('customerAccount.rejectProforma')}</span>
                      </button>
                    </div>
                  )}
                </div>

                {rejectingId === proforma.id && (
                  <div className="rounded-md bg-red-50 border border-red-200 p-3 space-y-2">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={t('customerAccount.proformaRejectPlaceholder')}
                      className="w-full rounded border border-red-300 bg-white px-3 py-1.5 text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setRejectingId(null)}
                        className="px-3 py-1 text-xs text-slate-600 hover:bg-white rounded"
                      >
                        {t('common.cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={rejectMutation.isPending}
                        onClick={() => rejectMutation.mutate({ id: proforma.id, reason: rejectReason })}
                        className="px-3 py-1 rounded bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                      >
                        {t('customerAccount.confirmRejectProforma')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {meta && meta.total > 0 && <Pagination meta={meta} onPageChange={setPage} />}
    </div>
  );
};

export default CustomerProformasView;
