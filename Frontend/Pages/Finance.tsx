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
import CreditManagement from '../components/finance/CreditManagement';
import PendingTransactionsPanel from '../components/finance/PendingTransactionsPanel';
import CashflowProfitabilityView from '../components/finance/CashflowProfitabilityView';
import { ErpSelect, ModuleNavGroup, ModuleSplitShell, PageHeader } from '../components/ui';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';

import {
  ArrowLeftRight,
  Building2,
  Coins,
  CreditCard,
  FileText,
  Landmark,
  Receipt,
  Repeat,
  Scale,
  TrendingUp,
  Vault,
  Wallet,
} from 'lucide-react';
import IconScale from '../components/icons/IconScale';

const Finance: React.FC = () => {
  const { t } = useI18n();
  const { subsidiary, user } = useAuth();
  const activeRole = user?.activeRole ?? user?.userRole;
  const isCaissier = activeRole === UserRole.CAISSIER;
  const isSuperAdmin = activeRole === UserRole.SUPER_ADMIN;
  // Mirrors the backend maker-checker rule: only these roles approve pending safe/bank moves.
  const canApproveTreasury = isSuperAdmin || activeRole === UserRole.FINANCIAL_DIRECTOR;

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
    ? (subsidiaries.find((s) => s.id === subsidiaryFilter) ?? subsidiaries[0] ?? null)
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

  // Toutes les vues financières visibles d'un coup d'œil dans le rail latéral
  const navGroups = useMemo<ModuleNavGroup<FinanceView>[]>(() => {
    if (isCaissier) {
      return [
        {
          title: 'Caisse',
          items: [
            {
              value: FinanceView.CASH_REMITTANCES,
              label: t('cashRemittance.title'),
              icon: <Coins className="h-4 w-4" />,
            },
          ],
        },
      ];
    }

    return [
      {
        title: 'Vue d’ensemble',
        items: [
          {
            value: FinanceView.PILOTAGE,
            label: t('finance.pilotage.tabTitle'),
            icon: <TrendingUp className="h-4 w-4" />,
            subtitle: 'Flux de trésorerie, encaissements et rentabilité consolidée.',
          },
        ],
      },
      {
        title: 'Engagements & Dettes',
        items: [
          {
            value: FinanceView.SUPPLIERS,
            label: t('finance.supplierDebts'),
            icon: <Receipt className="h-4 w-4" />,
            badge: supplierDebts.length > 0 ? supplierDebts.length : undefined,
            subtitle: 'Factures fournisseurs, échéances et règlements.',
          },
          {
            value: FinanceView.LONG_TERM_DEBTS,
            label: t('supplierDebts.longTerm.tabTitle'),
            icon: <CreditCard className="h-4 w-4" />,
            badge: longTermDebts.length > 0 ? longTermDebts.length : undefined,
            subtitle: 'Emprunts, échéanciers long terme et amortissements.',
          },
          {
            value: FinanceView.CREDITS,
            label: t('sidebar.creditHistory'),
            icon: <CreditCard className="h-4 w-4" />,
            subtitle: 'Factures impayées, créances clients et encaissements par lot.',
          },
          {
            value: FinanceView.PREFINANCEMENT,
            label: t('finance.prefinancement'),
            icon: <Landmark className="h-4 w-4" />,
            subtitle: 'Avances et opérations de préfinancement.',
          },
        ],
      },
      {
        title: 'Trésorerie & Caisses',
        items: [
          ...(isSuperAdmin
            ? [
                {
                  value: FinanceView.TREASURY,
                  label: t('treasury.management.title'),
                  icon: <Vault className="h-4 w-4" />,
                  subtitle: 'Comptes bancaires, coffres, caisses et mouvements multi-filiales.',
                },
              ]
            : []),
          {
            value: FinanceView.EXPENSE_BOX,
            label: t('expenseBoxDisbursement.title'),
            icon: <Wallet className="h-4 w-4" />,
            subtitle: 'Caisse menues dépenses et plafonds d’imprest.',
          },
          {
            value: FinanceView.CASH_REMITTANCES,
            label: t('cashRemittance.title'),
            icon: <Coins className="h-4 w-4" />,
            subtitle: 'Remises de caisse et rapprochement des espèces.',
          },
          {
            value: FinanceView.EXTERNAL_TRANSACTIONS,
            label: t('finance.externalTransactions'),
            icon: <ArrowLeftRight className="h-4 w-4" />,
            subtitle: 'Apports, virements externes et validations.',
          },
        ],
      },
      {
        title: 'Charges & Fiscalité',
        items: [
          {
            value: FinanceView.EXPENSES,
            label: t('finance.expenses'),
            icon: <FileText className="h-4 w-4" />,
            subtitle: 'Suivi des dépenses opérationnelles de la filiale.',
          },
          {
            value: FinanceView.RECURRING_EXPENSES,
            label: t('recurringExpenses.title'),
            icon: <Repeat className="h-4 w-4" />,
            badge: recurringExpenses.length > 0 ? recurringExpenses.length : undefined,
            subtitle: 'Loyers, abonnements et charges fixes périodiques.',
          },
          {
            value: FinanceView.TAX_TRANSPARENCY,
            label: t('taxTransparency.title'),
            icon: <Scale className="h-4 w-4" />,
            subtitle: 'Collecte TVA, impôts provisionnés et déclarations.',
          },
        ],
      },
    ];
  }, [isCaissier, isSuperAdmin, longTermDebts.length, recurringExpenses.length, supplierDebts.length, t]);

  const subsidiaryOptions = useMemo(
    () => [
      { value: '', label: 'Toutes les filiales' },
      ...subsidiaries.map((s) => ({
        value: s.id,
        label: s.subsidiaryName,
        badge: s.isHeadquarter ? 'Siège' : undefined,
      })),
    ],
    [subsidiaries],
  );

  const renderContent = () => {
    if (activeTab === FinanceView.PILOTAGE) {
      return (
        <CashflowProfitabilityView
          subsidiary={isSuperAdmin && !subsidiaryFilter ? null : effectiveSubsidiary}
        />
      );
    }
    if (activeTab === FinanceView.TREASURY) return <TreasuryManagement />;
    if (!effectiveSubsidiary) return null;

    switch (activeTab) {
      case FinanceView.SUPPLIERS:
        return (
          <SupplierDebts
            subsidiary={supplierDebtsSubsidiary}
            supplierDebts={supplierDebts}
            isLoading={isLoadingSupplierDebts}
          />
        );
      case FinanceView.LONG_TERM_DEBTS:
        return (
          <LongTermDebts
            subsidiary={effectiveSubsidiary}
            longTermDebts={longTermDebts}
            isLoading={isLoadingLongTermDebts}
          />
        );
      case FinanceView.CREDITS:
        return <CreditManagement subsidiary={effectiveSubsidiary} />;
      case FinanceView.PREFINANCEMENT:
        return <PrefinancementManagement subsidiary={effectiveSubsidiary} />;
      case FinanceView.EXPENSE_BOX:
        return <ExpenseBoxView subsidiary={effectiveSubsidiary} />;
      case FinanceView.CASH_REMITTANCES:
        return <CashRemittanceManagement />;
      case FinanceView.EXPENSES:
        return (
          <ExpenseManagement
            key={effectiveSubsidiary.id}
            subsidiary={effectiveSubsidiary}
            expenseRecords={expenseRecords}
            isLoading={isLoadingExpenses}
          />
        );
      case FinanceView.RECURRING_EXPENSES:
        return (
          <RecurringExpenses
            subsidiary={effectiveSubsidiary}
            recurringExpenses={recurringExpenses}
            isLoading={isLoadingRecurringExpenses}
          />
        );
      case FinanceView.TAX_TRANSPARENCY:
        return <TaxTransparencyView subsidiary={effectiveSubsidiary} />;
      case FinanceView.EXTERNAL_TRANSACTIONS:
        return <ExternalTransactions subsidiary={effectiveSubsidiary} />;
      default:
        return (
          <SupplierDebts
            subsidiary={supplierDebtsSubsidiary}
            supplierDebts={supplierDebts}
            isLoading={isLoadingSupplierDebts}
          />
        );
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Argent & Comptabilité' },
          { label: t('finance.title') },
        ]}
        title={t('finance.title')}
        subtitle="Accès direct aux dettes, trésorerie, caisses, charges et fiscalité."
        actions={
          isSuperAdmin && subsidiaries.length > 0 ? (
            <ErpSelect
              ariaLabel="Filtrer par filiale"
              value={subsidiaryFilter}
              onChange={setSubsidiaryFilter}
              leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
              options={subsidiaryOptions}
              className="min-w-[200px]"
            />
          ) : undefined
        }
      />

      {canApproveTreasury && <PendingTransactionsPanel subsidiaryId={subsidiaryFilter || undefined} />}

      {isCaissier ? (
        !effectiveSubsidiary ? (
          <CrmListSkeleton columns={5} />
        ) : (
          renderContent()
        )
      ) : (
        <ModuleSplitShell<FinanceView> groups={navGroups} active={activeTab} onChange={setActiveTab}>
          {activeTab === FinanceView.TREASURY ? (
            renderContent()
          ) : isSuperAdmin && !effectiveSubsidiary ? (
            <div className="flex flex-col items-center justify-center py-20 bg-white border border-dashed border-[var(--border)] rounded-[var(--radius-lg)] text-center">
              <IconScale className="h-8 w-8 text-slate-300 mb-3" />
              <p className="text-sm font-semibold text-slate-600">Sélectionnez une filiale</p>
              <p className="text-xs text-slate-400 mt-1">
                Choisissez une filiale pour consulter ses données financières.
              </p>
              {subsidiaries.length > 0 && (
                <div className="mt-4 w-64">
                  <ErpSelect
                    ariaLabel="Filtrer par filiale"
                    value={subsidiaryFilter}
                    onChange={setSubsidiaryFilter}
                    options={subsidiaryOptions}
                  />
                </div>
              )}
            </div>
          ) : !effectiveSubsidiary ? (
            <CrmListSkeleton columns={5} />
          ) : (
            renderContent()
          )}
        </ModuleSplitShell>
      )}
    </div>
  );
};

export default Finance;
