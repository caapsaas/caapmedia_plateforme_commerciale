import React from 'react';
import { cn } from '../../utils/cn';

interface InlineProgressProps {
  value: number;
  max?: number;
  tone?: 'auto' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'lime';
  showLabel?: boolean;
  className?: string;
}

const fillStyles: Record<Exclude<InlineProgressProps['tone'], undefined | 'auto'>, string> = {
  indigo: 'bg-indigo-600',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  lime: 'bg-[#A6C800]',
};

/**
 * Barre de progression linéaire compacte + pourcentage tabulaire pour cellules
 * de tableau (production, recouvrement, épuisement de stock).
 */
const InlineProgress: React.FC<InlineProgressProps> = ({
  value,
  max = 100,
  tone = 'auto',
  showLabel = true,
  className,
}) => {
  const pct =
    max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;

  const autoTone =
    pct >= 100
      ? 'emerald'
      : pct >= 50
        ? 'indigo'
        : pct > 0
          ? 'amber'
          : 'indigo';

  const barCls =
    tone === 'auto' ? fillStyles[autoTone] : fillStyles[tone];

  return (
    <div className={cn('flex items-center gap-2 min-w-[90px]', className)}>
      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div
          className={cn('h-full rounded-full transition-[width] duration-300', barCls)}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <span className="text-[11px] font-medium tabular-nums text-slate-600 w-8 text-right shrink-0">
          {pct}%
        </span>
      )}
    </div>
  );
};

export default InlineProgress;
