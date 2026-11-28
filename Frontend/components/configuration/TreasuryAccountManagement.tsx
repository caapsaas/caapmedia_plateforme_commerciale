import React, { useState, useEffect, useMemo } from 'react';
import { Building2, Coins, LayoutGrid, List, Plus, Search, Vault, Wallet } from 'lucide-react';
import { usePopup } from '../../context/PopupContext';
import { TreasuryAccount, Subsidiary, UserRole, AccountType } from '../../types/models';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import TreasuryAccountFormModal from './TreasuryAccountFormModal';
import EmptyState from '../ui/EmptyState';
import {
  getTreasuryAccounts,
  createTreasuryAccount,
  updateTreasuryAccount,
  deleteTreasuryAccount,
  TreasuryAccountCreationData,
  TreasuryAccountUpdateData,
} from '../../services/apiFinance/apiTreasury';
import { getSubsidiaries } from '../../services/apiCommon/apiSubsidiaries';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import { ErpKpiCard, ErpSelect, SegmentedProgressBar } from '../ui';
import TreasuryVaultCard from '../finance/TreasuryVaultCard';

interface TreasuryAccountManagementProps {
  subsidiary: Subsidiary;
}

const TreasuryAccountManagement: React.FC<TreasuryAccountManagementProps> = ({ subsidiary }) => {
  const { t } = useI18n();
  const { confirmAction } = usePopup();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<TreasuryAccount | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<AccountType | ''>('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [subsidiaryFilter, setSubsidiaryFilter] = useState<string>('');

  const isSuperAdmin =
    user?.userRole === UserRole.SUPER_ADMIN ||
    user?.additionalRoles?.includes(UserRole.SUPER_ADMIN) === true;

  const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
    queryKey: ['subsidiaries-list'],
    queryFn: getSubsidiaries,
    enabled: isSuperAdmin,
  });

  const canManage = isSuperAdmin || (user?.activeRole ?? user?.userRole) === UserRole.ADMIN;

  useEffect(() => {
    loadAccounts();
  }, [subsidiary.id, subsidiaryFilter]);

  const loadAccounts = async () => {
    try {
      setLoading(true);
      const targetSubsidiaryId = isSuperAdmin ? subsidiaryFilter || undefined : subsidiary.id;
      const accountsData = await getTreasuryAccounts(targetSubsidiaryId);
      setAccounts(accountsData);
    } catch {
      toast('error', t('treasuryAccounts.error.loading'));
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (amount: number, currency = 'XAF') => {
    const resolved = currency === 'XAF' || currency === 'XOF' ? 'XAF' : currency || 'XAF';
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: resolved,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const filteredAccounts = useMemo(
    () =>
      accounts.filter((account) => {
        if (typeFilter && account.accountType !== typeFilter) return false;
        const term = search.trim().toLocaleLowerCase();
        if (!term) return true;
        return [
          account.accountName,
          account.accountCode,
          account.accountType,
          account.currency,
          account.subsidiary?.subsidiaryName,
        ].some((value) => String(value ?? '').toLocaleLowerCase().includes(term));
      }),
    [accounts, search, typeFilter],
  );

  const { pageItems: pageAccounts, meta: accountsMeta, setPage } = useClientPagination(filteredAccounts, 9);

  const handleCreate = () => {
    setEditingAccount(null);
    setShowModal(true);
  };

  const handleEdit = (account: TreasuryAccount) => {
    setEditingAccount(account);
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    const account = accounts.find((acc) => acc.id === id);

    if (account && account.balance !== 0) {
      const confirmMessage = t('treasuryAccounts.confirm.deleteWithBalance', {
        accountName: account.accountName,
        balance: formatCurrency(account.balance, account.currency),
      });
      if (!(await confirmAction(confirmMessage, { isDangerous: true }))) return;
    } else if (!(await confirmAction(t('treasuryAccounts.confirm.delete'), { isDangerous: true }))) {
      return;
    }

    try {
      await deleteTreasuryAccount(id);
      setAccounts(accounts.filter((acc) => acc.id !== id));
      toast('success', t('treasuryAccounts.success.deleted'));
    } catch (error: any) {
      if (error?.message?.includes('existing transactions')) {
        toast('error', t('treasuryAccounts.error.deleteWithTransactions'));
      } else {
        toast('error', t('treasuryAccounts.error.delete'));
      }
    }
  };

  const handleModalClose = () => {
    setShowModal(false);
    setEditingAccount(null);
  };

  const handleAccountSaved = async (accountData: TreasuryAccount) => {
    try {
      if (editingAccount) {
        const updateData: TreasuryAccountUpdateData = {
          accountName: accountData.accountName,
          cashierId: accountData.cashierId,
          accountCode: accountData.accountCode,
          accountNumber: accountData.accountNumber,
        };
        const updatedAccount = await updateTreasuryAccount(editingAccount.id, updateData);
        setAccounts(accounts.map((acc) => (acc.id === updatedAccount.id ? updatedAccount : acc)));
        toast('success', t('treasuryAccounts.success.updated'));
      } else {
        const createData: TreasuryAccountCreationData = {
          accountName: accountData.accountName,
          initialBalance: accountData.balance,
          currency: accountData.currency,
          accountType: accountData.accountType,
          cashierId: accountData.cashierId,
          accountCode: accountData.accountCode,
          accountNumber: accountData.accountNumber,
          bankId: accountData.bankId,
          subsidiaryId: accountData.subsidiaryId,
        };
        const newAccount = await createTreasuryAccount(createData);
        queryClient.invalidateQueries({ queryKey: ['treasuryAccounts'] });
        queryClient.invalidateQueries({ queryKey: ['financialTransactions'] });
        if (newAccount.subsidiaryId === subsidiary.id) {
          setAccounts([...accounts, newAccount]);
        } else {
          await loadAccounts();
        }
        toast('success', t('treasuryAccounts.success.created'));
      }
      handleModalClose();
    } catch (error: any) {
      const serverMessage = error?.response?.data?.message;
      const message = Array.isArray(serverMessage)
        ? serverMessage.map((item) => String(item).replace(/^initialBalance\s*:/i, 'Solde initial :')).join('\n')
        : typeof serverMessage === 'string'
          ? serverMessage
          : error?.message;
      toast('error', message || t(editingAccount ? 'treasuryAccounts.error.update' : 'treasuryAccounts.error.create'));
    }
  };

  const totalBalance = accounts.reduce((sum, acc) => sum + Number(acc.balance || 0), 0);
  const bankTotal = accounts
    .filter((a) => a.accountType === AccountType.BANQUE)
    .reduce((sum, a) => sum + Math.max(0, Number(a.balance || 0)), 0);
  const safeTotal = accounts
    .filter((a) => a.accountType === AccountType.SAFE)
    .reduce((sum, a) => sum + Math.max(0, Number(a.balance || 0)), 0);
  const cashTotal = accounts
    .filter((a) => a.accountType === AccountType.CASH_REGISTER || a.accountType === AccountType.EXPENSE_BOX)
    .reduce((sum, a) => sum + Math.max(0, Number(a.balance || 0)), 0);

  if (!canManage) {
    return (
      <div className="p-6 text-center bg-amber-50 border border-amber-200 rounded-[var(--radius-lg)]">
        <h3 className="text-sm font-semibold text-amber-800">{t('common.accessDenied')}</h3>
        <p className="text-xs text-amber-700 mt-1">{t('treasuryAccounts.accessDenied')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPIs + Barre de liquidité répartie */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ErpKpiCard
          label={t('treasuryAccounts.stats.totalAccounts')}
          value={accounts.length}
          tone="indigo"
          icon={<Vault className="h-4 w-4" />}
          hint="Comptes configurés"
        />
        <ErpKpiCard
          label={t('treasuryAccounts.stats.totalBalance')}
          value={formatCurrency(totalBalance, accounts[0]?.currency || 'XAF')}
          tone="emerald"
          icon={<Wallet className="h-4 w-4" />}
          hint="Encours cumulé"
        />
        <ErpKpiCard
          label={t('treasuryAccounts.stats.averageBalance')}
          value={formatCurrency(accounts.length > 0 ? totalBalance / accounts.length : 0, accounts[0]?.currency || 'XAF')}
          tone="sky"
          icon={<Coins className="h-4 w-4" />}
          hint="Moyenne par compte"
        />
      </div>

      {accounts.length > 0 && (
        <SegmentedProgressBar
          title="Répartition des liquidités par nature de compte"
          totalLabel="Encours positif"
          totalValue={formatCurrency(bankTotal + safeTotal + cashTotal)}
          segments={[
            {
              key: 'bank',
              label: 'Banques',
              value: bankTotal,
              formattedValue: formatCurrency(bankTotal),
              barClass: 'bg-sky-500',
              dotClass: 'bg-sky-500',
            },
            {
              key: 'safe',
              label: 'Coffres',
              value: safeTotal,
              formattedValue: formatCurrency(safeTotal),
              barClass: 'bg-amber-400',
              dotClass: 'bg-amber-400',
            },
            {
              key: 'cash',
              label: 'Caisses & dépenses',
              value: cashTotal,
              formattedValue: formatCurrency(cashTotal),
              barClass: 'bg-emerald-500',
              dotClass: 'bg-emerald-500',
            },
          ]}
        />
      )}

      {/* Barre d'outils */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {([
            ['', 'Tous'],
            [AccountType.BANQUE, 'Banques'],
            [AccountType.SAFE, 'Coffres'],
            [AccountType.CASH_REGISTER, 'Caisses'],
            [AccountType.EXPENSE_BOX, 'Menues dépenses'],
            [AccountType.COMPTE_PREFINANCEMENT, 'Préfinancement'],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTypeFilter(val)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                typeFilter === val
                  ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold ring-1 ring-[#D9F19C]'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
              className="h-8 pl-8 pr-3 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-slate-50/60 focus:bg-white text-xs w-44"
            />
          </div>

          {isSuperAdmin && subsidiaries.length > 0 && (
            <ErpSelect
              ariaLabel="Filtrer par filiale"
              value={subsidiaryFilter}
              onChange={setSubsidiaryFilter}
              size="sm"
              leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
              options={[
                { value: '', label: 'Toutes les filiales' },
                ...subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName })),
              ]}
              className="min-w-[175px]"
            />
          )}

          <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border)] p-0.5 bg-slate-50">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-label="Vue coffres"
              className={`p-1.5 rounded-[var(--radius-sm)] cursor-pointer ${
                viewMode === 'cards' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-400'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Vue tableau"
              className={`p-1.5 rounded-[var(--radius-sm)] cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-400'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleCreate}
            className="h-8 inline-flex items-center gap-1.5 px-3 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('treasuryAccounts.actions.create')}</span>
          </button>
        </div>
      </div>

      {/* Vue Cartes Vault ou Tableau */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-44 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] animate-pulse" />
          ))}
        </div>
      ) : filteredAccounts.length === 0 ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)]">
          <EmptyState icon="finance" title={t('treasuryAccounts.noData')} />
        </div>
      ) : viewMode === 'cards' ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pageAccounts.map((account) => (
              <TreasuryVaultCard
                key={account.id}
                account={account}
                typeLabel={t(`treasuryAccounts.accountTypes.${account.accountType}`)}
                formattedBalance={formatCurrency(account.balance, account.currency)}
                subsidiaryLabel={isSuperAdmin ? account.subsidiary?.subsidiaryName || 'Siège / Global' : undefined}
                onEdit={() => handleEdit(account)}
                onDelete={() => handleDelete(account.id)}
              />
            ))}
          </div>
          <Pagination meta={accountsMeta} onPageChange={setPage} />
        </>
      ) : (
        <div className="bg-white border border-[var(--border)] rounded-[var(--radius-lg)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--border)] text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide">
                <tr>
                  <th className="px-5 py-3 text-left font-semibold">{t('treasuryAccounts.table.accountName')}</th>
                  {isSuperAdmin && <th className="px-5 py-3 text-left font-semibold">Filiale</th>}
                  <th className="px-5 py-3 text-left font-semibold">{t('treasuryAccounts.table.type')}</th>
                  <th className="px-5 py-3 text-right font-semibold">{t('treasuryAccounts.table.balance')}</th>
                  <th className="px-5 py-3 text-left font-semibold">{t('treasuryAccounts.table.accountCode')}</th>
                  <th className="px-5 py-3 text-right font-semibold">{t('treasuryAccounts.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pageAccounts.map((account) => (
                  <tr key={account.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-slate-900">
                      {account.accountName}
                      {account.bank && <span className="block text-[11px] font-normal text-slate-400">{account.bank.name}</span>}
                    </td>
                    {isSuperAdmin && (
                      <td className="px-5 py-3 text-slate-500">{account.subsidiary?.subsidiaryName || 'Siège / Global'}</td>
                    )}
                    <td className="px-5 py-3 text-slate-600">{t(`treasuryAccounts.accountTypes.${account.accountType}`)}</td>
                    <td className={`px-5 py-3 text-right font-bold tabular-nums ${account.balance >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {formatCurrency(account.balance, account.currency)}
                    </td>
                    <td className="px-5 py-3 font-mono text-slate-500">{account.accountCode || '—'}</td>
                    <td className="px-5 py-3 text-right space-x-1">
                      <button type="button" onClick={() => handleEdit(account)} className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer">
                        Modifier
                      </button>
                      <button type="button" onClick={() => handleDelete(account.id)} className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer">
                        Supprimer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={accountsMeta} onPageChange={setPage} />
        </div>
      )}

      {showModal && (
        <TreasuryAccountFormModal
          account={editingAccount}
          subsidiary={subsidiary}
          onClose={handleModalClose}
          onSave={handleAccountSaved}
        />
      )}
    </div>
  );
};

export default TreasuryAccountManagement;
