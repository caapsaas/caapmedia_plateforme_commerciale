import React from 'react';
import { useI18n } from '../../i18n';
import { OrderInstallment } from '../../types';

const STATUS_STYLES: Record<OrderInstallment['status'], string> = {
  PAID: 'bg-emerald-100 text-emerald-700',
  PARTIAL: 'bg-amber-100 text-amber-700',
  UPCOMING: 'bg-slate-100 text-slate-600',
  OVERDUE: 'bg-red-100 text-red-700',
};

/** Échéancier de paiement repris de la proforma, avec l'état de chaque échéance. */
const OrderInstallmentsSection: React.FC<{ installments?: OrderInstallment[] }> = ({ installments }) => {
  const { t, formatCurrency, language } = useI18n();
  if (!installments?.length) return null;

  const when = (row: OrderInstallment) =>
    row.dueDate
      ? new Date(row.dueDate).toLocaleDateString(language)
      : t(`proformaTerms.triggers.${row.trigger}`).replace('N', String(row.days ?? 0));

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{t('orderInstallments.title')}</caption>
        <thead>
          <tr className="text-left text-xs uppercase text-slate-500">
            <th className="py-1 pr-2">{t('orderInstallments.label')}</th>
            <th className="py-1 pr-2">{t('orderInstallments.due')}</th>
            <th className="py-1 pr-2 text-right">{t('orderInstallments.amount')}</th>
            <th className="py-1 text-right">{t('orderInstallments.status')}</th>
          </tr>
        </thead>
        <tbody>
          {installments.map((row) => (
            <tr key={row.id} className="border-t border-slate-100">
              <td className="py-1.5 pr-2">
                {row.label} <span className="text-slate-400">({row.percent} %)</span>
              </td>
              <td className="py-1.5 pr-2">{when(row)}</td>
              <td className="py-1.5 pr-2 text-right">
                {formatCurrency(row.amountTtc)}
                {row.status === 'PARTIAL' && (
                  <div className="text-xs text-slate-500">
                    {t('orderInstallments.paid', { amount: formatCurrency(row.paidAmount) })}
                  </div>
                )}
              </td>
              <td className="py-1.5 text-right">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[row.status]}`}>
                  {t(`orderInstallments.statuses.${row.status}`)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default OrderInstallmentsSection;
