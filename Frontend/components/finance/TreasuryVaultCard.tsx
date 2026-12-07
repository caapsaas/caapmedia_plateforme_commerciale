import React from 'react';
import { Banknote, Coins, Eye, Landmark, ShieldCheck, Vault, Wallet } from 'lucide-react';
import { AccountType, TreasuryAccount } from '../../types';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';

const ACCOUNT_THEME: Record<
  AccountType,
  {
    icon: React.ReactNode;
    accentBar: string;
    badgeBg: string;
    iconBox: string;
    dotColor: string;
    labelFallback: string;
  }
> = {
  [AccountType.BANQUE]: {
    icon: <Landmark className="h-4 w-4" />,
    accentBar: 'from-sky-500 to-indigo-500',
    badgeBg: 'bg-sky-50 text-sky-700 border-sky-200',
    iconBox: 'bg-sky-50 text-sky-600 border-sky-100',
    dotColor: 'text-emerald-500',
    labelFallback: 'Banque',
  },
  [AccountType.SAFE]: {
    icon: <Vault className="h-4 w-4" />,
    accentBar: 'from-amber-400 to-orange-500',
    badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
    iconBox: 'bg-amber-50 text-amber-600 border-amber-100',
    dotColor: 'text-emerald-500',
    labelFallback: 'Coffre-fort',
  },
  [AccountType.CASH_REGISTER]: {
    icon: <Wallet className="h-4 w-4" />,
    accentBar: 'from-emerald-500 to-teal-500',
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    iconBox: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    dotColor: 'text-emerald-500',
    labelFallback: 'Caisse',
  },
  [AccountType.EXPENSE_BOX]: {
    icon: <Coins className="h-4 w-4" />,
    accentBar: 'from-[#84CC16] to-emerald-500',
    badgeBg: 'bg-[#F4FCE3] text-[#3F5300] border-[#D9F19C]',
    iconBox: 'bg-[#F4FCE3] text-[#4D6100] border-[#DCF29D]',
    dotColor: 'text-emerald-500',
    labelFallback: 'Caisse dépenses',
  },
  [AccountType.COMPTE_PREFINANCEMENT]: {
    icon: <ShieldCheck className="h-4 w-4" />,
    accentBar: 'from-amber-500 to-lime-500',
    badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
    iconBox: 'bg-amber-50 text-amber-700 border-amber-100',
    dotColor: 'text-emerald-500',
    labelFallback: 'Préfinancement',
  },
};

export interface TreasuryVaultCardProps {
  account: TreasuryAccount;
  typeLabel?: string;
  formattedBalance: string;
  subsidiaryLabel?: string;
  onInspect?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

/**
 * Carte coffre/trésorerie signature :
 * - reflet lumineux animé discret au survol,
 * - pastille d'état en direct (pulse),
 * - identification immédiate par type (Banque, Coffre, Caisse, Préfinancement),
 * - solde net tabulaire et actions directes.
 */
const TreasuryVaultCard: React.FC<TreasuryVaultCardProps> = ({
  account,
  typeLabel,
  formattedBalance,
  subsidiaryLabel,
  onInspect,
  onEdit,
  onDelete,
}) => {
  const theme = ACCOUNT_THEME[account.accountType] ?? ACCOUNT_THEME[AccountType.BANQUE];
  const isNegative = account.balance < 0;

  return (
    <div
      onClick={onInspect}
      role={onInspect ? 'button' : undefined}
      tabIndex={onInspect ? 0 : undefined}
      onKeyDown={
        onInspect
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onInspect();
              }
            }
          : undefined
      }
      className={`erp-vault-card group bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 hover:shadow-md transition-[border-color,box-shadow,transform] duration-150 flex flex-col justify-between ${
        onInspect ? 'cursor-pointer' : ''
      }`}
    >
      {/* Filet supérieur identitaire */}
      <div className={`h-1 w-full bg-gradient-to-r ${theme.accentBar}`} />

      <div className="p-4 sm:p-5 space-y-4">
        {/* En-tête : icône métier + nom + statut live */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`h-9 w-9 rounded-[var(--radius-md)] border flex items-center justify-center shrink-0 ${theme.iconBox}`}>
              {theme.icon}
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-slate-900 truncate" title={account.accountName}>
                {account.accountName}
              </h4>
              <p className="text-[11px] text-slate-400 truncate">
                {account.bank?.name || subsidiaryLabel || typeLabel || theme.labelFallback}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${theme.badgeBg}`}
          >
            <span className={`erp-live-dot h-1.5 w-1.5 rounded-full bg-current ${theme.dotColor}`} />
            <span>Actif</span>
          </span>
        </div>

        {/* Solde mis en majesté */}
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Solde disponible
          </p>
          <p
            className={`text-xl font-bold tabular-nums tracking-tight mt-0.5 ${
              isNegative ? 'text-rose-600' : 'text-slate-900'
            }`}
          >
            {formattedBalance}
          </p>
        </div>

        {/* Pied de carte : code comptable / numéro + actions */}
        <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            {account.accountCode && (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                {account.accountCode}
              </span>
            )}
            {account.accountNumber && (
              <span className="text-[11px] font-mono text-slate-400 truncate max-w-[125px]">
                {account.accountNumber}
              </span>
            )}
            {!account.accountCode && !account.accountNumber && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                <Banknote className="h-3 w-3" />
                {account.currency || 'XAF'}
              </span>
            )}
          </div>

          <div
            className="flex items-center gap-1 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {onInspect && (
              <button
                type="button"
                onClick={onInspect}
                className="p-1.5 rounded-[var(--radius-sm)] text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Historique & mouvements"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="p-1.5 rounded-[var(--radius-sm)] text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Modifier"
              >
                <IconEdit className="h-3.5 w-3.5" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="p-1.5 rounded-[var(--radius-sm)] text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                title="Supprimer"
              >
                <IconDelete className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TreasuryVaultCard;
