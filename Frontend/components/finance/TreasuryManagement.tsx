import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Coins, Landmark, Vault, Wallet } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { AccountType, TreasuryAccount, UserRole, Bank } from '../../types';
import { getTreasuryAccounts } from '../../services/apiFinance/apiTreasury';
import { getBanks } from '../../services/apiFinance/apiBanks';
import AccountHistoryModal from './AccountHistoryModal';
import EmptyState from '../ui/EmptyState';
import { ErpKpiCard, SegmentedProgressBar, TabBar } from '../ui';
import TreasuryVaultCard from './TreasuryVaultCard';

type TreasuryTab = 'banks' | 'safes' | 'cash_registers' | 'expense_box';

const ACCOUNT_TYPE_BY_TAB: Record<TreasuryTab, AccountType> = {
  banks: AccountType.BANQUE,
  safes: AccountType.SAFE,
  cash_registers: AccountType.CASH_REGISTER,
  expense_box: AccountType.EXPENSE_BOX,
};

const TreasuryManagement: React.FC = () => {
  const { t, formatCurrency } = useI18n();
  const { user } = useAuth();
  const activeRole = user?.activeRole ?? user?.userRole;
  const isSuperAdmin = activeRole === UserRole.SUPER_ADMIN;

  const [activeTab, setActiveTab] = useState<TreasuryTab>('banks');
  const [historyAccount, setHistoryAccount] = useState<TreasuryAccount | null>(null);
  const [openBankId, setOpenBankId] = useState<string | null>(null);

  const { data: allAccounts = [], isLoading: isLoadingAccounts } = useQuery<TreasuryAccount[]>({
    queryKey: ['treasuryAccounts', 'all'],
    queryFn: () => getTreasuryAccounts(),
    enabled: isSuperAdmin,
  });

  const { data: banks = [], isLoading: isLoadingBanks } = useQuery<Bank[]>({
    queryKey: ['banks'],
    queryFn: getBanks,
    enabled: isSuperAdmin && activeTab === 'banks',
  });

  const totalsByType = useMemo(() => {
    const sumFor = (type: AccountType) =>
      allAccounts.filter((a) => a.accountType === type).reduce((s, a) => s + Number(a.balance || 0), 0);
    const banksTotal = sumFor(AccountType.BANQUE);
    const safesTotal = sumFor(AccountType.SAFE);
    const cashTotal = sumFor(AccountType.CASH_REGISTER);
    const boxTotal = sumFor(AccountType.EXPENSE_BOX);
    return {
      banksTotal,
      safesTotal,
      cashTotal,
      boxTotal,
      consolidated: banksTotal + safesTotal + cashTotal + boxTotal,
    };
  }, [allAccounts]);

  const filteredAccounts = useMemo(
    () => allAccounts.filter((a) => a.accountType === ACCOUNT_TYPE_BY_TAB[activeTab]),
    [allAccounts, activeTab],
  );

  const banksWithAccounts = useMemo(() => {
    if (activeTab !== 'banks') return [];
    return banks.filter((bank) => filteredAccounts.some((acc) => acc.bankId === bank.id));
  }, [banks, filteredAccounts, activeTab]);

  const unlinkedBankAccounts = useMemo(() => {
    if (activeTab !== 'banks') return [];
    return filteredAccounts.filter((acc) => !acc.bankId);
  }, [filteredAccounts, activeTab]);

  useEffect(() => {
    if (banksWithAccounts.length > 0 && openBankId === null) {
      setOpenBankId(banksWithAccounts[0].id);
    }
  }, [banksWithAccounts, openBankId]);

  const totalBalance = filteredAccounts.reduce((sum, acc) => sum + acc.balance, 0);

  if (!isSuperAdmin) {
    return (
      <div className="p-8 text-center text-rose-700 bg-rose-50 rounded-[var(--radius-lg)] border border-rose-200 text-sm">
        {t('treasury.management.accessDenied')}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* KPIs Consolidés + Barre de répartition */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <ErpKpiCard
          label="Banques"
          value={formatCurrency(totalsByType.banksTotal)}
          tone="sky"
          icon={<Landmark className="h-4 w-4" />}
        />
        <ErpKpiCard
          label="Coffres-forts"
          value={formatCurrency(totalsByType.safesTotal)}
          tone="amber"
          icon={<Vault className="h-4 w-4" />}
        />
        <ErpKpiCard
          label="Caisses"
          value={formatCurrency(totalsByType.cashTotal)}
          tone="emerald"
          icon={<Wallet className="h-4 w-4" />}
        />
        <ErpKpiCard
          label="Menues dépenses"
          value={formatCurrency(totalsByType.boxTotal)}
          tone="lime"
          icon={<Coins className="h-4 w-4" />}
        />
      </div>

      {allAccounts.length > 0 && (
        <SegmentedProgressBar
          title="Répartition de la trésorerie consolidée"
          totalLabel="Total consolidé"
          totalValue={formatCurrency(totalsByType.consolidated)}
          segments={[
            { key: 'banks', label: 'Banques', value: Math.max(0, totalsByType.banksTotal), formattedValue: formatCurrency(totalsByType.banksTotal), barClass: 'bg-sky-500', dotClass: 'bg-sky-500' },
            { key: 'safes', label: 'Coffres', value: Math.max(0, totalsByType.safesTotal), formattedValue: formatCurrency(totalsByType.safesTotal), barClass: 'bg-amber-400', dotClass: 'bg-amber-400' },
            { key: 'cash', label: 'Caisses', value: Math.max(0, totalsByType.cashTotal), formattedValue: formatCurrency(totalsByType.cashTotal), barClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
            { key: 'box', label: 'Dépenses', value: Math.max(0, totalsByType.boxTotal), formattedValue: formatCurrency(totalsByType.boxTotal), barClass: 'bg-[#84CC16]', dotClass: 'bg-[#84CC16]' },
          ]}
        />
      )}

      {/* Navigation type de compte */}
      <div className="bg-white px-5 pt-2 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <TabBar<TreasuryTab>
          variant="underline"
          active={activeTab}
          onChange={setActiveTab}
          tabs={[
            { value: 'banks', label: t('analytics.tabs.banks') },
            { value: 'safes', label: t('analytics.tabs.safe') },
            { value: 'cash_registers', label: t('sidebar.cashRegister') },
            { value: 'expense_box', label: t('expenseBoxDisbursement.title') },
          ]}
        />
      </div>

      {activeTab === 'banks' ? (
        <div className="space-y-4">
          {isLoadingAccounts || isLoadingBanks ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="bg-white border border-[var(--border)] rounded-[var(--radius-lg)] h-40 animate-pulse" />
              ))}
            </div>
          ) : banksWithAccounts.length === 0 && unlinkedBankAccounts.length === 0 ? (
            <div className="bg-white border border-[var(--border)] rounded-[var(--radius-lg)] py-8">
              <EmptyState icon="finance" title={t('treasury.management.noBankAccounts')} />
            </div>
          ) : (
            <>
              {banksWithAccounts.map((bank) => {
                const isOpen = openBankId === bank.id;
                const bankAccounts = filteredAccounts.filter((acc) => acc.bankId === bank.id);
                const bankSum = bankAccounts.reduce((s, a) => s + Number(a.balance || 0), 0);
                return (
                  <div
                    key={bank.id}
                    className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenBankId(isOpen ? null : bank.id)}
                      className="w-full flex justify-between items-center px-5 py-4 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <span className="h-7 w-1.5 bg-[#84CC16] rounded-full" />
                        <div>
                          <h3 className="font-semibold text-sm text-slate-900">{bank.name}</h3>
                          <p className="text-[11px] text-slate-400">
                            {bankAccounts.length} compte{bankAccounts.length > 1 ? 's' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-bold tabular-nums text-slate-900">
                          {formatCurrency(bankSum)}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                            isOpen ? 'rotate-180 text-slate-700' : ''
                          }`}
                        />
                      </div>
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-5 pt-2 border-t border-[var(--border)] bg-slate-50/40">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {bankAccounts.map((acc) => (
                            <TreasuryVaultCard
                              key={acc.id}
                              account={acc}
                              formattedBalance={formatCurrency(acc.balance)}
                              subsidiaryLabel={acc.subsidiary?.subsidiaryName}
                              onInspect={() => setHistoryAccount(acc)}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {unlinkedBankAccounts.length > 0 && (
                <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 space-y-4">
                  <h3 className="font-semibold text-sm text-slate-800 flex items-center gap-2">
                    <span className="w-1.5 h-5 bg-slate-300 rounded-full" />
                    {t('treasury.management.unlinkedBankAccounts')}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {unlinkedBankAccounts.map((acc) => (
                      <TreasuryVaultCard
                        key={acc.id}
                        account={acc}
                        formattedBalance={formatCurrency(acc.balance)}
                        subsidiaryLabel={acc.subsidiary?.subsidiaryName}
                        onInspect={() => setHistoryAccount(acc)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {isLoadingAccounts ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-white border border-[var(--border)] rounded-[var(--radius-lg)] h-40 animate-pulse" />
            ))
          ) : filteredAccounts.length === 0 ? (
            <div className="col-span-full bg-white border border-[var(--border)] rounded-[var(--radius-lg)] py-8">
              <EmptyState icon="finance" title={t('treasury.management.noAccountsForCategory')} />
            </div>
          ) : (
            filteredAccounts.map((acc) => (
              <TreasuryVaultCard
                key={acc.id}
                account={acc}
                formattedBalance={formatCurrency(acc.balance)}
                subsidiaryLabel={acc.subsidiary?.subsidiaryName}
                onInspect={() => setHistoryAccount(acc)}
              />
            ))
          )}
        </div>
      )}

      <div className="flex justify-end">
        <div className="bg-white px-5 py-3.5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center gap-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Sous-total catégorie
          </span>
          <span className="text-lg font-bold tabular-nums text-slate-900">{formatCurrency(totalBalance)}</span>
        </div>
      </div>

      <AccountHistoryModal
        isOpen={!!historyAccount}
        onClose={() => setHistoryAccount(null)}
        account={historyAccount}
      />
    </div>
  );
};

export default TreasuryManagement;
