import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { cn } from '../../utils/cn';
import IconSwap from './IconSwap';

interface AsyncButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  onClick: () => Promise<unknown> | unknown;
  loading?: boolean;
  showSpinner?: boolean;
  /** Déclenche une brève pulsation et affiche l'icône de confirmation après réussite. */
  confirmOnSuccess?: boolean;
}

/**
 * Bouton protégé contre le double-clic via useAsyncAction, avec retour tactile
 * immédiat et pulsation brève après confirmation réussie.
 */
const AsyncButton: React.FC<AsyncButtonProps> = ({
  onClick,
  loading,
  showSpinner = true,
  confirmOnSuccess = false,
  disabled,
  children,
  className,
  ...rest
}) => {
  const { run, isRunning } = useAsyncAction(onClick);
  const [confirmed, setConfirmed] = useState(false);
  const busy = isRunning || !!loading;

  useEffect(() => {
    if (!confirmed) return;
    const id = window.setTimeout(() => setConfirmed(false), 1200);
    return () => window.clearTimeout(id);
  }, [confirmed]);

  const handleClick = async () => {
    const res = await run();
    if (confirmOnSuccess && res !== undefined) {
      setConfirmed(true);
    }
  };

  return (
    <button
      {...rest}
      disabled={disabled || busy}
      onClick={() => void handleClick()}
      className={cn(
        'active:scale-[0.97] transition-[transform,background-color,border-color,color,box-shadow] duration-120 ease-[var(--ease-out-ui)]',
        confirmed && 'animate-confirm-pulse',
        className,
      )}
    >
      {busy && showSpinner ? (
        <IconSwap
          activeKey="loading"
          icons={{
            loading: (
              <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
              </svg>
            ),
            done: <Check className="w-4 h-4" />,
          }}
        />
      ) : confirmed ? (
        <span className="inline-flex items-center gap-1.5">
          <Check className="w-4 h-4 shrink-0" />
          {children}
        </span>
      ) : (
        children
      )}
    </button>
  );
};

export default AsyncButton;
