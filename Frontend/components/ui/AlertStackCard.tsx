import React from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../utils/cn';

export type AlertTone = 'danger' | 'warning' | 'info' | 'violet' | 'success';

export interface AlertStackItem {
  id: string;
  tone: AlertTone;
  icon?: React.ReactNode;
  title: string;
  description?: string;
  to?: string;
  onClick?: () => void;
}

interface AlertStackCardProps {
  title: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
  items: AlertStackItem[];
  emptyText?: string;
  className?: string;
}

const rowToneStyles: Record<AlertTone, { wrap: string; icon: string }> = {
  danger: {
    wrap: 'bg-rose-50/75 border-rose-200/80 hover:bg-rose-50',
    icon: 'bg-rose-100 text-rose-600',
  },
  warning: {
    wrap: 'bg-amber-50/75 border-amber-200/80 hover:bg-amber-50',
    icon: 'bg-amber-100 text-amber-600',
  },
  info: {
    wrap: 'bg-sky-50/75 border-sky-200/80 hover:bg-sky-50',
    icon: 'bg-sky-100 text-sky-600',
  },
  violet: {
    wrap: 'bg-violet-50/75 border-violet-200/80 hover:bg-violet-50',
    icon: 'bg-violet-100 text-violet-600',
  },
  success: {
    wrap: 'bg-emerald-50/75 border-emerald-200/80 hover:bg-emerald-50',
    icon: 'bg-emerald-100 text-emerald-600',
  },
};

/**
 * Pile d'alertes et validations actionnables inspirée du rail droit ERP :
 * cartes pastel lisibles avec icône contextuelle et navigation directe.
 */
const AlertStackCard: React.FC<AlertStackCardProps> = ({
  title,
  actionLabel,
  actionTo,
  onAction,
  items,
  emptyText = 'Aucune alerte prioritaire en cours.',
  className,
}) => {
  return (
    <div
      className={cn(
        'bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 shadow-2xs flex flex-col',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
        {actionLabel &&
          (actionTo ? (
            <Link
              to={actionTo}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              {actionLabel}
            </Link>
          ) : onAction ? (
            <button
              type="button"
              onClick={onAction}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              {actionLabel}
            </button>
          ) : null)}
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8 text-center text-xs text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-2.5 flex-1">
          {items.map((item) => {
            const style = rowToneStyles[item.tone];
            const inner = (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  {item.icon && (
                    <div
                      className={cn(
                        'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                        style.icon,
                      )}
                    >
                      {item.icon}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-slate-800 truncate">
                      {item.title}
                    </p>
                    {item.description && (
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {item.description}
                      </p>
                    )}
                  </div>
                </div>
                {(item.to || item.onClick) && (
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </>
            );

            const baseCls = cn(
              'w-full flex items-center justify-between gap-2.5 p-2.5 rounded-[var(--radius-md)] border transition-colors text-left',
              style.wrap,
              (item.to || item.onClick) && 'cursor-pointer',
            );

            if (item.to) {
              return (
                <Link key={item.id} to={item.to} className={baseCls}>
                  {inner}
                </Link>
              );
            }
            if (item.onClick) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={baseCls}
                >
                  {inner}
                </button>
              );
            }
            return (
              <div key={item.id} className={baseCls}>
                {inner}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AlertStackCard;
