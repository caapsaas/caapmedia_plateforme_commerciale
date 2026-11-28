import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';

// Port fidele de Frontend_GMO/components/Dropdown.tsx (gmo-plateforme-commerciale-241025),
// seule la couleur d'accent change (#c6e911 au lieu de #F7941F - identite CaapMedia).

interface SidebarDropdownItem {
  to: string;
  label: React.ReactNode;
  icon: React.ReactNode;
  exact?: boolean;
}

interface SidebarDropdownProps {
  title: string;
  icon: React.ReactNode;
  items: SidebarDropdownItem[];
  isCollapsed: boolean;
  currentPath: string;
  onItemClick?: () => void;
}

const SidebarDropdown: React.FC<SidebarDropdownProps> = ({
  title,
  icon,
  items,
  isCollapsed,
  currentPath,
  onItemClick,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Le routeur TanStack normalise les URLs sans slash final par defaut
  // (trailingSlash: 'never', jamais configure explicitement dans router.tsx)
  // - currentPath vaut donc '/dashboard', jamais '/dashboard/', meme si
  // item.to (utilise pour la navigation) garde le slash.
  const isItemActive = (item: SidebarDropdownItem) =>
    item.to === '/dashboard/' ? currentPath === '/dashboard'
      : item.exact ? currentPath === item.to
      : currentPath === item.to || currentPath.startsWith(`${item.to}/`);
  const hasActiveItem = items.some(isItemActive);

  useEffect(() => {
    if (hasActiveItem && !isCollapsed) {
      setIsOpen(true);
    }
  }, [hasActiveItem, isCollapsed]);

  const handleClick = () => {
    if (isCollapsed && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setMenuPosition({ top: rect.top, left: rect.right + 8 });
    }
    setIsOpen((v) => !v);
  };

  // Fermer le menu si on clique ailleurs
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current && !buttonRef.current.contains(target)) {
        const menuElement = document.querySelector('[data-sidebar-dropdown-menu="true"]');
        if (menuElement && !menuElement.contains(target)) {
          setIsOpen(false);
        } else if (!menuElement) {
          setIsOpen(false);
        }
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleItemClick = () => {
    onItemClick?.();
  };

  return (
    <div className="relative">
      {isCollapsed ? (
        <button
          ref={buttonRef}
          onClick={handleClick}
          title={title}
          className={`w-full flex items-center justify-center py-2.5 rounded-[var(--radius-sm)] transition-colors duration-150 cursor-pointer ${
            hasActiveItem || isOpen
              ? 'bg-[#F4FCE3] text-[#2F3E00]'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100/80'
          }`}
        >
          <span className={`transition-colors duration-150 ${hasActiveItem || isOpen ? 'text-[#65A30D]' : 'text-slate-400'}`}>
            {icon}
          </span>
        </button>
      ) : (
        <div className="relative group">
          <button
            onClick={handleClick}
            className={`w-full flex items-center gap-2.5 py-2 rounded-[var(--radius-sm)] transition-colors duration-150 px-3 justify-between cursor-pointer ${
              hasActiveItem
                ? 'text-slate-900 bg-slate-50/90 font-semibold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className={`shrink-0 transition-colors duration-150 ${hasActiveItem ? 'text-[#65A30D]' : 'text-slate-400 group-hover:text-slate-600'}`}>
                {icon}
              </span>
              <span className="text-[12.5px] tracking-[0.01em] text-left leading-snug truncate">{title}</span>
            </div>
            <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180 text-slate-600' : 'text-slate-400'}`} />
          </button>
        </div>
      )}

      {/* Sous-navigation avec filet vertical discret (VANTUS / Softcount) */}
      {isOpen && !isCollapsed && (
        <div className="mt-1 ml-5 pl-2.5 border-l border-[var(--border)] space-y-0.5">
          {items.map((item) => {
            const isActive = isItemActive(item);
            return (
              <div key={item.to} className="relative group">
                <Link
                  to={item.to}
                  activeOptions={{ exact: item.exact }}
                  onClick={handleItemClick}
                  className={`w-full flex items-center gap-2.5 py-1.5 px-2.5 rounded-[var(--radius-sm)] transition-colors duration-150 ${
                    isActive
                      ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span className={`shrink-0 transition-colors duration-150 [&>svg]:h-4 [&>svg]:w-4 ${isActive ? 'text-[#65A30D]' : 'text-slate-400 group-hover:text-slate-600'}`}>
                    {item.icon}
                  </span>
                  <span className="text-[12px] whitespace-nowrap truncate">{item.label}</span>
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* Menu contextuel via Portal (sidebar repliée) */}
      {isOpen && isCollapsed && createPortal(
        <div
          data-sidebar-dropdown-menu="true"
          className="fixed w-60 bg-white text-slate-800 rounded-[var(--radius-md)] shadow-[0_12px_32px_-8px_rgba(15,23,42,0.16)] z-[9999] border border-[var(--border)] overflow-hidden animate-modal-in"
          style={{ top: `${menuPosition.top}px`, left: `${menuPosition.left}px` }}
        >
          <div className="px-3 py-2 border-b border-[var(--border)] bg-slate-50/70">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">{title}</span>
          </div>
          <div className="p-1.5 space-y-0.5">
            {items.map((item) => {
              const isActive = isItemActive(item);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  activeOptions={{ exact: item.exact }}
                  onClick={() => { setIsOpen(false); handleItemClick(); }}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-sm)] transition-colors duration-150 ${
                    isActive ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className={`shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${isActive ? 'text-[#65A30D]' : 'text-slate-400'}`}>
                    {item.icon}
                  </span>
                  <span className="text-xs whitespace-nowrap truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default SidebarDropdown;
