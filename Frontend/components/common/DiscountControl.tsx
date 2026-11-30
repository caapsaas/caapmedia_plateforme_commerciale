import React, { useState } from 'react';
import { Percent, Tag, Target } from 'lucide-react';
import { useI18n } from '../../i18n';

export type DiscountMode = 'AMOUNT' | 'PERCENT';

export const computeDiscountAmount = (
  grossAmount: number,
  discount: number,
  discountType: DiscountMode = 'AMOUNT',
): number => {
  if (!Number.isFinite(grossAmount) || grossAmount <= 0) return 0;
  if (!Number.isFinite(discount) || discount <= 0) return 0;
  const raw = discountType === 'PERCENT' ? (grossAmount * discount) / 100 : discount;
  return Math.min(grossAmount, Math.max(0, Math.round(raw * 100) / 100));
};

interface DiscountControlProps {
  grossAmount: number;
  discount: number;
  discountType: DiscountMode;
  onChange: (discount: number, discountType: DiscountMode) => void;
  label?: string;
  compact?: boolean;
  allowTargetPrice?: boolean;
}

const QUICK_PERCENTS = [0, 5, 10, 15] as const;

/**
 * Contrôle de remise ergonomique sans calcul mental :
 * - Bascule `%` <-> `FCFA`,
 * - Paliers rapides en 1 clic (`0%`, `-5%`, `-10%`, `-15%`),
 * - Saisie optionnelle du « Prix cible souhaité » calculant la remise automatiquement.
 */
const DiscountControl: React.FC<DiscountControlProps> = ({
  grossAmount,
  discount,
  discountType,
  onChange,
  label = 'Remise',
  compact = false,
  allowTargetPrice = false,
}) => {
  const { formatCurrency } = useI18n();
  const [showTargetInput, setShowTargetInput] = useState(false);

  const deductedAmount = computeDiscountAmount(grossAmount, discount, discountType);
  const effectivePercent =
    grossAmount > 0 ? Math.round((deductedAmount / grossAmount) * 1000) / 10 : 0;
  const netAfterDiscount = Math.max(0, Math.round((grossAmount - deductedAmount) * 100) / 100);

  const handleModeSwitch = (nextMode: DiscountMode) => {
    if (nextMode === discountType) return;
    if (nextMode === 'PERCENT') {
      const pct = grossAmount > 0 ? Math.round((deductedAmount / grossAmount) * 1000) / 10 : 0;
      onChange(pct, 'PERCENT');
    } else {
      onChange(deductedAmount, 'AMOUNT');
    }
  };

  const handleValueChange = (raw: string) => {
    const parsed = parseFloat(raw);
    if (isNaN(parsed) || parsed < 0) {
      onChange(0, discountType);
      return;
    }
    const capped =
      discountType === 'PERCENT'
        ? Math.min(100, parsed)
        : Math.min(Math.max(0, grossAmount), parsed);
    onChange(capped, discountType);
  };

  const handleTargetPriceChange = (raw: string) => {
    const parsed = parseFloat(raw);
    if (isNaN(parsed) || parsed < 0 || grossAmount <= 0) {
      onChange(0, 'AMOUNT');
      return;
    }
    const clampedTarget = Math.min(grossAmount, Math.max(0, parsed));
    const computedDiscount = Math.round((grossAmount - clampedTarget) * 100) / 100;
    onChange(computedDiscount, 'AMOUNT');
  };

  return (
    <div
      className={
        compact
          ? 'rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 space-y-1.5'
          : 'rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Tag className="h-3.5 w-3.5 text-slate-400" />
          <span>{label}</span>
        </span>
        <div className="flex items-center gap-1">
          {QUICK_PERCENTS.map((pct) => {
            const isActive =
              pct === 0
                ? deductedAmount === 0
                : discountType === 'PERCENT' && Math.abs(discount - pct) < 0.01;
            return (
              <button
                key={pct}
                type="button"
                onClick={() => onChange(pct, 'PERCENT')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#172033] text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {pct === 0 ? '0' : `-${pct}%`}
              </button>
            );
          })}
          {allowTargetPrice && grossAmount > 0 && (
            <button
              type="button"
              onClick={() => setShowTargetInput((v) => !v)}
              title="Définir le prix net souhaité"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                showTargetInput
                  ? 'bg-[#c6e911] text-slate-900'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Target className="h-3 w-3" />
              <span>Prix cible</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => handleModeSwitch('AMOUNT')}
            className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              discountType === 'AMOUNT'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            FCFA
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('PERCENT')}
            className={`inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
              discountType === 'PERCENT'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Percent className="h-3 w-3" />
          </button>
        </div>

        <input
          type="number"
          min={0}
          max={discountType === 'PERCENT' ? 100 : undefined}
          step="any"
          value={discount || ''}
          onChange={(e) => handleValueChange(e.target.value)}
          placeholder={discountType === 'PERCENT' ? 'ex: 10' : 'ex: 5000'}
          className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#c6e911] focus:outline-none focus:ring-1 focus:ring-[#c6e911]"
        />

        {deductedAmount > 0 && (
          <span className="shrink-0 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md tabular-nums">
            -{formatCurrency(deductedAmount)}
            {discountType === 'AMOUNT' && grossAmount > 0 ? ` (-${effectivePercent}%)` : ''}
          </span>
        )}
      </div>

      {showTargetInput && allowTargetPrice && grossAmount > 0 && (
        <div className="flex items-center gap-2 pt-1 border-t border-slate-200/80">
          <label className="text-[11px] font-medium text-slate-600 shrink-0">
            Prix net souhaité :
          </label>
          <input
            type="number"
            min={0}
            max={grossAmount}
            step="100"
            value={netAfterDiscount}
            onChange={(e) => handleTargetPriceChange(e.target.value)}
            className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 focus:border-[#c6e911] focus:outline-none focus:ring-1 focus:ring-[#c6e911]"
          />
          <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">
            / {formatCurrency(grossAmount)}
          </span>
        </div>
      )}
    </div>
  );
};

export default DiscountControl;
