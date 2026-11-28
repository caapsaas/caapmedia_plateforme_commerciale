import React from 'react';
import { cn } from '../../utils/cn';

export interface ProgressSegment {
  key: string;
  label: string;
  value: number;
  formattedValue?: string;
  countLabel?: string;
  barClass?: string;
  dotClass?: string;
}

interface SegmentedProgressBarProps {
  title?: string;
  totalLabel?: string;
  totalValue?: string;
  segments: ProgressSegment[];
  height?: 'sm' | 'md';
  className?: string;
}

const DEFAULT_BARS = [
  'bg-emerald-500',
  'bg-amber-400',
  'bg-rose-500',
  'bg-sky-500',
  'bg-slate-400',
];

const DEFAULT_DOTS = [
  'bg-emerald-500',
  'bg-amber-400',
  'bg-rose-500',
  'bg-sky-500',
  'bg-slate-400',
];

/**
 * Barre proportionnelle multi-segments (ex: Payé / Partiel / En retard,
 * ou Stock Sain / Seuil critique / Rupture) avec légende chiffrée alignée.
 */
const SegmentedProgressBar: React.FC<SegmentedProgressBarProps> = ({
  title,
  totalLabel,
  totalValue,
  segments,
  height = 'md',
  className,
}) => {
  const total = segments.reduce((sum, seg) => sum + Math.max(0, seg.value), 0);

  return (
    <div
      className={cn(
        'bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs space-y-3',
        className,
      )}
    >
      {(title || totalValue) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            {title && (
              <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
            )}
            {totalLabel && (
              <span className="text-xs text-slate-400">{totalLabel}</span>
            )}
          </div>
          {totalValue && (
            <span className="text-sm font-bold tabular-nums text-slate-900">
              {totalValue}
            </span>
          )}
        </div>
      )}

      <div
        className={cn(
          'w-full rounded-full overflow-hidden flex gap-0.5 bg-slate-100',
          height === 'sm' ? 'h-2' : 'h-2.5',
        )}
      >
        {total > 0 ? (
          segments.map((seg, idx) => {
            const pct = (Math.max(0, seg.value) / total) * 100;
            if (pct <= 0) return null;
            return (
              <div
                key={seg.key}
                style={{ width: `${pct}%` }}
                title={`${seg.label}: ${seg.formattedValue ?? seg.value}`}
                className={cn(
                  'h-full transition-[width] duration-300',
                  seg.barClass ?? DEFAULT_BARS[idx % DEFAULT_BARS.length],
                )}
              />
            );
          })
        ) : (
          <div className="w-full h-full bg-slate-200/70" />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
        {segments.map((seg, idx) => (
          <div key={seg.key} className="flex items-center gap-2">
            <span
              className={cn(
                'w-2 h-2 rounded-full shrink-0',
                seg.dotClass ?? DEFAULT_DOTS[idx % DEFAULT_DOTS.length],
              )}
            />
            <span className="font-medium text-slate-700">{seg.label}</span>
            {seg.countLabel && (
              <span className="text-slate-400 tabular-nums">{seg.countLabel}</span>
            )}
            <span className="font-semibold tabular-nums text-slate-900">
              {seg.formattedValue ?? seg.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SegmentedProgressBar;
