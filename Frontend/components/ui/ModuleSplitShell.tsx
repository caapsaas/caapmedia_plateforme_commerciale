import React from 'react';

export interface ModuleNavItem<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
  subtitle?: string;
}

export interface ModuleNavGroup<T extends string = string> {
  title: string;
  items: ModuleNavItem<T>[];
}

export interface ModuleSplitShellProps<T extends string = string> {
  groups: ModuleNavGroup<T>[];
  active: T;
  onChange: (next: T) => void;
  activeSubtitle?: string;
  children: React.ReactNode;
}

/**
 * Navigation ouverte de module ERP (style Softcount / VANTUS) :
 * affiche toutes les rubriques directement visibles en un coup d'œil dans un
 * rail latéral propre sur desktop (et barre défilable sur mobile), sans cacher
 * les écrans derrière des sous-onglets imbriqués.
 */
export function ModuleSplitShell<T extends string = string>({
  groups,
  active,
  onChange,
  activeSubtitle,
  children,
}: ModuleSplitShellProps<T>) {
  const allItems = groups.flatMap((g) => g.items);
  const activeItem = allItems.find((item) => item.value === active);

  return (
    <div className="flex flex-col lg:flex-row gap-5 items-start">
      {/* Rail mobile / tablette */}
      <div className="lg:hidden w-full bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-2 overflow-x-auto no-print">
        <div className="flex items-center gap-1.5 min-w-max">
          {allItems.map((item) => {
            const isSelected = item.value === active;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => onChange(item.value)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold ring-1 ring-[#D9F19C]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Rail vertical desktop : toutes les vues accessibles en 1 clic */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-6 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] no-print">
        <nav className="space-y-4" aria-label="Navigation du module">
          {groups.map((group) => (
            <div key={group.title}>
              <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isSelected = item.value === active;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => onChange(item.value)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[var(--radius-sm)] text-xs transition-[background-color,color,transform] duration-120 ease-[var(--ease-out-ui)] active:scale-[0.985] cursor-pointer text-left ${
                        isSelected
                          ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {item.icon && (
                          <span
                            className={`shrink-0 transition-colors ${
                              isSelected ? 'text-[#65A30D]' : 'text-slate-400'
                            }`}
                          >
                            {item.icon}
                          </span>
                        )}
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] rounded-full tabular-nums ${
                            isSelected
                              ? 'bg-[#DCF29D] text-[#2F3E00]'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      {/* Zone de travail principale centrée */}
      <div className="min-w-0 flex-1 w-full space-y-5">
        {(activeItem?.subtitle || activeSubtitle) && (
          <div className="flex items-center justify-between px-4 py-2.5 rounded-[var(--radius-md)] bg-white/80 border border-[var(--border)]">
            <div className="flex items-center gap-2.5 min-w-0">
              {activeItem?.icon && <span className="text-[#65A30D] shrink-0">{activeItem.icon}</span>}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate">{activeItem?.label}</p>
                <p className="text-[11px] text-slate-500 truncate">{activeItem?.subtitle || activeSubtitle}</p>
              </div>
            </div>
          </div>
        )}
        <div className="w-full">{children}</div>
      </div>
    </div>
  );
}

export default ModuleSplitShell;
