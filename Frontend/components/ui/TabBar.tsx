import React, { useLayoutEffect, useRef, useState } from 'react';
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

/**
 * Barre d'onglets DS :
 * - variante `pills` avec révélation par masque CSS (`clip-path: inset(...)`) sur l'indicateur actif,
 * - variante `underline` sobre pour les sous-sections d'écrans,
 * - défilement horizontal propre sur écrans étroits sans retour à la ligne désordonné.
 */
function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  variant = 'pills',
  className,
}: TabBarProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [clipInset, setClipInset] = useState<string>('inset(0 100% 0 0 round var(--radius-sm))');

  useLayoutEffect(() => {
    if (variant !== 'pills') return;
    const container = listRef.current;
    const activeEl = tabRefs.current[active];
    if (!container || !activeEl) return;

    const containerW = container.scrollWidth;
    if (containerW <= 0) return;

    const left = activeEl.offsetLeft;
    const right = Math.max(0, containerW - (activeEl.offsetLeft + activeEl.offsetWidth));
    const top = activeEl.offsetTop;
    const bottom = Math.max(0, container.clientHeight - (activeEl.offsetTop + activeEl.offsetHeight));

    setClipInset(`inset(${top}px ${right}px ${bottom}px ${left}px round var(--radius-sm))`);
  }, [active, tabs, variant]);

  if (variant === 'underline') {
    return (
      <div
        role="tablist"
        className={cn(
          'flex items-center gap-x-5 gap-y-1 overflow-x-auto no-scrollbar border-b border-[var(--border)]',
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
                'relative -mb-px flex min-h-[36px] items-center gap-1.5 pb-2 pt-1.5 text-[13px] whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors duration-120 ease-[var(--ease-out-ui)]',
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
      className={cn(
        'inline-flex max-w-full overflow-x-auto no-scrollbar p-1 bg-[var(--muted)] border border-[var(--border)] rounded-[var(--radius-md)]',
        className,
      )}
    >
      <div
        ref={listRef}
        role="tablist"
        className="relative inline-flex items-center gap-1 min-w-max"
      >
        {/* Couche de base inactive (cliquable) */}
        {tabs.map(({ value, label, icon, badge }) => {
          const isActive = active === value;
          return (
            <button
              key={value}
              ref={(el) => {
                tabRefs.current[value] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(value)}
              className={cn(
                'relative z-10 flex min-h-[36px] items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] text-[13px] whitespace-nowrap shrink-0 cursor-pointer',
                'transition-colors duration-120 ease-[var(--ease-out-ui)] active:scale-[0.98]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                isActive
                  ? 'text-[var(--brand-foreground)] font-semibold'
                  : 'font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-white/60',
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

        {/* Masque CSS clip-path pour révéler la pastille active de façon fluide */}
        <div
          aria-hidden="true"
          style={{ clipPath: clipInset }}
          className="pointer-events-none absolute inset-0 z-0 bg-[var(--brand)] shadow-2xs transition-[clip-path] duration-180 ease-[var(--ease-out-ui)] motion-reduce:transition-none"
        />
      </div>
    </div>
  );
}

export default TabBar;
