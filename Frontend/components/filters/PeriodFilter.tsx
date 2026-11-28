import React from 'react';
import { Calendar } from 'lucide-react';
import { useI18n } from '../../i18n';
import { ErpSelect } from '../ui';

interface PeriodFilterProps {
  period: string;
  onPeriodChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  startDate: string;
  onStartDateChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  endDate: string;
  onEndDateChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const PeriodFilter: React.FC<PeriodFilterProps> = ({
  period,
  onPeriodChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
}) => {
  const { t } = useI18n();

  const periodOptions = [
    { value: 'all_time', label: t('filter.allTime') },
    { value: 'this_month', label: t('pnl.thisMonth') },
    { value: 'last_month', label: t('pnl.lastMonth') },
    { value: 'last_7_days', label: t('analytics.periods.seven_days') },
    { value: 'last_30_days', label: t('analytics.periods.thirty_days') },
    { value: 'last_90_days', label: t('analytics.periods.ninety_days') },
    { value: 'this_year', label: t('analytics.periods.year') },
    { value: 'custom', label: t('analytics.periods.custom') },
  ];

  return (
    <div className="flex flex-wrap items-center justify-start md:justify-end gap-3">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-slate-500 shrink-0 hidden sm:inline">
          {t('analytics.periodFilter')} :
        </span>
        <ErpSelect
          ariaLabel={t('analytics.periodFilter')}
          value={period}
          onChange={(nextVal) =>
            onPeriodChange({ target: { value: nextVal } } as React.ChangeEvent<HTMLSelectElement>)
          }
          leadingIcon={<Calendar className="h-3.5 w-3.5 text-slate-400" />}
          options={periodOptions}
          className="min-w-[175px]"
        />
      </div>

      {period === 'custom' && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            id="start-date-filter"
            value={startDate}
            max={endDate || undefined}
            onChange={onStartDateChange}
            className="h-9 bg-white border border-[var(--border-strong)] rounded-[var(--radius-sm)] shadow-2xs px-3 text-left text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40 focus:border-slate-400"
            aria-label={t('analytics.startDate')}
          />
          <span className="text-slate-400 text-xs">→</span>
          <input
            type="date"
            id="end-date-filter"
            value={endDate}
            min={startDate || undefined}
            onChange={onEndDateChange}
            className="h-9 bg-white border border-[var(--border-strong)] rounded-[var(--radius-sm)] shadow-2xs px-3 text-left text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40 focus:border-slate-400"
            aria-label={t('analytics.endDate')}
          />
        </div>
      )}
    </div>
  );
};

export default PeriodFilter;
