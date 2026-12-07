import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  BookOpen,
  Building2,
  Clock,
  FileSpreadsheet,
  FileText,
  Landmark,
  Layers,
  LayoutDashboard,
  Link2,
  ListTree,
  Lock,
  Receipt,
  Scale,
  Settings,
  Unlock,
} from 'lucide-react';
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
import { Badge, ModuleNavGroup, ModuleSplitShell, PageHeader } from '../components/ui';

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

/** Badge d'accès JIT actif — recalculé toutes les 30s, cf. AccessCountdown. */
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
    <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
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

  // Navigation ouverte groupée par cycle SYSCOHADA (loi de Hick : 13 rubriques structurées)
  const navGroups = useMemo<ModuleNavGroup<AccountingTab>[]>(() => {
    const groups: ModuleNavGroup<AccountingTab>[] = [
      {
        title: 'Vue d’ensemble',
        items: [
          {
            value: 'dashboard',
            label: 'Tableau de bord',
            icon: <LayoutDashboard className="h-4 w-4" />,
            subtitle: 'Synthèse des écritures validées, brouillons et soldes clés de l’exercice.',
          },
        ],
      },
      {
        title: 'Saisie & Livres légaux',
        items: [
          {
            value: 'ecritures',
            label: 'Écritures comptables',
            icon: <FileText className="h-4 w-4" />,
            subtitle: 'Saisie des pièces, validation en journal officiel et extournes intangibles.',
          },
          {
            value: 'journal-centralisateur',
            label: 'Journal centralisateur',
            icon: <Layers className="h-4 w-4" />,
            subtitle: 'Totaux débit/crédit regroupés par journal auxiliaire (JV, JA, JB, JC, JOD).',
          },
          {
            value: 'grand-livre',
            label: 'Grand livre',
            icon: <BookOpen className="h-4 w-4" />,
            subtitle: 'Mouvements chronologiques et soldes cumulés compte par compte.',
          },
          {
            value: 'balance',
            label: 'Balance générale',
            icon: <Scale className="h-4 w-4" />,
            subtitle: 'Balance à 6 colonnes : ouverture, mouvements de la période et clôture.',
          },
        ],
      },
      {
        title: 'Pointage & Trésorerie',
        items: [
          {
            value: 'lettrage',
            label: 'Lettrage des tiers',
            icon: <Link2 className="h-4 w-4" />,
            subtitle: 'Rapprochement factures/règlements 411 & 401 et balance âgée.',
          },
          {
            value: 'rapprochement',
            label: 'Rapprochement bancaire',
            icon: <Landmark className="h-4 w-4" />,
            subtitle: 'Pointage des extraits bancaires face aux écritures des comptes 52.',
          },
          ...(canSeeStatements
            ? [
                {
                  value: 'flux-tresorerie' as const,
                  label: 'Flux de trésorerie',
                  icon: <ArrowLeftRight className="h-4 w-4" />,
                  subtitle: 'Tableau des flux de trésorerie (méthode directe) avec export PDF.',
                },
              ]
            : []),
        ],
      },
    ];

    if (canSeeStatements) {
      groups.push({
        title: 'États & Fiscalité',
        items: [
          {
            value: 'etats-financiers',
            label: 'États financiers',
            icon: <FileSpreadsheet className="h-4 w-4" />,
            subtitle: 'Bilan SYSCOHADA actif/passif et compte de résultat de l’exercice.',
          },
          {
            value: 'declarations-fiscales',
            label: 'Déclarations fiscales',
            icon: <Receipt className="h-4 w-4" />,
            subtitle: 'CNPS, IRPP+CAC, CFC, FNE et TVA nette : télédéclaration et règlement.',
          },
        ],
      });
    }

    groups.push({
      title: 'Référentiel & Clôture',
      items: [
        {
          value: 'plan-comptable',
          label: 'Plan comptable',
          icon: <ListTree className="h-4 w-4" />,
          subtitle: 'Nomenclature des comptes SYSCOHADA révisé 2017 (classes 1 à 8).',
        },
        {
          value: 'immobilisations',
          label: 'Immobilisations',
          icon: <Building2 className="h-4 w-4" />,
          subtitle: 'Registre des actifs immobilisés, dotations annuelles et cessions.',
        },
        {
          value: 'parametres',
          label: 'Paramètres & Clôture',
          icon: <Settings className="h-4 w-4" />,
          subtitle: 'Mappings automatiques, journaux auxiliaires, exercices et clôture annuelle.',
        },
      ],
    });

    return groups;
  }, [canSeeStatements]);

  const availableTabs = useMemo(
    () => navGroups.flatMap((g) => g.items.map((i) => i.value)),
    [navGroups],
  );

  if (!subsidiary || isLoadingAccess) {
    return <CrmListSkeleton columns={5} />;
  }

  if (!accessStatus?.hasAccess) {
    return <AccountingAccessRequestView status={accessStatus!} />;
  }

  const safeActiveTab = availableTabs.includes(activeTab) ? activeTab : 'dashboard';

  const renderContent = () => {
    switch (safeActiveTab) {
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
              <Badge
                variant={currentPeriod.isClosed ? 'danger' : 'success'}
                size="sm"
                icon={currentPeriod.isClosed ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              >
                {currentPeriod.name} {currentPeriod.isClosed ? '(clôturé)' : '(ouvert)'}
              </Badge>
            )}
          </div>
        }
        className="no-print"
      />

      <ModuleSplitShell<AccountingTab>
        groups={navGroups}
        active={safeActiveTab}
        onChange={setActiveTab}
      >
        <div className="bg-white rounded-[var(--radius-lg)] shadow-2xs border border-[var(--border)] p-5 min-h-[600px]">
          {renderContent()}
        </div>
      </ModuleSplitShell>
    </div>
  );
};

export default Accounting;
