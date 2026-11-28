import React, { useMemo, useState } from 'react';
import { FinanceView, Subsidiary, UserRole } from '../types';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import { getExpenses } from '../services/apiFinance/apiExpense';
import { getSupplierDebts, getLongTermDebts } from '../services/apiFinance/apiDebts';
import { getRecurringExpenses } from '../services/apiFinance/apiRecurringExpenses';
import { ExpenseRecord, SupplierDebt, LongTermDebt, RecurringExpense } from '../types';

import SupplierDebts from '../components/finance/SupplierDebts';
import LongTermDebts from '../components/finance/LongTermDebts';
import ExpenseManagement from '../components/finance/ExpenseManagement';
import RecurringExpenses from '../components/finance/RecurringExpenses';
import TaxTransparencyView from '../components/finance/TaxTransparencyView';
import ExternalTransactions from '../components/finance/ExternalTransactions';
import PrefinancementManagement from '../components/finance/PrefinancementManagement';
import ExpenseBoxView from '../components/finance/ExpenseBoxView';
import CashRemittanceManagement from '../components/finance/CashRemittanceManagement';
import TreasuryManagement from '../components/finance/TreasuryManagement';
import PendingTransactionsPanel from '../components/finance/PendingTransactionsPanel';
import CashflowProfitabilityView from '../components/finance/CashflowProfitabilityView';
import { PageHeader, TabBar, TabItem } from '../components/ui';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';

import IconCoins from '../components/icons/IconCoins';
import IconTruckCoins from '../components/icons/IconTruckCoins';
import IconDocumentText from '../components/icons/IconDocumentText';
import IconScale from '../components/icons/IconScale';
import IconFinance from '../components/icons/IconFinance';

type FinanceDomain = 'pilotage' | 'debts' | 'treasury' | 'expenses' | 'taxes';

const Finance: React.FC = () => {
    const { t } = useI18n();
    const { subsidiary, user } = useAuth();
    const activeRole = user?.activeRole ?? user?.userRole;
    const isCaissier = activeRole === UserRole.CAISSIER;
    const isSuperAdmin = activeRole === UserRole.SUPER_ADMIN;

    const [activeTab, setActiveTab] = useState<FinanceView>(
        isCaissier ? FinanceView.CASH_REMITTANCES : FinanceView.SUPPLIERS,
    );
    const [subsidiaryFilter, setSubsidiaryFilter] = useState('');

    const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
        queryKey: ['subsidiaries-list'],
        queryFn: getSubsidiaries,
        enabled: isSuperAdmin,
    });

    const effectiveSubsidiary: Subsidiary | null = isSuperAdmin
        ? (subsidiaries.find(s => s.id === subsidiaryFilter) ?? subsidiaries[0] ?? null)
        : (subsidiary ?? null);

    const supplierDebtsSubsidiary: Subsidiary | null =
        isSuperAdmin && !subsidiaryFilter ? null : effectiveSubsidiary;

    const { data: expenseRecords = [], isLoading: isLoadingExpenses } = useQuery<ExpenseRecord[]>({
        queryKey: ['expenseRecords', effectiveSubsidiary?.id],
        queryFn: ({ signal }) => getExpenses(effectiveSubsidiary?.id, signal),
        enabled: !!effectiveSubsidiary && !isCaissier && activeTab === FinanceView.EXPENSES,
    });

    const { data: supplierDebts = [], isLoading: isLoadingSupplierDebts } = useQuery<SupplierDebt[]>({
        queryKey: ['supplierDebts', effectiveSubsidiary?.id],
        queryFn: () => getSupplierDebts(),
        enabled: !!effectiveSubsidiary && !isCaissier,
    });

    const { data: longTermDebts = [], isLoading: isLoadingLongTermDebts } = useQuery<LongTermDebt[]>({
        queryKey: ['longTermDebts', effectiveSubsidiary?.id],
        queryFn: () => getLongTermDebts(),
        enabled: !!effectiveSubsidiary && !isCaissier,
    });

    const { data: recurringExpenses = [], isLoading: isLoadingRecurringExpenses } = useQuery<RecurringExpense[]>({
        queryKey: ['recurringExpenses', effectiveSubsidiary?.id],
        queryFn: () => getRecurringExpenses(),
        enabled: !!effectiveSubsidiary && !isCaissier,
    });

    // Regroupement ergonomique en 5 pôles (1 seule ligne lisible au lieu de 11 onglets)
    // + sous-onglets underline contextuels uniquement lorsqu'un pôle regroupe plusieurs vues.
    const domainByView: Partial<Record<FinanceView, FinanceDomain>> = {
        [FinanceView.PILOTAGE]: 'pilotage',
        [FinanceView.SUPPLIERS]: 'debts',
        [FinanceView.LONG_TERM_DEBTS]: 'debts',
        [FinanceView.PREFINANCEMENT]: 'debts',
        [FinanceView.TREASURY]: 'treasury',
        [FinanceView.EXPENSE_BOX]: 'treasury',
        [FinanceView.CASH_REMITTANCES]: 'treasury',
        [FinanceView.EXTERNAL_TRANSACTIONS]: 'treasury',
        [FinanceView.EXPENSES]: 'expenses',
        [FinanceView.RECURRING_EXPENSES]: 'expenses',
        [FinanceView.TAX_TRANSPARENCY]: 'taxes',
    };

    const subTabsByDomain = useMemo<Record<FinanceDomain, TabItem<FinanceView>[]>>(() => ({
        pilotage: [
            { value: FinanceView.PILOTAGE, label: t('finance.pilotage.tabTitle') },
        ],
        debts: [
            { value: FinanceView.SUPPLIERS, label: t('finance.supplierDebts') },
            { value: FinanceView.LONG_TERM_DEBTS, label: t('supplierDebts.longTerm.tabTitle') },
            { value: FinanceView.PREFINANCEMENT, label: t('finance.prefinancement') },
        ],
        treasury: [
            ...(isSuperAdmin ? [{ value: FinanceView.TREASURY, label: t('treasury.management.title') }] : []),
            { value: FinanceView.EXPENSE_BOX, label: t('expenseBoxDisbursement.title') },
            { value: FinanceView.CASH_REMITTANCES, label: t('cashRemittance.title') },
            { value: FinanceView.EXTERNAL_TRANSACTIONS, label: t('finance.externalTransactions') },
        ],
        expenses: [
            { value: FinanceView.EXPENSES, label: t('finance.expenses') },
            { value: FinanceView.RECURRING_EXPENSES, label: t('recurringExpenses.title') },
        ],
        taxes: [
            { value: FinanceView.TAX_TRANSPARENCY, label: t('taxTransparency.title') },
        ],
    }), [isSuperAdmin, t]);

    const domainTabs: TabItem<FinanceDomain>[] = useMemo(() => {
        if (isCaissier) {
            return [{ value: 'treasury', label: t('cashRemittance.title'), icon: <IconFinance className="h-4 w-4" /> }];
        }
        return [
            { value: 'pilotage', label: t('finance.pilotage.tabTitle'), icon: <IconScale className="h-4 w-4" /> },
            { value: 'debts', label: 'Dettes & Engagements', icon: <IconTruckCoins className="h-4 w-4" /> },
            { value: 'treasury', label: 'Trésorerie & Caisses', icon: <IconCoins className="h-4 w-4" /> },
            { value: 'expenses', label: 'Charges & Dépenses', icon: <IconDocumentText className="h-4 w-4" /> },
            { value: 'taxes', label: t('taxTransparency.title'), icon: <IconScale className="h-4 w-4" /> },
        ];
    }, [isCaissier, t]);

    const activeDomain: FinanceDomain = isCaissier ? 'treasury' : (domainByView[activeTab] ?? 'debts');
    const currentSubTabs = isCaissier ? [] : (subTabsByDomain[activeDomain] ?? []);

    const handleDomainChange = (nextDomain: FinanceDomain) => {
        const candidates = subTabsByDomain[nextDomain];
        if (candidates && candidates.length > 0) {
            setActiveTab(candidates[0].value);
        }
    };

    const renderContent = () => {
        if (activeTab === FinanceView.PILOTAGE) {
            return <CashflowProfitabilityView subsidiary={isSuperAdmin && !subsidiaryFilter ? null : effectiveSubsidiary} />;
        }
        if (activeTab === FinanceView.TREASURY) return <TreasuryManagement />;
        if (!effectiveSubsidiary) return null;

        switch (activeTab) {
            case FinanceView.SUPPLIERS:
                return <SupplierDebts subsidiary={supplierDebtsSubsidiary} supplierDebts={supplierDebts} isLoading={isLoadingSupplierDebts} />;
            case FinanceView.LONG_TERM_DEBTS:
                return <LongTermDebts subsidiary={effectiveSubsidiary} longTermDebts={longTermDebts} isLoading={isLoadingLongTermDebts} />;
            case FinanceView.PREFINANCEMENT:
                return <PrefinancementManagement subsidiary={effectiveSubsidiary} />;
            case FinanceView.EXPENSE_BOX:
                return <ExpenseBoxView subsidiary={effectiveSubsidiary} />;
            case FinanceView.CASH_REMITTANCES:
                return <CashRemittanceManagement />;
            case FinanceView.EXPENSES:
                return <ExpenseManagement key={effectiveSubsidiary.id} subsidiary={effectiveSubsidiary} expenseRecords={expenseRecords} isLoading={isLoadingExpenses} />;
            case FinanceView.RECURRING_EXPENSES:
                return <RecurringExpenses subsidiary={effectiveSubsidiary} recurringExpenses={recurringExpenses} isLoading={isLoadingRecurringExpenses} />;
            case FinanceView.TAX_TRANSPARENCY:
                return <TaxTransparencyView subsidiary={effectiveSubsidiary} />;
            case FinanceView.EXTERNAL_TRANSACTIONS:
                return <ExternalTransactions subsidiary={effectiveSubsidiary} />;
            default:
                return <SupplierDebts subsidiary={supplierDebtsSubsidiary} supplierDebts={supplierDebts} isLoading={isLoadingSupplierDebts} />;
        }
    };

    return (
        <div className="space-y-4">
            <PageHeader
                breadcrumbs={[
                    { label: 'Argent & Comptabilité' },
                    { label: t('finance.title') },
                ]}
                title={t('finance.title')}
                subtitle="Gestion des dettes, trésorerie, charges et obligations fiscales."
                actions={
                    isSuperAdmin && subsidiaries.length > 0 ? (
                        <select
                            aria-label="Filtrer par filiale"
                            value={subsidiaryFilter}
                            onChange={e => setSubsidiaryFilter(e.target.value)}
                            className="h-9 text-sm border border-[var(--border-strong)] rounded-[var(--radius-sm)] pl-3 pr-9 bg-white text-slate-700 shadow-2xs cursor-pointer hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40 focus:border-slate-400"
                        >
                            <option value="">Toutes les filiales</option>
                            {subsidiaries.map(s => (
                                <option key={s.id} value={s.id}>{s.subsidiaryName}</option>
                            ))}
                        </select>
                    ) : undefined
                }
            >
                <TabBar<FinanceDomain>
                    tabs={domainTabs}
                    active={activeDomain}
                    onChange={handleDomainChange}
                />
            </PageHeader>

            {currentSubTabs.length > 1 && (
                <div className="bg-white px-5 pt-2 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
                    <TabBar<FinanceView>
                        variant="underline"
                        tabs={currentSubTabs}
                        active={activeTab}
                        onChange={setActiveTab}
                    />
                </div>
            )}

            {isSuperAdmin && (
                <PendingTransactionsPanel subsidiaryId={subsidiaryFilter || undefined} />
            )}

            {activeTab === FinanceView.TREASURY ? (
                renderContent()
            ) : isSuperAdmin && !effectiveSubsidiary ? (
                <div className="flex flex-col items-center justify-center py-20 bg-white border border-dashed border-slate-200 rounded-[var(--radius-lg)] text-center">
                    <IconScale className="h-8 w-8 text-slate-300 mb-3" />
                    <p className="text-sm font-semibold text-slate-500">Sélectionnez une filiale</p>
                    <p className="text-xs text-slate-400 mt-1">Choisissez une filiale pour consulter ses données financières.</p>
                    {subsidiaries.length > 0 && (
                        <select
                            value={subsidiaryFilter}
                            onChange={e => setSubsidiaryFilter(e.target.value)}
                            className="mt-4 h-9 text-sm border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c6e911]"
                        >
                            <option value="">Toutes les filiales</option>
                            {subsidiaries.map(s => (
                                <option key={s.id} value={s.id}>{s.subsidiaryName}</option>
                            ))}
                        </select>
                    )}
                </div>
            ) : !effectiveSubsidiary ? (
                <CrmListSkeleton columns={5} />
            ) : (
                renderContent()
            )}
        </div>
    );
};

export default Finance;
