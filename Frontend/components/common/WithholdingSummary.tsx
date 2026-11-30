import React from 'react';
import { useI18n } from '../../i18n';
import { DocumentWithholdings } from '../../types';
import { getNetToPay } from '../../utils/netToPay';

interface WithholdingSummaryProps {
  document: DocumentWithholdings & { totalAmount: number | string };
}

/** Lignes de retenue d'un document : rien n'est affiché si aucune n'est appliquée. */
const WithholdingSummary: React.FC<WithholdingSummaryProps> = ({ document }) => {
  const { t, formatCurrency } = useI18n();
  const { applyAir, applyVatWithholding } = document;
  if (!applyAir && !applyVatWithholding) return null;

  const renderLine = (label: string, rate?: number | string, amount?: number | string) => (
    <div className="flex justify-between gap-4 py-1">
      <span className="text-slate-600">
        {label} ({(Number(rate ?? 0) * 100).toFixed(2)} %) :
      </span>
      <span className="font-medium text-slate-800">-{formatCurrency(Number(amount ?? 0))}</span>
    </div>
  );

  return (
    <>
      {applyAir && renderLine(t('taxConfig.kinds.AIR'), document.airRate, document.airAmount)}
      {applyVatWithholding &&
        renderLine(
          t('taxConfig.kinds.VAT_WITHHOLDING'),
          document.vatWithholdingRate,
          document.vatWithheldAmount,
        )}
      <div className="flex justify-between gap-4 border-t border-slate-300 py-2 font-bold text-slate-900">
        <span>{t('taxConfig.netToPay')} :</span>
        <span>{formatCurrency(getNetToPay(document))}</span>
      </div>
    </>
  );
};

export default WithholdingSummary;
