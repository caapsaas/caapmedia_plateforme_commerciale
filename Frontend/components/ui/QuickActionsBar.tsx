import React from 'react';
import { Link } from '@tanstack/react-router';
import { cn } from '../../utils/cn';
import type { ErpKpiTone } from './ErpKpiCard';

export interface QuickActionItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  to: string;
  tone?: ErpKpiTone;
}

interface QuickActionsBarProps {
  title?: string;
  items: QuickActionItem[];
  className?: string;
}

const pillIconBg: Record<ErpKpiTone, string> = {
  lime: 'bg-[#F4FCE3] text-[#4D6400]',
  indigo: 'bg-indigo-50 text-indigo-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  sky: 'bg-sky-50 text-sky-600',
  amber: 'bg-amber-50 text-amber-600',
  rose: 'bg-rose-50 text-rose-600',
  slate: 'bg-slate-100 text-slate-600',
};

/**
 * Bandeau horizontal d'actions rapides en pied de Cockpit ERP.
 */
const QuickActionsBar: React.FC<QuickActionsBarProps> = ({
  title = 'Actions rapides',
  items,
  className,
}) => {
  if (items.length === 0) return null;

  return (
    <div
      className={cn(
        'bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs',
        className,
      )}
    >
      <p className="text-xs font-semibold text-slate-800 mb-3">{title}</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {items.map((item) => (
          <Link
            key={item.id}
            to={item.to}
            className="flex items-center gap-2 px-2.5 py-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-slate-50/40 hover:bg-white hover:border-[var(--border-strong)] hover:shadow-2xs transition-all min-w-0"
          >
            <span
              className={cn(
                'w-7 h-7 rounded-md flex items-center justify-center shrink-0',
                pillIconBg[item.tone ?? 'indigo'],
              )}
            >
              {item.icon}
            </span>
            <span className="text-xs font-medium text-slate-700 truncate">
              {item.label}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
};

export default QuickActionsBar;
