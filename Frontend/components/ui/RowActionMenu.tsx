import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface RowActionItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

const MENU_WIDTH = 208;
const ITEM_HEIGHT = 32;
const MENU_GAP = 4;

interface RowActionMenuProps {
  items: RowActionItem[];
  label?: string;
  className?: string;
}

/**
 * Menu d'actions contextuel (⋮) pour garder les lignes de tableaux épurées
 * même lorsqu'une entité propose 3 à 6 actions.
 */
const RowActionMenu: React.FC<RowActionMenuProps> = ({
  items,
  label = 'Actions',
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, origin: 'top right' });
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    // La position est fixe : le menu se ferme dès que son bouton bouge.
    const close = () => setOpen(false);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div ref={rootRef} className={cn('relative inline-block text-left', className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          const height = items.length * ITEM_HEIGHT + ITEM_HEIGHT / 2;
          const fitsBelow = rect.bottom + MENU_GAP + height <= window.innerHeight;
          setPosition({
            top: fitsBelow
              ? rect.bottom + MENU_GAP
              : Math.max(MENU_GAP, rect.top - MENU_GAP - height),
            left: Math.max(MENU_GAP, rect.right - MENU_WIDTH),
            origin: fitsBelow ? 'top right' : 'bottom right',
          });
          setOpen((v) => !v);
        }}
        className="h-9 w-9 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-slate-500 hover:text-slate-800 hover:bg-slate-100 active:scale-[0.96] transition-[background-color,color,transform] duration-120 ease-[var(--ease-out-ui)] cursor-pointer"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={{ top: position.top, left: position.left, width: MENU_WIDTH, transformOrigin: position.origin }}
          onClick={(e) => e.stopPropagation()}
          className="fixed bg-white rounded-[var(--radius-md)] border border-[var(--border)] shadow-md py-1 z-50 animate-popover-in"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                item.danger
                  ? 'text-rose-600 hover:bg-rose-50'
                  : 'text-slate-700 hover:bg-slate-50',
              )}
            >
              {item.icon && <span className="shrink-0 w-3.5 h-3.5">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
};

export default RowActionMenu;
