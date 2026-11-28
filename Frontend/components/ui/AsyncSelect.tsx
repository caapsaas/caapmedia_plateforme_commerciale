import React, { useState, useRef, useEffect } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useInView } from 'react-intersection-observer';
import { Search, ChevronDown, Check, Loader2, X } from 'lucide-react';
import { PaginatedResponse } from '../../types/pagination.types';

export interface AsyncSelectProps<T> {
  queryKey: string;
  fetcher: (params: { page: number; limit: number; search?: string }) => Promise<PaginatedResponse<T>>;
  getOptionLabel: (option: T) => string;
  getOptionValue: (option: T) => string;
  value: string | undefined | null;
  onChange: (value: string | undefined, option?: T) => void;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  className?: string;
  limit?: number;
  error?: string;
  isClearable?: boolean;
  defaultOptions?: T[];
}

export function AsyncSelect<T>({
  queryKey,
  fetcher,
  getOptionLabel,
  getOptionValue,
  value,
  onChange,
  placeholder = 'Sélectionner...',
  label,
  disabled = false,
  className = '',
  limit = 10,
  error,
  isClearable = true,
  defaultOptions = [],
}: AsyncSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [selectedItem, setSelectedItem] = useState<T | null>(null);

  const { ref: inViewRef, inView } = useInView({
    rootMargin: '100px',
  });

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useInfiniteQuery({
    queryKey: [queryKey, debouncedSearch],
    queryFn: ({ pageParam }) => fetcher({ page: pageParam as number, limit, search: debouncedSearch }),
    getNextPageParam: (lastPage) => (lastPage.meta.hasNextPage ? lastPage.meta.page + 1 : undefined),
    initialPageParam: 1,
    enabled: isOpen || debouncedSearch !== '',
  });

  useEffect(() => {
    if (inView && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [inView, hasNextPage, isFetchingNextPage, fetchNextPage]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const allOptions = data?.pages.flatMap((page) => page?.data || []) || [];
  const combinedOptions = [...defaultOptions, ...allOptions];

  useEffect(() => {
    if (value) {
      const foundItem = combinedOptions.find((opt) => getOptionValue(opt) === value);
      if (foundItem) {
        setSelectedItem(foundItem);
      }
    } else {
      setSelectedItem(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, allOptions, defaultOptions]);

  const handleSelect = (option: T) => {
    setSelectedItem(option);
    onChange(getOptionValue(option), option);
    setIsOpen(false);
    setSearchTerm('');
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedItem(null);
    onChange(undefined);
  };

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {label && <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>}

      <div
        className={`relative w-full bg-white border ${error ? 'border-red-500' : 'border-[var(--border-strong)]'} rounded-[var(--radius-sm)] shadow-2xs min-h-[36px] flex items-center justify-between cursor-pointer focus-within:ring-2 focus-within:ring-[#c6e911]/50 focus-within:border-slate-400 transition-colors ${disabled ? 'bg-slate-50 cursor-not-allowed opacity-70' : 'hover:border-slate-400'}`}
        onClick={() => {
          if (!disabled) {
            setIsOpen(!isOpen);
            if (!isOpen) {
              setTimeout(() => inputRef.current?.focus(), 100);
            }
          }
        }}
      >
        <div className="flex-1 px-3 py-1.5 flex items-center overflow-hidden">
          {selectedItem ? (
            <span className="truncate text-slate-800 text-sm font-medium">{getOptionLabel(selectedItem)}</span>
          ) : (
            <span className="text-slate-400 text-sm">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center px-2 space-x-1">
          {isClearable && selectedItem && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <ChevronDown className={`w-4 h-4 text-slate-400 pointer-events-none transition-transform duration-150 ${isOpen ? 'rotate-180 text-slate-700' : ''}`} />
        </div>
      </div>

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

      {isOpen && (
        <div className="absolute z-50 mt-1.5 w-full bg-white shadow-[0_12px_32px_-8px_rgba(15,23,42,0.16)] max-h-64 rounded-[var(--radius-md)] border border-[var(--border)] overflow-hidden text-xs animate-modal-in">
          <div className="p-2 sticky top-0 bg-slate-50/80 z-10 border-b border-[var(--border)]">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                <Search className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <input
                ref={inputRef}
                type="text"
                className="block w-full h-8 pl-8 pr-3 border border-[var(--border-strong)] rounded-[var(--radius-sm)] bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                placeholder="Rechercher..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          </div>

          <ul className="max-h-48 overflow-y-auto p-1.5 space-y-0.5">
            {isLoading ? (
              <li className="px-4 py-6 flex justify-center items-center text-slate-500 space-x-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#65A30D]" />
                <span>Chargement...</span>
              </li>
            ) : allOptions.length === 0 ? (
              <li className="px-4 py-4 text-center text-slate-400">Aucun résultat trouvé.</li>
            ) : (
              <>
                {allOptions.map((option, index) => {
                  const isSelected = selectedItem ? getOptionValue(selectedItem) === getOptionValue(option) : false;
                  return (
                    <li
                      key={`${getOptionValue(option)}-${index}`}
                      className={`cursor-pointer select-none relative py-2 pl-2.5 pr-8 rounded-[var(--radius-sm)] transition-colors ${isSelected ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold' : 'text-slate-700 hover:bg-slate-50'}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelect(option);
                      }}
                    >
                      <span className="block truncate">
                        {getOptionLabel(option)}
                      </span>
                      {isSelected && (
                        <span className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-[#65A30D]">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      )}
                    </li>
                  );
                })}

                {hasNextPage && (
                  <li ref={inViewRef} className="px-4 py-4 flex justify-center items-center text-xs text-slate-500">
                    {isFetchingNextPage || isLoading ? (
                      <div className="flex items-center space-x-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#65A30D]" />
                        <span>Chargement de la suite...</span>
                      </div>
                    ) : (
                      <span>Faites défiler pour voir plus</span>
                    )}
                  </li>
                )}
              </>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

export default AsyncSelect;
