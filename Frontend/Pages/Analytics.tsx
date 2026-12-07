import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { UserRole, AccountType } from '../types';
import PeriodFilter from '../components/filters/PeriodFilter';
import DashboardView from '../components/analytics/DashboardView';
import RoleCockpitView from '../components/analytics/RoleCockpitView';
import TreasuryAccountsAndTransactions from '../components/analytics/TreasuryAccountsAndTransactions';
import DashboardViewSkeleton from '../components/analytics/DashboardViewSkeleton';
import {
  PeriodFilter as PeriodFilterType,
  getDashboardStats,
  getRaciMetrics,
  getRoleCockpit,
} from '../services/apiStatistic/apiAnalytics';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import { Building2 } from 'lucide-react';
import { ErpSelect, PageHeader, TabBar, TabItem } from '../components/ui';

type AnalyticsView =
  | 'cockpit'
  | 'dashboard'
  | 'banks'
  | 'safe'
  | 'cash'
  | 'expenseBox';

const Analytics: React.FC = () => {
  const { t } = useI18n();
  const { user, subsidiary } = useAuth();
  const effectiveRole = user?.activeRole ?? user?.userRole;

  const isExecutiveOrFinance =
    effectiveRole === UserRole.SUPER_ADMIN ||
    effectiveRole === UserRole.ADMIN ||
    effectiveRole === UserRole.FINANCIAL_DIRECTOR;

  const hasGlobalScope =
    effectiveRole === UserRole.SUPER_ADMIN ||
    effectiveRole === UserRole.FINANCIAL_DIRECTOR;

  const canViewRaciMetrics =
    isExecutiveOrFinance ||
    effectiveRole === UserRole.PRODUCTION_DIRECTOR ||
    effectiveRole === UserRole.HR_MANAGER;

  const [activeTab, setActiveTab] = useState<AnalyticsView>('cockpit');
  const [selectedSubsidiaryId, setSelectedSubsidiaryId] = useState('');
  const [selectedPeriod, setSelectedPeriod] =
    useState<PeriodFilterType>('last_30_days');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const isCustomPeriodValid =
    selectedPeriod !== 'custom' || (!!startDate && !!endDate && startDate <= endDate);

  const handlePeriodChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newPeriod = e.target.value as PeriodFilterType;
    setSelectedPeriod(newPeriod);
    if (newPeriod !== 'custom') {
      setStartDate('');
      setEndDate('');
    }
  };

  const handleStartDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedPeriod('custom');
    setStartDate(e.target.value);
  };

  const handleEndDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedPeriod('custom');
    setEndDate(e.target.value);
  };

  const queryParams = useMemo(
    () => ({
      period: selectedPeriod,
      startDate: selectedPeriod === 'custom' && startDate ? startDate : undefined,
      endDate: selectedPeriod === 'custom' && endDate ? endDate : undefined,
    }),
    [selectedPeriod, startDate, endDate],
  );

  const effectiveSubsidiaryId = selectedSubsidiaryId || undefined;

  const { data: subsidiariesList } = useQuery({
    queryKey: ['subsidiaries'],
    queryFn: getSubsidiaries,
    enabled: hasGlobalScope,
    staleTime: 5 * 60 * 1000,
  });

  const { data: cockpitData, isLoading: isLoadingCockpit } = useQuery({
    queryKey: ['roleCockpit', effectiveRole, effectiveSubsidiaryId],
    queryFn: () => getRoleCockpit(effectiveSubsidiaryId),
    enabled: activeTab === 'cockpit',
  });

  const { data: raciMetrics } = useQuery({
    queryKey: ['raciMetrics', effectiveRole, effectiveSubsidiaryId],
    queryFn: () => getRaciMetrics(effectiveSubsidiaryId),
    enabled: activeTab === 'cockpit' && canViewRaciMetrics,
  });

  const { data: dashboardData, isLoading: isLoadingDashboard } = useQuery({
    queryKey: ['dashboardStats', queryParams, effectiveSubsidiaryId],
    queryFn: () => getDashboardStats(queryParams, effectiveSubsidiaryId),
    enabled:
      isExecutiveOrFinance &&
      activeTab === 'dashboard' &&
      isCustomPeriodValid,
  });

  const renderActiveView = () => {
    if (
      activeTab === 'dashboard' &&
      selectedPeriod === 'custom' &&
      (!startDate || !endDate || startDate > endDate)
    ) {
      return (
        <div className="p-6 text-center text-slate-500">
          {t('analytics.periods.selectDates')}
        </div>
      );
    }

    if (activeTab === 'cockpit') {
      if (isLoadingCockpit) return <DashboardViewSkeleton />;
      return cockpitData ? (
        <RoleCockpitView cockpit={cockpitData} raciMetrics={raciMetrics} />
      ) : null;
    }

    if (activeTab === 'dashboard' && isLoadingDashboard) {
      return <DashboardViewSkeleton />;
    }

    if (!subsidiary && !isExecutiveOrFinance) return null;

    const targetSub = subsidiary!;

    switch (activeTab) {
      case 'dashboard':
        return dashboardData ? (
          <DashboardView
            data={dashboardData}
            onNavigateTab={(tab) => setActiveTab(tab as AnalyticsView)}
          />
        ) : null;
      case 'banks':
        return (
          <TreasuryAccountsAndTransactions
            subsidiary={targetSub}
            accountType={AccountType.BANQUE}
            title={t('analytics.tabs.banks')}
            period={selectedPeriod}
            startDate={startDate || undefined}
            endDate={endDate || undefined}
          />
        );
      case 'safe':
        return (
          <TreasuryAccountsAndTransactions
            subsidiary={targetSub}
            accountType={AccountType.SAFE}
            title={t('analytics.tabs.safe')}
            period={selectedPeriod}
            startDate={startDate || undefined}
            endDate={endDate || undefined}
          />
        );
      case 'cash':
        return (
          <TreasuryAccountsAndTransactions
            subsidiary={targetSub}
            accountType={AccountType.CASH_REGISTER}
            title={t('analytics.tabs.cash')}
            period={selectedPeriod}
            startDate={startDate || undefined}
            endDate={endDate || undefined}
          />
        );
      case 'expenseBox':
        return (
          <TreasuryAccountsAndTransactions
            subsidiary={targetSub}
            accountType={AccountType.EXPENSE_BOX}
            title={t('analytics.tabs.expenseBox')}
            period={selectedPeriod}
            startDate={startDate || undefined}
            endDate={endDate || undefined}
          />
        );
      default:
        return null;
    }
  };

  const TABS: TabItem<AnalyticsView>[] = isExecutiveOrFinance
    ? [
        { value: 'cockpit', label: t('cockpit.title') },
        { value: 'dashboard', label: t('analytics.tabs.dashboard') },
        { value: 'banks', label: t('analytics.tabs.banks') },
        { value: 'safe', label: t('analytics.tabs.safe') },
        { value: 'cash', label: t('analytics.tabs.cash') },
        { value: 'expenseBox', label: t('analytics.tabs.expenseBox') },
      ]
    : [{ value: 'cockpit', label: t('cockpit.title') }];

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[
          { label: t('cockpit.title') },
          { label: t('analytics.title') },
        ]}
        title={t('cockpit.title')}
        subtitle={t('analytics.subtitle')}
        actions={
          <>
            {hasGlobalScope && subsidiariesList && subsidiariesList.length > 0 && (
              <ErpSelect
                ariaLabel={t('analytics.allSubsidiaries')}
                value={selectedSubsidiaryId}
                onChange={setSelectedSubsidiaryId}
                leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
                options={[
                  { value: '', label: t('analytics.allSubsidiaries') },
                  ...subsidiariesList.map((s) => ({
                    value: s.id,
                    label: s.subsidiaryName,
                  })),
                ]}
                className="min-w-[195px]"
              />
            )}
            {isExecutiveOrFinance && activeTab !== 'cockpit' && (
              <PeriodFilter
                period={selectedPeriod}
                onPeriodChange={handlePeriodChange}
                startDate={startDate}
                onStartDateChange={handleStartDateChange}
                endDate={endDate}
                onEndDateChange={handleEndDateChange}
              />
            )}
          </>
        }
      >
        {TABS.length > 1 && (
          <TabBar tabs={TABS} active={activeTab} onChange={setActiveTab} />
        )}
      </PageHeader>

      <div>{renderActiveView()}</div>
    </div>
  );
};

export default Analytics;
