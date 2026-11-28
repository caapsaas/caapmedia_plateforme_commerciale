import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import PeriodFilter from '../components/filters/PeriodFilter';
import SalesAnalysisView from '../components/analytics/SalesAnalysisView';
import SalesAnalysisViewSkeleton from '../components/analytics/SalesAnalysisViewSkeleton';
import { getSalesAnalysis, PeriodFilter as PeriodFilterType } from '../services/apiStatistic/apiAnalytics';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import { Building2 } from 'lucide-react';
import { ErpSelect, PageHeader } from '../components/ui';

// Page autonome "Analyse des ventes" — extraite de l'onglet 'sales' qui
// vivait auparavant dans Analytics.tsx (désormais dédiée à l'onglet
// "Analyse" : Tableau de bord/Banque/Coffre/Caisse/Caisse dépense), même
// structure sidebar que gmo (Tableau de bord > Analyse des Ventes).
const SalesAnalysisPage: React.FC = () => {
    const { t } = useI18n();
    const { user } = useAuth();
    const effectiveRole = user?.activeRole ?? user?.userRole;
    const hasGlobalScope = effectiveRole === UserRole.SUPER_ADMIN || effectiveRole === UserRole.FINANCIAL_DIRECTOR;
    const [selectedSubsidiaryId, setSelectedSubsidiaryId] = useState('');
    const [selectedPeriod, setSelectedPeriod] = useState<PeriodFilterType>('last_30_days');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    const isCustomPeriodValid = selectedPeriod !== 'custom' || (!!startDate && !!endDate && startDate <= endDate);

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

    const queryParams = {
        period: selectedPeriod,
        startDate: selectedPeriod === 'custom' && startDate ? startDate : undefined,
        endDate: selectedPeriod === 'custom' && endDate ? endDate : undefined,
    };

    const effectiveSubsidiaryId = selectedSubsidiaryId || undefined;

    const { data: subsidiariesList } = useQuery({
        queryKey: ['subsidiaries'],
        queryFn: getSubsidiaries,
        enabled: hasGlobalScope,
        staleTime: 5 * 60 * 1000,
    });

    const { data: salesAnalysisData, isLoading } = useQuery({
        queryKey: ['salesAnalysis', queryParams, effectiveSubsidiaryId],
        queryFn: () => getSalesAnalysis(queryParams, effectiveSubsidiaryId),
        enabled: isCustomPeriodValid,
    });

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[
                    { label: 'Cockpit', to: '/dashboard' },
                    { label: t('analytics.tabs.salesAnalysis') },
                ]}
                title={t('analytics.tabs.salesAnalysis')}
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
                                    ...subsidiariesList.map(s => ({ value: s.id, label: s.subsidiaryName })),
                                ]}
                                className="min-w-[195px]"
                            />
                        )}
                        <PeriodFilter
                            period={selectedPeriod}
                            onPeriodChange={handlePeriodChange}
                            startDate={startDate}
                            onStartDateChange={handleStartDateChange}
                            endDate={endDate}
                            onEndDateChange={handleEndDateChange}
                        />
                    </>
                }
            />

            <div>
                {selectedPeriod === 'custom' && (!startDate || !endDate || startDate > endDate) ? (
                    <div className="p-6 text-center text-slate-500">{t('analytics.periods.selectDates')}</div>
                ) : isLoading ? (
                    <SalesAnalysisViewSkeleton />
                ) : salesAnalysisData ? (
                    <SalesAnalysisView data={salesAnalysisData} />
                ) : null}
            </div>
        </div>
    );
};

export default SalesAnalysisPage;
