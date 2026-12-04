import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, Lock, Unlock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCanModifyAccounting } from '../hooks/useCanModifyAccounting';
import { getFiscalYears, FiscalYear } from '../services/apiAccounting/apiPeriods';
import { getMyAccessStatus } from '../services/apiAccounting/apiAccountingAccess';
import AccountingDashboard from '../components/accounting/AccountingDashboard';
import ChartOfAccounts from '../components/accounting/ChartOfAccounts';
import JournalEntries from '../components/accounting/JournalEntries';
import Immobilisations from '../components/accounting/Immobilisations';
import GrandLivre from '../components/accounting/GrandLivre';
import BalanceGenerale from '../components/accounting/BalanceGenerale';
import JournalCentralisateur from '../components/accounting/JournalCentralisateur';
import SyscohadaStatements from '../components/accounting/SyscohadaStatements';
import Lettrage from '../components/accounting/Lettrage';
import CashFlowStatementView from '../components/accounting/CashFlowStatementView';
import BankReconciliationView from '../components/accounting/BankReconciliationView';
import TaxDeclarations from '../components/accounting/TaxDeclarations';
import AccountingSettings from '../components/accounting/AccountingSettings';
import AccountingAccessRequestView from '../components/accounting/AccountingAccessRequestView';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';
import { Badge, PageHeader, TabBar, TabItem } from '../components/ui';

type AccountingTab =
  | 'dashboard'
  | 'ecritures'
  | 'journal-centralisateur'
  | 'grand-livre'
  | 'balance'
  | 'plan-comptable'
  | 'immobilisations'
  | 'parametres'
  | 'etats-financiers'
  | 'declarations-fiscales'
  | 'lettrage'
  | 'flux-tresorerie'
  | 'rapprochement';

const TAB_LABELS: Record<AccountingTab, string> = {
  dashboard: 'Tableau de bord',
  ecritures: 'Écritures',
  'journal-centralisateur': 'Journal centralisateur',
  'grand-livre': 'Grand livre',
  balance: 'Balance générale',
  lettrage: 'Lettrage',
  rapprochement: 'Rapprochement bancaire',
  'flux-tresorerie': 'Flux de trésorerie',
  'plan-comptable': 'Plan comptable',
  immobilisations: 'Immobilisations',
  parametres: 'Paramètres',
  'etats-financiers': 'États financiers',
  'declarations-fiscales': 'Déclarations fiscales',
};

/** Badge d'accès JIT actif — recalculé toutes les 30s, cf. Accounting.tsx (gmo) `AccessCountdown`. */
const AccessCountdown: React.FC<{ expiresAt: string }> = ({ expiresAt }) => {
  const [now, setNow] = useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const msLeft = new Date(expiresAt).getTime() - now;
  if (msLeft <= 0) return null;
  const hoursLeft = Math.floor(msLeft / (1000 * 60 * 60));
  const minutesLeft = Math.floor((msLeft % (1000 * 60 * 60)) / (1000 * 60));
  const remaining = hoursLeft > 0 ? `${hoursLeft}h ${minutesLeft}min` : `${minutesLeft}min`;

  return (
    <div className="flex items-center gap-1.5 text-xs font-medium text-green-700 bg-green-100 px-3 py-1.5 rounded-full">
      <Clock className="w-3.5 h-3.5" />
      Accès actif — expire dans {remaining}
    </div>
  );
};

const Accounting: React.FC = () => {
  const { subsidiary } = useAuth();
  const [activeTab, setActiveTab] = useState<AccountingTab>('dashboard');

  const canSeeStatements = useCanModifyAccounting();

  // Gate JIT — poll 60s, cf. Doc/module-comptabilite-plan-implementation.md §3.2.
  const { data: accessStatus, isLoading: isLoadingAccess } = useQuery({
    queryKey: ['accounting-access-my-status'],
    queryFn: getMyAccessStatus,
    enabled: !!subsidiary,
    refetchInterval: 60000,
  });

  const { data: fiscalPeriods = [] } = useQuery<FiscalYear[]>({
    queryKey: ['accounting-periods'],
    queryFn: getFiscalYears,
    enabled: !!subsidiary && !!accessStatus?.hasAccess,
  });

  const currentPeriod = useMemo(
    () => fiscalPeriods.find((p) => !p.isClosed) ?? fiscalPeriods[0],
    [fiscalPeriods],
  );

  const availableTabs = useMemo(() => {
    const tabs: AccountingTab[] = [
      'dashboard',
      'ecritures',
      'journal-centralisateur',
      'grand-livre',
      'balance',
      'lettrage',
      'rapprochement',
      'plan-comptable',
      'immobilisations',
      'parametres',
    ];
    if (canSeeStatements) tabs.push('etats-financiers', 'flux-tresorerie', 'declarations-fiscales');
    return tabs;
  }, [canSeeStatements]);

  if (!subsidiary || isLoadingAccess) {
    return <CrmListSkeleton columns={5} />;
  }

  if (!accessStatus?.hasAccess) {
    return <AccountingAccessRequestView status={accessStatus!} />;
  }

  const renderContent = () => {
    if (!availableTabs.includes(activeTab)) {
      return <div className="py-16 text-center text-slate-400">Vous n'avez pas accès à cette section.</div>;
    }
    switch (activeTab) {
      case 'dashboard':
        return <AccountingDashboard fiscalPeriods={fiscalPeriods} />;
      case 'plan-comptable':
        return <ChartOfAccounts />;
      case 'ecritures':
        return <JournalEntries fiscalPeriods={fiscalPeriods} />;
      case 'immobilisations':
        return <Immobilisations />;
      case 'grand-livre':
        return <GrandLivre fiscalPeriods={fiscalPeriods} />;
      case 'balance':
        return <BalanceGenerale fiscalPeriods={fiscalPeriods} />;
      case 'journal-centralisateur':
        return <JournalCentralisateur fiscalPeriods={fiscalPeriods} />;
      case 'etats-financiers':
        return <SyscohadaStatements fiscalPeriods={fiscalPeriods} />;
      case 'flux-tresorerie':
        return <CashFlowStatementView fiscalPeriods={fiscalPeriods} />;
      case 'rapprochement':
        return <BankReconciliationView />;
      case 'lettrage':
        return <Lettrage />;
      case 'declarations-fiscales':
        return <TaxDeclarations />;
      case 'parametres':
        return <AccountingSettings fiscalPeriods={fiscalPeriods} />;
    }
  };

  const tabItems: TabItem<AccountingTab>[] = availableTabs.map((tab) => ({
    value: tab,
    label: TAB_LABELS[tab],
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[
          { label: 'Argent & Comptabilité', to: '/dashboard/finance' },
          { label: 'Comptabilité' },
        ]}
        title="Comptabilité"
        subtitle={`SYSCOHADA révisé 2017 — ${subsidiary.name || subsidiary.subsidiaryName || 'Filiale'}`}
        badge={
          <div className="flex flex-wrap items-center gap-2">
            {accessStatus.reason === 'APPROVED' && <AccessCountdown expiresAt={accessStatus.expiresAt} />}
            {currentPeriod && (
              <Badge variant={currentPeriod.isClosed ? 'danger' : 'success'} size="sm" icon={currentPeriod.isClosed ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}>
                {currentPeriod.name} {currentPeriod.isClosed ? '(clôturé)' : '(ouvert)'}
              </Badge>
            )}
          </div>
        }
        className="no-print"
      >
        <TabBar tabs={tabItems} active={activeTab} onChange={setActiveTab} />
      </PageHeader>

      <div className="bg-white rounded-[var(--radius-lg)] shadow-2xs border border-[var(--border)] p-5 min-h-[600px]">
        {renderContent()}
      </div>
    </div>
  );
};

export default Accounting;
