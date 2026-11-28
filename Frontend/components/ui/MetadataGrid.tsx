import React from 'react';
import { cn } from '../../utils/cn';

export interface MetadataItem {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
}

interface MetadataGridProps {
  items: MetadataItem[];
  columns?: 2 | 3 | 4;
  className?: string;
}

const colClasses: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
};

/**
 * Grille structurée de métadonnées (label discret + petite icône au-dessus
 * de la valeur nette) remplaçant les blocs texte bruts.
 */
export const MetadataGrid: React.FC<MetadataGridProps> = ({
  items,
  columns = 4,
  className,
}) => {
  return (
    <dl className={cn('grid gap-x-5 gap-y-3.5', colClasses[columns], className)}>
      {items.map((item, idx) => (
        <div key={`${item.label}-${idx}`} className="min-w-0">
          <dt className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 truncate">
            {item.icon && <span className="shrink-0 text-slate-400">{item.icon}</span>}
            <span className="truncate">{item.label}</span>
          </dt>
          <dd className="text-[13px] font-semibold text-slate-800 mt-0.5 break-words">
            {item.value || '—'}
          </dd>
        </div>
      ))}
    </dl>
  );
};

interface DetailSplitLayoutProps {
  aside: React.ReactNode;
  main: React.ReactNode;
  className?: string;
}

/**
 * Disposition maître-détail ERP 12 colonnes (4 cols fiche synthèse à gauche,
 * 8 cols indicateurs & tableaux à droite).
 */
export const DetailSplitLayout: React.FC<DetailSplitLayoutProps> = ({
  aside,
  main,
  className,
}) => {
  return (
    <div
      className={cn(
        'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start',
        className,
      )}
    >
      <div className="lg:col-span-4 space-y-4 min-w-0">{aside}</div>
      <div className="lg:col-span-8 space-y-4 min-w-0">{main}</div>
    </div>
  );
};

export default MetadataGrid;
