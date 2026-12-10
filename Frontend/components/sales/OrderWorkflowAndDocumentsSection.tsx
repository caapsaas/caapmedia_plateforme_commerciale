import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileCheck2,
  FileText,
  PackageCheck,
  Play,
  Receipt,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import BonDeCommande from '../../Pages/BonDeCommande';
import BonDeLivraison from '../../Pages/BonDeLivraison';
import {
  fetchOrderReceiptPdfBlob,
  getOrderReceipts,
  OrderPaymentReceiptItem,
  OrderReceiptKind,
  updateOrderStatus,
  validateOrderForProduction,
} from '../../services/apiE-commerce/apiOrders';
import { Order, OrderDeliveryInput, OrderStatus, Subsidiary } from '../../types';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import { allowedOrderTransitions } from '../../utils/orderWorkflow';
import { hasPermission } from '../../utils/rbac';
import PdfDocumentPreviewModal, { PdfDocumentPreviewTarget } from '../common/PdfDocumentPreviewModal';
import CustomerInvoiceSection from '../production/CustomerInvoiceSection';
import { Button } from '../ui';

export interface OrderDeliveryDialogProps {
  isOpen: boolean;
  order: Order;
  isSaving: boolean;
  onClose: () => void;
  onConfirmDelivery: (delivery: OrderDeliveryInput) => void;
}

export const OrderDeliveryDialog: React.FC<OrderDeliveryDialogProps> = ({
  isOpen,
  order,
  isSaving,
  onClose,
  onConfirmDelivery,
}) => {
  const { t } = useI18n();
  const [deliveryId] = useState(() => crypto.randomUUID());
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Douala' }).format(new Date());
  const [deliveredOn, setDeliveredOn] = useState(today);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [packages, setPackages] = useState<Record<string, string>>({});

  if (!isOpen || typeof document === 'undefined') return null;

  const remainingLines = (order.orderItems ?? order.items ?? []).flatMap((item) => {
    if (!item.id) return [];
    const delivered = (order.deliveries ?? []).reduce(
      (sum, d) => sum + (d.lines.find((l) => l.orderItemId === item.id)?.deliveredQuantity ?? 0),
      0,
    );
    const remaining = item.quantity - delivered;
    return remaining > 0 ? [{ ...item, id: item.id, remaining }] : [];
  });

  const lines = remainingLines.map((item) => ({
    orderItemId: item.id,
    deliveredQuantity: Number(quantities[item.id] ?? item.remaining),
    packageCount:
      packages[item.id] === undefined || packages[item.id] === '' ? 1 : Number(packages[item.id]),
  }));

  const canDeliver =
    deliveredOn !== '' &&
    deliveredOn <= today &&
    lines.some((line) => line.deliveredQuantity > 0) &&
    lines.every(
      (line, index) =>
        Number.isInteger(line.deliveredQuantity) &&
        line.deliveredQuantity >= 0 &&
        line.deliveredQuantity <= remainingLines[index].remaining &&
        (line.deliveredQuantity === 0 ||
          (Number.isInteger(line.packageCount) && line.packageCount >= 0)),
    );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || !canDeliver) return;
    onConfirmDelivery({
      id: deliveryId,
      deliveredOn,
      lines: lines.filter((l) => l.deliveredQuantity > 0),
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 modal-backdrop z-[1050] flex justify-center items-center p-4"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit}>
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-3">
            <span className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Truck className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">{t('order.confirmDelivery')}</h3>
              <p className="text-xs text-slate-500">
                #{order.id.slice(-8).toUpperCase()} · {t('ordersFlow.deliveryNoteAuto')}
              </p>
            </div>
          </div>

          <fieldset disabled={isSaving} className="p-6 space-y-4">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              {t('bonDeLivraison.deliveryDate')}
              <input
                type="date"
                required
                max={today}
                value={deliveredOn}
                onChange={(e) => setDeliveredOn(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </label>

            {remainingLines.map((item) => (
              <div key={item.id} className="rounded-lg border border-slate-200 p-3.5 text-sm bg-slate-50/60">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">
                    {(item as { productName?: string }).productName ?? item.product?.name ?? item.id}
                  </p>
                  <span className="text-xs text-slate-500">
                    {t('bonDeLivraison.remainingQuantity', {
                      remaining: item.remaining,
                      ordered: item.quantity,
                    })}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-slate-700">
                    {t('bonDeLivraison.deliveredQuantity')}
                    <input
                      type="number"
                      min={0}
                      max={item.remaining}
                      step={1}
                      value={quantities[item.id] ?? item.remaining}
                      onChange={(e) =>
                        setQuantities((curr) => ({ ...curr, [item.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    {t('bonDeLivraison.packageCount')}
                    <input
                      type="number"
                      min={0}
                      step={1}
                      disabled={Number(quantities[item.id] ?? item.remaining) === 0}
                      value={packages[item.id] ?? '1'}
                      onChange={(e) =>
                        setPackages((curr) => ({ ...curr, [item.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                    />
                  </label>
                </div>
              </div>
            ))}
            {remainingLines.length === 0 && (
              <p className="text-sm text-slate-500">{t('bonDeLivraison.noData')}</p>
            )}
          </fieldset>

          <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5 rounded-b-xl">
            <Button type="button" variant="outline" disabled={isSaving} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={isSaving || !canDeliver}>
              {isSaving ? t('common.saving') : t('order.confirmDelivery')}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export interface OrderCancellationDialogProps {
  isOpen: boolean;
  order: Order;
  title?: string;
  confirmLabel?: string;
  isSaving: boolean;
  onClose: () => void;
  onConfirmCancel: (reason: string) => void;
}

export const OrderCancellationDialog: React.FC<OrderCancellationDialogProps> = ({
  isOpen,
  order,
  title,
  confirmLabel,
  isSaving,
  onClose,
  onConfirmCancel,
}) => {
  const { t } = useI18n();
  const [reason, setReason] = useState('');

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || !reason.trim()) return;
    onConfirmCancel(reason.trim());
  };

  return createPortal(
    <div
      className="fixed inset-0 modal-backdrop z-[1050] flex justify-center items-center p-4"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-lg border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit}>
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-3">
            <span className="h-9 w-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <XCircle className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {title ?? t('order.cancelOrder')}
              </h3>
              <p className="text-xs text-slate-500">#{order.id.slice(-8).toUpperCase()} · {order.customerName}</p>
            </div>
          </div>

          <div className="p-6 space-y-3">
            <label className="block text-sm font-medium text-slate-700">
              {t('order.cancellationReason')}
              <textarea
                required
                rows={3}
                maxLength={1000}
                disabled={isSaving}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('ordersFlow.cancelReasonPlaceholder')}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
              />
            </label>
            <p className="text-xs text-slate-500 bg-rose-50/70 border border-rose-100 rounded-lg p-3">
              {t('order.cancellationImpact')}
            </p>
          </div>

          <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5 rounded-b-xl">
            <Button type="button" variant="outline" disabled={isSaving} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <button
              type="submit"
              disabled={isSaving || !reason.trim()}
              className="h-9 px-4 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors disabled:opacity-50"
            >
              {isSaving ? t('common.saving') : confirmLabel ?? t('order.cancelOrder')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

const receiptBadgeStyle: Record<OrderReceiptKind, { label: string; cls: string }> = {
  ACOMPTE: { label: 'ordersFlow.receiptKinds.ACOMPTE', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  PARTIEL: { label: 'ordersFlow.receiptKinds.PARTIEL', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  SOLDE: { label: 'ordersFlow.receiptKinds.SOLDE', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export const isOrderDeliveryNoteUnlocked = (order: Order): boolean =>
  (order.deliveries?.length ?? 0) > 0 ||
  order.status === OrderStatus.DELIVERED ||
  order.status === OrderStatus.COMPLETED;

export const isOrderPurchaseOrderUnlocked = (order: Order): boolean =>
  order.status !== OrderStatus.CANCELLED;

interface OrderWorkflowAndDocumentsSectionProps {
  order: Order;
  hideValidationBar?: boolean;
}

const OrderWorkflowAndDocumentsSection: React.FC<OrderWorkflowAndDocumentsSectionProps> = ({
  order,
  hideValidationBar = false,
}) => {
  const { user, subsidiary } = useAuth();
  const { t, formatCurrency, language } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const effectiveRole = user?.activeRole ?? user?.userRole;
  const readOnlyConsolidated = isSuperAdmin(user);
  const effectiveSubsidiary = (order.subsidiary as Subsidiary | undefined) ?? subsidiary;

  const [showBdc, setShowBdc] = useState(false);
  const [blModalState, setBlModalState] = useState<{ open: boolean; deliveryId?: string }>({
    open: false,
  });
  const [showDeliveryDialog, setShowDeliveryDialog] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<PdfDocumentPreviewTarget | null>(null);

  const canViewReceipts = hasPermission(effectiveRole, 'receipts.view');
  const { data: receipts = [], isLoading: isLoadingReceipts } = useQuery<OrderPaymentReceiptItem[]>(
    {
      queryKey: ['order-receipts', order.id],
      queryFn: () => getOrderReceipts(order.id),
      enabled: canViewReceipts && (Number(order.amountPaid) > 0 || order.paymentStatus !== 'UNPAID'),
    },
  );

  const allowedTransitions = readOnlyConsolidated
    ? []
    : allowedOrderTransitions(order, effectiveRole);

  const canValidateProd =
    !hideValidationBar &&
    allowedTransitions.includes(OrderStatus.IN_PRODUCTION) &&
    hasPermission(effectiveRole, 'orders.validate_production');
  const canMarkReadyForDelivery =
    allowedTransitions.includes(OrderStatus.PENDING_DELIVERY) &&
    hasPermission(effectiveRole, 'orders.validate_production');
  const canRecordDelivery =
    allowedTransitions.includes(OrderStatus.DELIVERED) &&
    hasPermission(effectiveRole, 'orders.deliver');
  const canCloseOrder =
    allowedTransitions.includes(OrderStatus.COMPLETED) &&
    hasPermission(effectiveRole, 'orders.close');
  const canCancelOrder =
    allowedTransitions.includes(OrderStatus.CANCELLED) &&
    order.status !== OrderStatus.COMPLETED &&
    hasPermission(effectiveRole, 'orders.cancel');

  const invalidateAllOrderQueries = () => {
    for (const key of [
      'orders',
      'customerOrders',
      'productionOrders',
      'pendingValidationOrders',
      'order-receipts',
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  const validateMutation = useMutation({
    mutationFn: () => validateOrderForProduction(order.id),
    onSuccess: () => {
      invalidateAllOrderQueries();
      toast.success(t('order.validationSuccess'));
    },
    onError: (err) => {
      toast.error(
        axios.isAxiosError(err) && typeof err.response?.data?.message === 'string'
          ? err.response.data.message
          : t('order.workflowError'),
      );
    },
  });

  const statusMutation = useMutation({
    mutationFn: updateOrderStatus,
    onSuccess: (_updated, payload) => {
      setShowDeliveryDialog(false);
      setShowCancelDialog(false);
      invalidateAllOrderQueries();
      if (payload.delivery) {
        toast.success(t('bonDeLivraison.saved'));
        setBlModalState({ open: true, deliveryId: payload.delivery.id });
        return;
      }
      if (payload.status === OrderStatus.CANCELLED) {
        toast.success(t('order.cancellationSaved'));
        return;
      }
      toast.success(t('ordersFlow.stepDone'), t('ordersFlow.stepDoneDetail'));
    },
    onError: (err) => {
      toast.error(
        axios.isAxiosError(err) && typeof err.response?.data?.message === 'string'
          ? err.response.data.message
          : t('order.workflowError'),
      );
    },
  });

  const handleOpenReceiptPreview = (receipt: OrderPaymentReceiptItem) => {
    const safeBase = (receipt.receiptNumber ?? `recu_${receipt.transactionId.slice(0, 8)}`).replace(
      /[^A-Za-z0-9_-]/g,
      '_',
    );
    setPreviewTarget({
      title: `${t('ordersFlow.receiptDocTitle')} · ${receipt.receiptNumber}`,
      subtitle: `${new Date(receipt.transactionDate).toLocaleDateString(language)} · ${formatCurrency(receipt.amount)}`,
      filename: `${safeBase}.pdf`,
      loadPdf: () => fetchOrderReceiptPdfBlob(receipt.transactionId),
    });
  };

  const bdcUnlocked = isOrderPurchaseOrderUnlocked(order);
  const blUnlocked = isOrderDeliveryNoteUnlocked(order);
  const hasWorkflowActions =
    canValidateProd ||
    canMarkReadyForDelivery ||
    canRecordDelivery ||
    canCloseOrder ||
    canCancelOrder;

  return (
    <div className="space-y-6">
      {/* 1. Actions contextuelles d'avancement du workflow */}
      {hasWorkflowActions && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              {t('ordersFlow.nextActions')}
            </h4>
            <span className="text-xs font-medium text-slate-500">
              {t('ordersFlow.currentState')} <strong className="text-slate-800">{t(`order.status_${order.status}`)}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {canValidateProd && (
              <Button
                size="sm"
                disabled={validateMutation.isPending}
                leftIcon={<Play className="h-4 w-4" />}
                onClick={() => validateMutation.mutate()}
              >
                {validateMutation.isPending ? t('ordersFlow.validating') : t('sales.validateForProduction')}
              </Button>
            )}
            {canMarkReadyForDelivery && (
              <Button
                size="sm"
                disabled={statusMutation.isPending}
                leftIcon={<PackageCheck className="h-4 w-4" />}
                onClick={() =>
                  statusMutation.mutate({
                    orderId: order.id,
                    status: OrderStatus.PENDING_DELIVERY,
                  })
                }
              >
                {t('ordersFlow.markReady')}
              </Button>
            )}
            {canRecordDelivery && (
              <Button
                size="sm"
                disabled={statusMutation.isPending}
                leftIcon={<Truck className="h-4 w-4" />}
                onClick={() => setShowDeliveryDialog(true)}
              >
                {t('order.confirmDelivery')}
              </Button>
            )}
            {canCloseOrder && (
              <Button
                size="sm"
                disabled={statusMutation.isPending}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
                onClick={() =>
                  statusMutation.mutate({
                    orderId: order.id,
                    status: OrderStatus.COMPLETED,
                  })
                }
              >
                {t('order.closeOrder')}
              </Button>
            )}
            {canCancelOrder && (
              <Button
                size="sm"
                variant="outline"
                disabled={statusMutation.isPending}
                leftIcon={<XCircle className="h-4 w-4 text-rose-600" />}
                onClick={() => setShowCancelDialog(true)}
              >
                <span className="text-rose-600">{t('order.cancelOrder')}</span>
              </Button>
            )}
          </div>
        </div>
      )}

      {/* 2. Justificatifs & Documents résultants du workflow */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          {t('ordersFlow.documentsTitle')}
        </h4>

        <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white overflow-hidden">
          {/* A. Bon de Commande */}
          <div className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span
                className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                  bdcUnlocked ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-400'
                }`}
              >
                <ClipboardCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">{t('bonDeCommande.title')}</p>
                <p className="text-xs text-slate-500">
                  {bdcUnlocked
                    ? t('ordersFlow.purchaseOrderHint')
                    : t('ordersFlow.purchaseOrderCancelled')}
                </p>
              </div>
            </div>
            {bdcUnlocked && effectiveSubsidiary ? (
              <Button size="sm" variant="outline" onClick={() => setShowBdc(true)}>
                {t('ordersFlow.openPurchaseOrder')}
              </Button>
            ) : (
              <span className="text-xs font-medium text-slate-400 shrink-0">{t('ordersFlow.locked')}</span>
            )}
          </div>

          {/* B. Reçus de Paiement (1 encaissement = 1 Reçu PDF numéroté) */}
          {canViewReceipts && (
            <div className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <span
                    className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                      receipts.length > 0
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    <Receipt className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {t('ordersFlow.receiptsTitle', { count: receipts.length })}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t('ordersFlow.receiptsHint')}
                    </p>
                  </div>
                </div>
              </div>

              {isLoadingReceipts ? (
                <p className="text-xs text-slate-400 pl-12">{t('common.loading')}</p>
              ) : receipts.length === 0 ? (
                <p className="text-xs text-slate-400 italic pl-12">
                  {t('ordersFlow.noReceipts')}
                </p>
              ) : (
                <div className="pl-12 space-y-2">
                  {receipts.map((r) => {
                    const style = receiptBadgeStyle[r.receiptKind] ?? receiptBadgeStyle.PARTIEL;
                    return (
                      <div
                        key={r.transactionId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-slate-900">
                              {r.receiptNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${style.cls}`}
                            >
                              {t(style.label)} ({r.installmentIndex}/{r.totalInstallments})
                            </span>
                          </div>
                          <p className="text-slate-500">
                            {new Date(r.transactionDate).toLocaleDateString(language)} · {r.accountName}{' '}
                            · {t('ordersFlow.paid')}{' '}
                            <strong className="text-emerald-700">
                              {formatCurrency(r.amount)}
                            </strong>{' '}
                            · {t('ordersFlow.remainingAfter')}{' '}
                            <strong className="text-slate-700">
                              {formatCurrency(r.remainingAfter)}
                            </strong>
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          leftIcon={<Eye className="h-3.5 w-3.5" />}
                          onClick={() => handleOpenReceiptPreview(r)}
                        >
                          {t('ordersFlow.previewPdf')}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* C. Facture Définitive & Avoirs */}
          <div className="p-4 space-y-2">
            <div className="flex items-center gap-3">
              <span className="h-9 w-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <FileText className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">{t('ordersFlow.invoiceTitle')}</p>
                <p className="text-xs text-slate-500">
                  {t('ordersFlow.invoiceHint')}
                </p>
              </div>
            </div>
            <div className="pl-12">
              <CustomerInvoiceSection order={order} />
            </div>
          </div>

          {/* D. Bordereau de Livraison */}
          <div className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <span
                className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                  blUnlocked ? 'bg-teal-50 text-teal-600' : 'bg-slate-100 text-slate-400'
                }`}
              >
                <FileCheck2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">{t('common.viewBL')}</p>
                <p className="text-xs text-slate-500">
                  {blUnlocked
                    ? t('ordersFlow.deliveryNoteHint', { count: order.deliveries?.length || 1 })
                    : t('ordersFlow.deliveryNoteLocked')}
                </p>
              </div>
            </div>
            {blUnlocked && effectiveSubsidiary ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBlModalState({ open: true })}
              >
                {t('ordersFlow.openDeliveryNote')}
              </Button>
            ) : (
              <span className="text-xs font-medium text-slate-400 shrink-0">{t('ordersFlow.awaitingDelivery')}</span>
            )}
          </div>
        </div>
      </div>

      {/* Modales résultantes */}
      {showBdc && effectiveSubsidiary && (
        <BonDeCommande
          order={order}
          subsidiary={effectiveSubsidiary}
          onClose={() => setShowBdc(false)}
        />
      )}
      {blModalState.open && effectiveSubsidiary && (
        <BonDeLivraison
          order={order}
          initialDeliveryId={blModalState.deliveryId}
          subsidiary={effectiveSubsidiary}
          onClose={() => setBlModalState({ open: false })}
        />
      )}
      <PdfDocumentPreviewModal target={previewTarget} onClose={() => setPreviewTarget(null)} />
      {/* Monté seulement à l'ouverture : chaque livraison repart avec une clé d'idempotence et des quantités neuves. */}
      {showDeliveryDialog && (
        <OrderDeliveryDialog
          isOpen
          order={order}
          isSaving={statusMutation.isPending}
          onClose={() => setShowDeliveryDialog(false)}
          onConfirmDelivery={(delivery) =>
            statusMutation.mutate({
              orderId: order.id,
              status: OrderStatus.DELIVERED,
              delivery,
            })
          }
        />
      )}
      <OrderCancellationDialog
        isOpen={showCancelDialog}
        order={order}
        isSaving={statusMutation.isPending}
        onClose={() => setShowCancelDialog(false)}
        onConfirmCancel={(cancellationReason) =>
          statusMutation.mutate({
            orderId: order.id,
            status: OrderStatus.CANCELLED,
            cancellationReason,
          })
        }
      />
    </div>
  );
};

export default OrderWorkflowAndDocumentsSection;
