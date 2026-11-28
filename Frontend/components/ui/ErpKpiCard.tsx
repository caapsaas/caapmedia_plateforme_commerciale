import React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../utils/cn';

export type ErpKpiTone =
  | 'lime'
  | 'indigo'
  | 'emerald'
  | 'sky'
  | 'amber'
  | 'rose'
  | 'slate';

export interface ErpKpiCardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  tone?: ErpKpiTone;
  delta?: {
    value: number;
    label?: string;
    invertColor?: boolean;
  };
  hint?: string;
  actionLabel?: string;
  onClick?: () => void;
  className?: string;
}

const iconBadgeMap: Record<ErpKpiTone, string> = {
  lime: 'bg-[#F4FCE3] text-[#4D6400] border-[#DCF29D]',
  indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  sky: 'bg-sky-50 text-sky-600 border-sky-100',
  amber: 'bg-amber-50 text-amber-600 border-amber-100',
  rose: 'bg-rose-50 text-rose-600 border-rose-100',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
};

/**
 * Carte KPI ERP inspirée des progiciels modernes : pastille icône pastel,
 * libellé discret, valeur tabulaire nette, variation réelle vs période
 * précédente ou lien d'exploration contextuel.
 */
const ErpKpiCard: React.FC<ErpKpiCardProps> = ({
  label,
  value,
  icon,
  tone = 'indigo',
  delta,
  hint,
  actionLabel,
  onClick,
  className,
}) => {
  const hasDelta = delta !== undefined && Number.isFinite(delta.value);
  const isPositiveNumber = hasDelta && delta.value >= 0;
  const isGoodTrend = hasDelta
    ? delta.invertColor
      ? !isPositiveNumber
      : isPositiveNumber
    : true;

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={cn(
        'bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs flex flex-col justify-between gap-3',
        onClick &&
          'cursor-pointer transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-strong)] hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        className,
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && (
          <div
            className={cn(
              'w-10 h-10 rounded-full border flex items-center justify-center shrink-0',
              iconBadgeMap[tone],
            )}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
          <p className="text-lg sm:text-xl font-bold tabular-nums tracking-tight text-slate-900 mt-0.5 truncate">
            {value}
          </p>
        </div>
      </div>

      {(hasDelta || hint || actionLabel) && (
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100/90">
          {hasDelta ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums shrink-0',
                  isGoodTrend
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-rose-50 text-rose-700',
                )}
              >
                {delta.value > 0 ? '↑' : delta.value < 0 ? '↓' : '•'}{' '}
                {Math.abs(delta.value).toFixed(1)}%
              </span>
              {delta.label && (
                <span className="text-[11px] text-slate-400 truncate">
                  {delta.label}
                </span>
              )}
            </div>
          ) : hint ? (
            <span className="text-[11px] text-slate-500 truncate">{hint}</span>
          ) : (
            <span />
          )}

          {actionLabel && (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 shrink-0">
              {actionLabel}
              <ChevronRight className="w-3 h-3" />
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default ErpKpiCard;
