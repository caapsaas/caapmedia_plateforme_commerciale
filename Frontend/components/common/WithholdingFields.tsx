import React from 'react';
import { WithholdingsState } from '../../hooks/useWithholdings';
import { useI18n } from '../../i18n';
import { getNetToPay } from '../../utils/netToPay';

interface FieldProps {
  label: string;
  rate: number;
  amount: number;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const Field: React.FC<FieldProps> = ({ label, rate, amount, checked, onChange }) => {
  const { formatCurrency } = useI18n();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          className="h-4 w-4 accent-[#84CC16]"
        />
        {label} ({(rate * 100).toFixed(2)} %)
      </span>
      {checked && <span className="tabular-nums">-{formatCurrency(amount)}</span>}
    </label>
  );
};

/** Cases des retenues activées pour la filiale, et net à payer si l'une est cochée. */
const WithholdingFields: React.FC<{ withholdings: WithholdingsState; totalAmount: number }> = ({
  withholdings,
  totalAmount,
}) => {
  const { t, formatCurrency } = useI18n();
  const { airRate, vatWithholdingRate, choices, airAmount, vatWithheldAmount } = withholdings;
  if (airRate === null && vatWithholdingRate === null) return null;

  return (
    <div className="space-y-2 border-t border-[var(--border)] pt-2 text-sm text-slate-700">
      {airRate !== null && (
        <Field
          label={t('taxConfig.kinds.AIR')}
          rate={airRate}
          amount={airAmount}
          checked={choices.applyAir}
          onChange={withholdings.setApplyAir}
        />
      )}
      {vatWithholdingRate !== null && (
        <Field
          label={t('taxConfig.kinds.VAT_WITHHOLDING')}
          rate={vatWithholdingRate}
          amount={vatWithheldAmount}
          checked={choices.applyVatWithholding}
          onChange={withholdings.setApplyVatWithholding}
        />
      )}
      {(choices.applyAir || choices.applyVatWithholding) && (
        <div className="flex justify-between font-bold text-slate-900">
          <span>{t('taxConfig.netToPay')}</span>
          <span className="tabular-nums">
            {formatCurrency(getNetToPay({ totalAmount, airAmount, vatWithheldAmount }))}
          </span>
        </div>
      )}
    </div>
  );
};

export default WithholdingFields;
