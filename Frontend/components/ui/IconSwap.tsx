import React from 'react';
import { cn } from '../../utils/cn';

export interface IconSwapProps {
  /** Identifiant actif — déclenche le fondu flouté entre deux états d'icône. */
  activeKey: string;
  icons: Record<string, React.ReactNode>;
  className?: string;
}

/**
 * Transitions entre deux icônes (ex: Copier → Validé, Masquer → Afficher)
 * par superposition et léger flou (blur 2.5px) sans décalage de mise en page.
 */
const IconSwap: React.FC<IconSwapProps> = ({ activeKey, icons, className }) => {
  const entries = Object.entries(icons);

  return (
    <span
      aria-hidden="true"
      className={cn('relative inline-grid place-items-center shrink-0', className)}
    >
      {entries.map(([key, node]) => {
        const isActive = key === activeKey;
        return (
          <span
            key={key}
            data-active={isActive ? 'true' : 'false'}
            className="col-start-1 row-start-1 inline-flex items-center justify-center erp-icon-swap-layer"
          >
            {node}
          </span>
        );
      })}
    </span>
  );
};

export default IconSwap;
