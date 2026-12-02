import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Plus, Send, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import {
  cancelStockTransfer,
  dispatchStockTransfer,
  getStockTransferDestinations,
  getStockTransfers,
  receiveStockTransfer,
  StockTransferDestination,
} from '../../services/apiPurchasing/apiStockMovements';
import { StockItem, StockTransfer, StockTransferStatus } from '../../types/models';
import { getApiErrorMessage } from '../../utils/apiError';
import { isSuperAdmin as hasSuperAdminRole } from '../../utils/isSuperAdmin';
import { Badge, BadgeVariant, Button, ErpSelect } from '../ui';

const STATUS_BADGE: Record<StockTransferStatus, BadgeVariant> = {
  IN_TRANSIT: 'warning',
  RECEIVED: 'success',
  CANCELLED: 'neutral',
};

interface StockTransfersViewProps {
  items: StockItem[];
  subsidiaryId?: string;
}

const StockTransfersView: React.FC<StockTransfersViewProps> = ({ items, subsidiaryId }) => {
  const { t, formatCurrency, language } = useI18n();
  const { user, subsidiary } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isSuperAdmin = hasSuperAdminRole(user);
  const currentSid = subsidiary?.id;
  const [statusFilter, setStatusFilter] = useState<StockTransferStatus | ''>('');
  const [showCreate, setShowCreate] = useState(false);
  const [itemId, setItemId] = useState('');
  const [destSubId, setDestSubId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');

  const { data: subsidiaries = [] } = useQuery<StockTransferDestination[]>({
    queryKey: ['stock-transfer-destinations', currentSid],
    queryFn: getStockTransferDestinations,
  });

  const { data: transfers = [], isLoading } = useQuery<StockTransfer[]>({
    queryKey: ['stockTransfers', subsidiaryId, statusFilter],
    queryFn: () =>
      getStockTransfers({
        subsidiaryId,
        status: statusFilter || undefined,
      }),
  });

  const destOptions = useMemo(
    () =>
      subsidiaries
        .filter((s) => s.id !== currentSid)
        .map((s) => ({ value: s.id, label: s.subsidiaryName })),
    [subsidiaries, currentSid],
  );

  const itemOptions = useMemo(
    () =>
      items
        .filter((i) => i.stock > 0)
        .map((i) => ({
          value: i.id,
          label: `${i.name} (${i.stock} disp. · CMP ${formatCurrency(i.averageCost ?? i.costPrice ?? 0)})`,
        })),
    [items, formatCurrency],
  );

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['stockTransfers'] });
    void queryClient.invalidateQueries({ queryKey: ['stockItems'] });
    void queryClient.invalidateQueries({ queryKey: ['stockMovements'] });
  };

  const { mutate: runAction, isPending } = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      invalidateAll();
      toast.success(t('workshop.saved'));
    },
    onError: (err) => toast.error(getApiErrorMessage(err, t('workshop.error'))),
  });

  const handleDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(quantity);
    if (!itemId || !destSubId || !(qty > 0)) return;
    runAction(async () => {
      await dispatchStockTransfer({
        itemId,
        destinationSubsidiaryId: destSubId,
        quantity: qty,
        reason: reason.trim() || undefined,
      });
      setShowCreate(false);
      setItemId('');
      setDestSubId('');
      setQuantity('');
      setReason('');
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ErpSelect
          value={statusFilter}
          onChange={(v) => setStatusFilter(v as StockTransferStatus | '')}
          className="w-48"
          options={[
            { value: '', label: t('needs.all') },
            { value: 'IN_TRANSIT', label: t('stockTransfers.statuses.IN_TRANSIT') },
            { value: 'RECEIVED', label: t('stockTransfers.statuses.RECEIVED') },
            { value: 'CANCELLED', label: t('stockTransfers.statuses.CANCELLED') },
          ]}
        />
        {!isSuperAdmin && (
          <Button size="sm" onClick={() => setShowCreate(true)}>
            <Plus className="h-3.5 w-3.5" />
            {t('stockTransfers.new')}
          </Button>
        )}
      </div>

      <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left text-slate-700">
            <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
              <tr>
                <th className="px-4 py-3">{t('stockTransfers.number')}</th>
                <th className="px-4 py-3">{t('stock.name')}</th>
                <th className="px-4 py-3">{t('stockTransfers.route')}</th>
                <th className="px-4 py-3 text-right">{t('stockTransfers.quantity')}</th>
                <th className="px-4 py-3 text-right">{t('stock.cmp')}</th>
                <th className="px-4 py-3 text-right">{t('stock.cmpValue')}</th>
                <th className="px-4 py-3">{t('stockTransfers.status')}</th>
                <th className="px-4 py-3 text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-400">
                    {t('common.loading')}
                  </td>
                </tr>
              ) : transfers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    {t('stockTransfers.empty')}
                  </td>
                </tr>
              ) : (
                transfers.map((tr) => {
                  const canReceive =
                    !isSuperAdmin &&
                    tr.status === 'IN_TRANSIT' &&
                    tr.destinationSubsidiaryId === currentSid;
                  const canCancel =
                    !isSuperAdmin &&
                    tr.status === 'IN_TRANSIT' &&
                    tr.sourceSubsidiaryId === currentSid;
                  return (
                    <tr key={tr.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        <div>{tr.transferNumber}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(tr.dispatchedAt).toLocaleDateString(language)}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {tr.item?.name ?? tr.itemId}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-medium">{tr.sourceSubsidiary?.subsidiaryName}</span>
                        <ArrowRight className="inline h-3 w-3 mx-1 text-slate-400" />
                        <span className="font-medium">{tr.destinationSubsidiary?.subsidiaryName}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {tr.quantity}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(tr.unitCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatCurrency(tr.totalCost)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={STATUS_BADGE[tr.status]} size="sm">
                          {t(`stockTransfers.statuses.${tr.status}`)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        {canReceive && (
                          <Button
                            size="sm"
                            disabled={isPending}
                            onClick={() => runAction(() => receiveStockTransfer(tr.id))}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {t('stockTransfers.receive')}
                          </Button>
                        )}
                        {canCancel && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={isPending}
                            onClick={() => runAction(() => cancelStockTransfer(tr.id))}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            {t('common.cancel')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <div
          className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4"
          onClick={() => setShowCreate(false)}
        >
          <div
            className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">{t('stockTransfers.new')}</h3>
            <form onSubmit={handleDispatch} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('stock.name')}
                </label>
                <ErpSelect
                  value={itemId}
                  onChange={setItemId}
                  required
                  options={[{ value: '', label: t('common.select') }, ...itemOptions]}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('stockTransfers.destination')}
                </label>
                <ErpSelect
                  value={destSubId}
                  onChange={setDestSubId}
                  required
                  options={[{ value: '', label: t('common.select') }, ...destOptions]}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('stockTransfers.quantity')}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('workshop.note')}
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={isPending}>
                  <Send className="h-3.5 w-3.5" />
                  {t('stockTransfers.dispatch')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default StockTransfersView;
