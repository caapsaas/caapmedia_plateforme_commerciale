import React from 'react';
import { cn } from '../../utils/cn';

export interface TabItem<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  badge?: number | string;
}

interface TabBarProps<T extends string = string> {
  tabs: TabItem<T>[];
  active: T;
  onChange: (value: T) => void;
  variant?: 'pills' | 'underline';
  className?: string;
}

function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  variant = 'pills',
  className,
}: TabBarProps<T>) {
  if (variant === 'underline') {
    return (
      <div
        role="tablist"
        className={cn(
          'flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-[var(--border)]',
          className,
        )}
      >
        {tabs.map(({ value, label, icon, badge }) => {
          const isActive = active === value;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(value)}
              className={cn(
                'relative -mb-px flex items-center gap-1.5 pb-2.5 pt-1 text-[13px] whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] rounded-t-[var(--radius-sm)]',
                isActive
                  ? 'border-[#8FB300] text-slate-900 font-semibold'
                  : 'border-transparent font-medium text-slate-500 hover:text-slate-800',
              )}
            >
              {icon && (
                <span className={isActive ? 'text-slate-800' : 'text-slate-400'}>
                  {icon}
                </span>
              )}
              <span>{label}</span>
              {badge !== undefined && badge !== null && (
                <span
                  className={cn(
                    'px-1.5 py-0.5 text-[10px] font-semibold rounded-full tabular-nums',
                    isActive
                      ? 'bg-[#F4FCE3] text-[#4D6400]'
                      : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      className={cn(
        'flex flex-wrap items-center gap-1 p-1 bg-[var(--muted)] border border-[var(--border)] rounded-[var(--radius-md)]',
        className,
      )}
    >
      {tabs.map(({ value, label, icon, badge }) => {
        const isActive = active === value;
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(value)}
            className={cn(
              'flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] text-[13px] whitespace-nowrap shrink-0 cursor-pointer',
              'transition-[background-color,color,box-shadow] duration-150 ease-[var(--ease-out-ui)]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
              isActive
                ? 'bg-[var(--brand)] text-[var(--brand-foreground)] font-semibold shadow-2xs'
                : 'font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-white/80',
            )}
          >
            {icon && (
              <span className={isActive ? 'text-[var(--brand-foreground)]' : 'text-slate-400'}>
                {icon}
              </span>
            )}
            <span>{label}</span>
            {badge !== undefined && badge !== null && (
              <span
                className={cn(
                  'px-1.5 py-0.5 text-[10px] font-bold rounded-full tabular-nums',
                  isActive
                    ? 'bg-slate-900/15 text-slate-900'
                    : 'bg-slate-200/80 text-slate-700',
                )}
              >
                {badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export default TabBar;
