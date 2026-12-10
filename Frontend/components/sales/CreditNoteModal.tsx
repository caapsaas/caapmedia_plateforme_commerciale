import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileMinus2, X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import {
  createCreditNote,
  CreditNoteSettlementMode,
  CreditNoteType,
} from '../../services/apiE-commerce/apiCreditNotes';
import { CustomerInvoice } from '../../services/apiE-commerce/apiInvoices';
import { getApiErrorMessage } from '../../utils/apiError';
import ErpSelect from '../ui/ErpSelect';
import DocumentWatermark from '../common/DocumentWatermark';

interface CreditNoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: CustomerInvoice;
}

const CreditNoteModal: React.FC<CreditNoteModalProps> = ({
  isOpen,
  onClose,
  invoice,
}) => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [type, setType] = useState<CreditNoteType>('COMMERCIAL_DISCOUNT');
  const [settlementMode, setSettlementMode] =
    useState<CreditNoteSettlementMode>('REDUCE_RECEIVABLE');
  const [amount, setAmount] = useState<string>('');
  const [reason, setReason] = useState<string>('');

  const { mutate, isPending } = useMutation({
    mutationFn: () =>
      createCreditNote({
        invoiceId: invoice.id,
        type,
        settlementMode,
        reason: reason.trim(),
        ...(type === 'COMMERCIAL_DISCOUNT' ? { amount: Number(amount) } : {}),
      }),
    onSuccess: (created) => {
      toast.success(
        t('creditNote.created'),
        `${created.creditNoteNumber} (${t('creditNote.pendingApproval')})`,
      );
      void queryClient.invalidateQueries({ queryKey: ['credit-notes'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['orders'] });
      onClose();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, t('creditNote.error'))),
  });

  if (!isOpen || typeof document === 'undefined') return null;

  const canSubmit =
    reason.trim().length >= 3 &&
    (type !== 'COMMERCIAL_DISCOUNT' || Number(amount) > 0);

  return createPortal(
    <div
      className="fixed inset-0 modal-backdrop z-[1050] flex items-center justify-center p-4"
      onClick={() => !isPending && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <DocumentWatermark label="AVOIR" />

        <div className="relative flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose-50 text-rose-700">
              <FileMinus2 className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {t('creditNote.createTitle')}
              </h3>
              <p className="text-xs text-slate-500">
                {invoice.invoiceNumber} · {invoice.customerName} ({formatCurrency(Number(invoice.netToPay))})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit && !isPending) mutate();
          }}
          className="relative p-5 space-y-4"
        >
          <ErpSelect<CreditNoteType>
            label={t('creditNote.typeLabel')}
            value={type}
            onChange={(val) => setType(val)}
            options={[
              { value: 'COMMERCIAL_DISCOUNT', label: t('creditNote.types.COMMERCIAL_DISCOUNT') },
              { value: 'FULL_CANCELLATION', label: t('creditNote.types.FULL_CANCELLATION') },
            ]}
            size="md"
            className="w-full"
          />

          {type === 'COMMERCIAL_DISCOUNT' && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {t('creditNote.amountLabel')} (FCFA TTC) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="ex: 15000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#c6e911] focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40"
              />
            </div>
          )}

          <ErpSelect<CreditNoteSettlementMode>
            label={t('creditNote.settlementLabel')}
            value={settlementMode}
            onChange={(val) => setSettlementMode(val)}
            options={[
              { value: 'REDUCE_RECEIVABLE', label: t('creditNote.settlements.REDUCE_RECEIVABLE') },
              { value: 'CUSTOMER_CREDIT', label: t('creditNote.settlements.CUSTOMER_CREDIT') },
              { value: 'REFUND', label: t('creditNote.settlements.REFUND') },
            ]}
            size="md"
            className="w-full"
          />

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {t('creditNote.reasonLabel')} *
            </label>
            <textarea
              rows={3}
              required
              minLength={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('creditNote.reasonPlaceholder')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#c6e911] focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={!canSubmit || isPending}
              className="rounded-lg bg-[#c6e911] px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-[#adc40f] disabled:opacity-50"
            >
              {isPending ? t('common.saving') : t('creditNote.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};

export default CreditNoteModal;
