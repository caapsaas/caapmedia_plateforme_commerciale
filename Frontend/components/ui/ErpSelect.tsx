import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface ErpSelectOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  badge?: string;
  disabled?: boolean;
}

export interface ErpSelectProps<T extends string | number = string> {
  value: T | '';
  onChange: (value: T) => void;
  options: ErpSelectOption<T>[];
  placeholder?: string;
  ariaLabel?: string;
  label?: string;
  required?: boolean;
  error?: string;
  helperText?: string;
  disabled?: boolean;
  searchable?: boolean;
  clearable?: boolean;
  leadingIcon?: React.ReactNode;
  size?: 'sm' | 'md';
  variant?: 'default' | 'subtle';
  className?: string;
  triggerClassName?: string;
  emptyLabel?: string;
  searchPlaceholder?: string;
}

/**
 * Sélecteur déroulant ERP esthétique sans `<select>` natif :
 * - déclencheur épuré avec bordure hairline et focus doux,
 * - menu Portal positionné dynamiquement (aucun clipping dans overflow-hidden),
 * - recherche intégrée, pastilles/icônes et navigation clavier.
 */
export function ErpSelect<T extends string | number = string>({
  value,
  onChange,
  options,
  placeholder = 'Sélectionner...',
  ariaLabel,
  label,
  required,
  error,
  helperText,
  disabled = false,
  searchable,
  clearable = false,
  leadingIcon,
  size = 'md',
  variant = 'default',
  className = '',
  triggerClassName = '',
  emptyLabel = 'Aucun résultat',
  searchPlaceholder = 'Rechercher...',
}: ErpSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    origin: string;
  }>({
    top: 0,
    left: 0,
    width: 220,
    maxHeight: 260,
    origin: 'top left',
  });

  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const shouldSearch = searchable ?? options.length > 6;

  const selectedOption = useMemo(
    () => options.find((opt) => String(opt.value) === String(value)) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return options;
    return options.filter(
      (opt) =>
        opt.label.toLocaleLowerCase().includes(term) ||
        (opt.description && opt.description.toLocaleLowerCase().includes(term)),
    );
  }, [options, query]);

  const updateMenuPosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const width = Math.max(rect.width, 200);
    const left = Math.min(Math.max(8, rect.left), Math.max(8, viewportW - width - 8));
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const preferTop = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.min(280, Math.max(150, preferTop ? spaceAbove : spaceBelow));
    const top = preferTop ? Math.max(8, rect.top - maxHeight - 6) : rect.bottom + 6;
    setMenuStyle({
      top,
      left,
      width,
      maxHeight,
      origin: preferTop ? 'bottom left' : 'top left',
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    const idx = filteredOptions.findIndex((opt) => String(opt.value) === String(value));
    setHighlightedIndex(idx >= 0 ? idx : 0);

    if (shouldSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }

    const handleReposition = () => updateMenuPosition();
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setIsOpen(false);
        setQuery('');
      }
    };

    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, shouldSearch]);

  const handleSelect = (option: ErpSelectOption<T>) => {
    if (option.disabled) return;
    onChange(option.value);
    setIsOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!isOpen && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown')) {
      e.preventDefault();
      setIsOpen(true);
      return;
    }
    if (!isOpen) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setQuery('');
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.min(filteredOptions.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = filteredOptions[highlightedIndex];
      if (chosen) handleSelect(chosen);
    }
  };

  const heightCls = size === 'sm' ? 'h-9 px-2.5 text-xs' : 'h-9 px-3 text-sm';
  const variantCls =
    variant === 'subtle'
      ? 'bg-slate-50/90 border-[var(--border)] hover:bg-slate-100/80'
      : 'bg-white border-[var(--border-strong)] hover:border-slate-400 shadow-2xs';

  return (
    <div ref={wrapperRef} className={`relative ${className}`} onKeyDown={handleKeyDown}>
      {label && (
        <label className="block text-xs font-semibold text-slate-600 mb-1.5">
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
      )}

      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-label={ariaLabel || label || placeholder}
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border transition-[border-color,box-shadow,background-color] duration-120 ease-[var(--ease-out-ui)] text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50 focus:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed ${heightCls} ${
          error ? 'border-red-500 focus:ring-red-500/20' : variantCls
        } ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {(selectedOption?.icon ?? leadingIcon) && (
            <span className="shrink-0 text-slate-400">{selectedOption?.icon ?? leadingIcon}</span>
          )}
          <span
            className={`truncate ${
              selectedOption ? 'font-medium text-slate-800' : 'text-slate-400 font-normal'
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {clearable && selectedOption && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Effacer"
              onClick={(e) => {
                e.stopPropagation();
                onChange('' as T);
              }}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${
              isOpen ? 'rotate-180 text-slate-700' : ''
            }`}
          />
        </span>
      </button>

      {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
      {helperText && !error && <p className="text-slate-500 text-xs mt-1">{helperText}</p>}

      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            style={{
              top: `${menuStyle.top}px`,
              left: `${menuStyle.left}px`,
              width: `${menuStyle.width}px`,
              transformOrigin: menuStyle.origin,
            }}
            className="fixed z-[9999] bg-white rounded-[var(--radius-md)] border border-[var(--border)] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.16)] overflow-hidden animate-popover-in"
          >
            {shouldSearch && (
              <div className="p-2 border-b border-[var(--border)] bg-slate-50/70">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
                    placeholder={searchPlaceholder}
                    className="w-full h-8 pl-8 pr-2.5 text-xs rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                  />
                </div>
              </div>
            )}

            <div className="overflow-y-auto p-1.5 space-y-0.5" style={{ maxHeight: `${menuStyle.maxHeight}px` }}>
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-slate-400">{emptyLabel}</div>
              ) : (
                filteredOptions.map((option, idx) => {
                  const isSelected = String(option.value) === String(value);
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={String(option.value)}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={option.disabled}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelect(option)}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[var(--radius-sm)] text-left text-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isSelected
                          ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold'
                          : isHighlighted
                            ? 'bg-slate-100 text-slate-900'
                            : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0 flex-1">
                        {option.icon && <span className="shrink-0 text-slate-500">{option.icon}</span>}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{option.label}</span>
                          {option.description && (
                            <span className="block text-[11px] text-slate-400 font-normal truncate">
                              {option.description}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {option.badge && (
                          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded-full bg-slate-100 text-slate-600">
                            {option.badge}
                          </span>
                        )}
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#65A30D]" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export default ErpSelect;
