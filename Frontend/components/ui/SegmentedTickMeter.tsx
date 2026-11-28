import React from 'react';
import { cn } from '../../utils/cn';

export interface SegmentedTickMeterProps {
  label: string;
  statusLabel?: string;
  statusTone?: 'emerald' | 'amber' | 'rose' | 'sky';
  currentValue: number;
  maxValue: number;
  currentText?: string;
  maxText?: string;
  ticksCount?: number;
  barTone?: 'cyan' | 'emerald' | 'amber' | 'rose';
  className?: string;
}

const STATUS_TONE: Record<NonNullable<SegmentedTickMeterProps['statusTone']>, string> = {
  emerald: 'text-emerald-600',
  amber: 'text-amber-600',
  rose: 'text-rose-600',
  sky: 'text-sky-600',
};

const TICK_TONE: Record<NonNullable<SegmentedTickMeterProps['barTone']>, string> = {
  cyan: 'bg-sky-400',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-400',
  rose: 'bg-rose-500',
};

/**
 * Jauge à bâtonnets verticaux (style VANTUS Inventory / Products) :
 * représente visuellement un ratio de remplissage ou niveau de sécurité.
 */
const SegmentedTickMeter: React.FC<SegmentedTickMeterProps> = ({
  label,
  statusLabel,
  statusTone = 'emerald',
  currentValue,
  maxValue,
  currentText,
  maxText,
  ticksCount = 28,
  barTone = 'cyan',
  className,
}) => {
  const safeMax = maxValue > 0 ? maxValue : Math.max(currentValue, 1);
  const ratio = Math.max(0, Math.min(1, currentValue / safeMax));
  const filledTicks = Math.round(ratio * ticksCount);

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-800">{label}</span>
        {statusLabel && (
          <span className={cn('text-[11px] font-medium', STATUS_TONE[statusTone])}>
            {statusLabel}
          </span>
        )}
      </div>

      <div className="flex items-center gap-[3px]" aria-hidden="true">
        {Array.from({ length: ticksCount }).map((_, idx) => {
          const isFilled = idx < filledTicks;
          return (
            <span
              key={idx}
              className={cn(
                'h-4 flex-1 rounded-full transition-colors duration-200',
                isFilled ? TICK_TONE[barTone] : 'bg-slate-200/80',
              )}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] tabular-nums">
        <span className="font-semibold text-slate-700">
          {currentText ?? currentValue.toLocaleString('fr-FR')}
        </span>
        <span className="text-slate-400">
          {maxText ?? safeMax.toLocaleString('fr-FR')}
        </span>
      </div>
    </div>
  );
};

export default SegmentedTickMeter;
