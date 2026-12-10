import React, { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Eye,
  ExternalLink,
  FileText,
  Package,
  Truck,
  XCircle,
} from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ContactPortalOrder,
  fetchContactCreditNotePdfBlob,
  fetchContactInvoicePdfBlob,
  respondToCustomerBat,
} from '../../services/apiCrm/apicontacts';
import {
  OrderStatus,
  ProductionStatus,
} from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import { getImageUrl } from '../../utils/imageUtils';
import { getNetToPay } from '../../utils/netToPay';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import EmptyState from '../ui/EmptyState';
import BonDeLivraison from '../../Pages/BonDeLivraison';
import PdfDocumentPreviewModal, { PdfDocumentPreviewTarget } from '../common/PdfDocumentPreviewModal';

interface OrderHistoryViewProps {
  orders: ContactPortalOrder[];
}

const PRODUCTION_STEPS: Array<{ key: ProductionStatus; labelKey: string }> = [
  { key: ProductionStatus.PREPRESS, labelKey: 'production.status_PREPRESS' },
  { key: ProductionStatus.PRINTING, labelKey: 'production.status_PRINTING' },
  { key: ProductionStatus.FINISHING, labelKey: 'production.status_FINISHING' },
  { key: ProductionStatus.READY_FOR_DELIVERY, labelKey: 'production.status_READY_FOR_DELIVERY' },
];

function getStepIndex(order: ContactPortalOrder): number {
  if (order.status === OrderStatus.DELIVERED || order.status === OrderStatus.COMPLETED) {
    return PRODUCTION_STEPS.length;
  }
  const idx = PRODUCTION_STEPS.findIndex((s) => s.key === order.productionStatus);
  return idx >= 0 ? idx : 0;
}

const OrderHistoryView: React.FC<OrderHistoryViewProps> = ({ orders }) => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [rejectingBatId, setRejectingBatId] = useState<string | null>(null);
  const [batRejectReason, setBatRejectReason] = useState('');
  const [deliveryModalOrder, setDeliveryModalOrder] = useState<ContactPortalOrder | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PdfDocumentPreviewTarget | null>(null);

  const { pageItems, meta, setPage } = useClientPagination(orders, 6);

  const batMutation = useMutation({
    mutationFn: ({
      orderId,
      approved,
      batFileUrl,
      reason,
    }: {
      orderId: string;
      approved: boolean;
      batFileUrl: string;
      reason?: string;
    }) => respondToCustomerBat(orderId, { approved, batFileUrl, reason }),
    onSuccess: (_data, vars) => {
      toast.success(
        vars.approved ? t('customerAccount.batApprovedToast') : t('customerAccount.batRejectedToast'),
      );
      setRejectingBatId(null);
      setBatRejectReason('');
      queryClient.invalidateQueries({ queryKey: ['contact-orders'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || t('common.error.default'));
    },
  });

  const getStatusClass = (status: OrderStatus) => {
    switch (status) {
      case OrderStatus.COMPLETED:
      case OrderStatus.DELIVERED:
        return 'bg-emerald-100 text-emerald-800';
      case OrderStatus.PENDING_DELIVERY:
        return 'bg-amber-100 text-amber-800';
      case OrderStatus.CANCELLED:
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-blue-100 text-blue-800';
    }
  };

  if (orders.length === 0) {
    return (
      <div>
        <h2 className="text-xl font-bold mb-4 text-slate-900">{t('customerAccount.myOrders')}</h2>
        <EmptyState icon="order" title={t('myOrders.noOrders')} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold text-slate-900">{t('customerAccount.myOrders')}</h2>

      <div className="space-y-4">
        {pageItems.map((order) => {
          const stepIndex = getStepIndex(order);
          const netToPay = getNetToPay(order);
          const creditedAmount = (order.customerCreditNotes ?? []).reduce(
            (sum, cn) => sum + (cn.settlementMode === 'REDUCE_RECEIVABLE' ? Number(cn.totalCredit ?? 0) : 0),
            0,
          );
          const remaining = Math.max(0, netToPay - Number(order.amountPaid ?? 0) - creditedAmount);

          return (
            <div key={order.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm">
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 text-base">{order.id}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusClass(order.status)}`}>
                      {t(`order.status_${order.status}`)}
                    </span>
                    {order.batStatus && order.batStatus !== 'NONE' && (
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold ${
                        order.batStatus === 'VALIDATED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : order.batStatus === 'TO_VALIDATE'
                            ? 'bg-amber-50 text-amber-800 border border-amber-300'
                            : 'bg-red-50 text-red-700 border border-red-200'
                      }`}>
                        BAT : {t(`orderControls.batStatus.${order.batStatus}`)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {new Date(order.orderDate || order.date).toLocaleDateString()}
                    {order.promisedDeliveryDate && (
                      <> · {t('customerAccount.promisedDelivery')}: {new Date(order.promisedDeliveryDate).toLocaleDateString()}</>
                    )}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-base font-bold text-slate-900">{formatCurrency(netToPay)}</p>
                  <p className="text-xs text-slate-500">
                    {t('customerAccount.paidAmount')}: {formatCurrency(Number(order.amountPaid ?? 0))}
                    {remaining > 0 && (
                      <span className="text-amber-700 font-semibold ml-1.5">
                        · {t('customerAccount.remainingAmount')}: {formatCurrency(remaining)}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Production Progress Stepper */}
              {order.status !== OrderStatus.CANCELLED && (
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs font-semibold text-slate-600 mb-2.5 flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 text-slate-500" />
                    <span>{t('customerAccount.productionProgress')}</span>
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {PRODUCTION_STEPS.map((step, idx) => {
                      const done = idx < stepIndex || order.status === OrderStatus.DELIVERED || order.status === OrderStatus.COMPLETED;
                      const active = idx === stepIndex && order.status === OrderStatus.IN_PRODUCTION;
                      return (
                        <div
                          key={step.key}
                          className={`rounded-md px-2.5 py-2 text-xs border ${
                            done
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-semibold'
                              : active
                                ? 'bg-blue-50 border-blue-300 text-blue-900 font-semibold'
                                : 'bg-white border-slate-200 text-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            <span className={`inline-block h-2 w-2 rounded-full ${
                              done ? 'bg-emerald-500' : active ? 'bg-blue-500 animate-pulse' : 'bg-slate-300'
                            }`} />
                            <span className="truncate">{t(step.labelKey)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* BAT Customer Validation Section */}
              {order.batStatus === 'TO_VALIDATE' && order.batFileUrl && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-amber-900">{t('customerAccount.batAwaitingTitle')}</p>
                      <p className="text-xs text-amber-800">{t('customerAccount.batAwaitingDesc')}</p>
                    </div>
                    <a
                      href={getImageUrl(order.batFileUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{order.batFileName || t('customerAccount.viewBatFile')}</span>
                    </a>
                  </div>

                  {rejectingBatId === order.id ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={batRejectReason}
                        onChange={(e) => setBatRejectReason(e.target.value)}
                        placeholder={t('customerAccount.batRejectReasonPlaceholder')}
                        className="w-full rounded-md border border-amber-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          type="button"
                          onClick={() => { setRejectingBatId(null); setBatRejectReason(''); }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-white rounded"
                        >
                          {t('common.cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={!batRejectReason.trim() || batMutation.isPending}
                          onClick={() =>
                            batMutation.mutate({
                              orderId: order.id,
                              approved: false,
                              batFileUrl: order.batFileUrl!,
                              reason: batRejectReason.trim(),
                            })
                          }
                          className="px-3 py-1.5 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                        >
                          {t('customerAccount.confirmRejectBat')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={batMutation.isPending}
                        onClick={() =>
                          batMutation.mutate({
                            orderId: order.id,
                            approved: true,
                            batFileUrl: order.batFileUrl!,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{t('customerAccount.approveBat')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { setRejectingBatId(order.id); setBatRejectReason(''); }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-red-300 bg-white text-red-700 text-xs font-semibold hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>{t('customerAccount.rejectBat')}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Order Items Summary */}
              {order.orderItems && order.orderItems.length > 0 && (
                <div className="text-xs text-slate-600 space-y-1">
                  {order.orderItems.map((item) => (
                    <div key={item.id} className="flex justify-between items-center py-1 border-b border-slate-100 last:border-0">
                      <span className="font-medium text-slate-800">
                        {item.quantity} × {item.product?.name ?? item.productName ?? 'Produit'}
                      </span>
                      <span className="font-semibold text-slate-900">{formatCurrency(Number(item.total ?? 0))}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Payments & Credit Notes + Documents */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  {order.payments && order.payments.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                      <CreditCard className="h-3 w-3" />
                      <span>{order.payments.length} {t('customerAccount.paymentsCount')}</span>
                    </span>
                  )}
                  {order.customerCreditNotes && order.customerCreditNotes.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-purple-50 text-purple-800 border border-purple-200">
                      <FileText className="h-3 w-3" />
                      <span>{order.customerCreditNotes.length} {t('customerAccount.creditNotesCount')}</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {order.customerInvoice && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewTarget({
                          title: `${t('ordersFlow.invoiceDocTitle')} · ${order.customerInvoice!.invoiceNumber}`,
                          filename: `${order.customerInvoice!.invoiceNumber}.pdf`,
                          loadPdf: () => fetchContactInvoicePdfBlob(order.customerInvoice!.id),
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--brand)] text-[var(--brand-foreground)] text-xs font-semibold hover:brightness-95"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>{t('customerAccount.downloadInvoice')} ({order.customerInvoice.invoiceNumber})</span>
                    </button>
                  )}
                  {order.customerCreditNotes?.map((cn) => (
                    <button
                      key={cn.id}
                      type="button"
                      onClick={() =>
                        setPreviewTarget({
                          title: `${t('ordersFlow.creditNoteDocTitle')} · ${cn.creditNoteNumber}`,
                          filename: `${cn.creditNoteNumber}.pdf`,
                          loadPdf: () => fetchContactCreditNotePdfBlob(cn.id),
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>{cn.creditNoteNumber}</span>
                    </button>
                  ))}
                  {order.deliveries && order.deliveries.length > 0 && order.subsidiary && (
                    <button
                      type="button"
                      onClick={() => setDeliveryModalOrder(order)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      <span>{t('customerAccount.deliveryNote')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Pagination meta={meta} onPageChange={setPage} />

      {deliveryModalOrder && deliveryModalOrder.subsidiary && (
        <BonDeLivraison
          order={deliveryModalOrder}
          subsidiary={deliveryModalOrder.subsidiary as any}
          onClose={() => setDeliveryModalOrder(null)}
        />
      )}
      <PdfDocumentPreviewModal target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
};

export default OrderHistoryView;
