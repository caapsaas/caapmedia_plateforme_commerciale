import React from 'react';
import { cn } from '../../utils/cn';

interface EntityCellProps {
  name: string;
  subtitle?: string | null;
  avatarUrl?: string | null;
  badge?: React.ReactNode;
  size?: 'sm' | 'md';
  className?: string;
}

const AVATAR_TONES = [
  'bg-indigo-50 text-indigo-700 border-indigo-100',
  'bg-emerald-50 text-emerald-700 border-emerald-100',
  'bg-sky-50 text-sky-700 border-sky-100',
  'bg-amber-50 text-amber-700 border-amber-100',
  'bg-violet-50 text-violet-700 border-violet-100',
  'bg-[#F4FCE3] text-[#4D6400] border-[#DCF29D]',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getToneIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash % AVATAR_TONES.length;
}

/**
 * Cellule entité riche : pastille initiales (ou photo) + libellé principal
 * + sous-libellé discret (rôle, e-mail, référence) sur deux lignes compactes.
 */
const EntityCell: React.FC<EntityCellProps> = ({
  name,
  subtitle,
  avatarUrl,
  badge,
  size = 'md',
  className,
}) => {
  const safeName = name?.trim() || '—';
  const toneCls = AVATAR_TONES[getToneIndex(safeName)];
  const dim = size === 'sm' ? 'w-7 h-7 text-[10px]' : 'w-8 h-8 text-[11px]';

  return (
    <div className={cn('flex items-center gap-2.5 min-w-0', className)}>
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={safeName}
          className={cn('rounded-full object-cover border border-[var(--border)] shrink-0', dim)}
        />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            'rounded-full border font-semibold flex items-center justify-center shrink-0',
            dim,
            toneCls,
          )}
        >
          {getInitials(safeName)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[13px] font-medium text-slate-900 truncate">
            {safeName}
          </span>
          {badge}
        </div>
        {subtitle && (
          <p className="text-[11px] text-slate-500 truncate leading-tight">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};

export default EntityCell;
