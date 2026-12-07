import React, { useState, useMemo } from 'react';
import { Subsidiary, AbsenceRecord, AbsenceType, Employee } from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import IconDownload from '../icons/IconDownload';
import AbsenceFormModal from './AbsenceFormModal';
import ConfirmationModal from '../common/ConfirmationModal';
import { exportToCsv } from '../../utils/csvExporter';
import { exportToPdf } from '../../utils/pdfExporter';
import { formatDate } from '../../utils/dateFormatter';
import IconPrint from '../icons/IconPrint';
import IconExport from '../icons/IconExport';
import IconPdf from '../icons/IconPdf';
import { UseMutateFunction, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addSubsidiaryHoliday,
  deleteSubsidiaryHoliday,
  generateDailyAbsences,
  getSubsidiaryCalendar,
  saveSubsidiaryWorkingDays,
} from '../../services/apihr/apiAbsences';
import { api } from '../../services/api';
import {
  RefreshCw,
  Search,
  Filter,
  X,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CalendarOff,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import { ErpSelect } from '../ui';

interface AbsenceManagementProps {
  subsidiary: Subsidiary;
  employees: Employee[];
  absences: AbsenceRecord[];
  isLoading?: boolean;
  onSave: UseMutateFunction<AbsenceRecord, Error, Partial<AbsenceRecord>, unknown>;
  onDelete: UseMutateFunction<AbsenceRecord, Error, string, unknown>;
}

const TYPE_OPTIONS = [
  { value: 'ALL', translationKey: 'hr.absences.filters.allTypes' },
  { value: 'JUSTIFIED', translationKey: 'hr.absences.filters.justified' },
  { value: 'UNJUSTIFIED', translationKey: 'hr.absences.filters.unjustified' },
] as const;

const AbsenceManagement: React.FC<AbsenceManagementProps> = ({
  subsidiary,
  employees,
  absences = [],
  isLoading = false,
  onSave,
  onDelete,
}) => {
  const { t, language } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const calendarQueryKey = ['absence-calendar', subsidiary.id];
  const { data: subsidiaryCalendar } = useQuery({
    queryKey: calendarQueryKey,
    queryFn: () => getSubsidiaryCalendar(subsidiary.id),
  });
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const workingDaysMutation = useMutation({
    mutationFn: (workingDays: number[]) => saveSubsidiaryWorkingDays(subsidiary.id, workingDays),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: calendarQueryKey }),
    onError: () => toast.error(t('hr.absences.calendar.calendarError'), t('hr.absences.calendar.calendarErrorHelp')),
  });
  const addHolidayMutation = useMutation({
    mutationFn: () => addSubsidiaryHoliday(subsidiary.id, { date: holidayDate, name: holidayName }),
    onSuccess: () => {
      setHolidayDate('');
      setHolidayName('');
      queryClient.invalidateQueries({ queryKey: calendarQueryKey });
      toast.success(t('hr.absences.calendar.holidayAdded'), t('hr.absences.calendar.holidayAddedHelp'));
    },
    onError: () => toast.error(t('hr.absences.calendar.holidayError'), t('hr.absences.calendar.holidayErrorHelp')),
  });
  const removeHolidayMutation = useMutation({
    mutationFn: (holidayId: string) => deleteSubsidiaryHoliday(subsidiary.id, holidayId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: calendarQueryKey }),
    onError: () => toast.error(t('hr.absences.calendar.deleteHolidayError'), t('hr.absences.calendar.deleteHolidayErrorHelp')),
  });

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingAbsence, setEditingAbsence] = useState<AbsenceRecord | null>(null);
  const [deletingAbsence, setDeletingAbsence] = useState<AbsenceRecord | null>(null);
  const [generatingAbsences, setGeneratingAbsences] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | AbsenceType>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const today = new Date();
  const [calendarMonth, setCalendarMonth] = useState(today.getMonth());
  const [calendarYear, setCalendarYear] = useState(today.getFullYear());
  const [selectedDay, setSelectedDay] = useState('');
  const [showAllPeriods, setShowAllPeriods] = useState(false);

  const datePart = (value: string | undefined | null) => value ? value.slice(0, 10) : '';
  const monthStart = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-01`;
  const monthEnd = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(new Date(calendarYear, calendarMonth + 1, 0).getDate()).padStart(2, '0')}`;
  const monthAbsences = useMemo(() => absences.filter((record) =>
    datePart(record.endDate) >= monthStart && datePart(record.startDate) <= monthEnd,
  ), [absences, monthStart, monthEnd]);
  const dayCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    monthAbsences.forEach((record) => {
      const start = new Date(`${datePart(record.startDate)}T12:00:00`);
      const end = new Date(`${datePart(record.endDate)}T12:00:00`);
      for (const day = new Date(Math.max(start.getTime(), new Date(`${monthStart}T12:00:00`).getTime())); day <= end && day <= new Date(`${monthEnd}T12:00:00`); day.setDate(day.getDate() + 1)) {
        const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        counts[key] = (counts[key] || 0) + 1;
      }
    });
    return counts;
  }, [monthAbsences, monthStart, monthEnd]);
  const calendarCells = useMemo(() => {
    const offset = (new Date(calendarYear, calendarMonth, 1).getDay() + 6) % 7;
    return [...Array(offset).fill(null), ...Array.from({ length: new Date(calendarYear, calendarMonth + 1, 0).getDate() }, (_, i) => i + 1)];
  }, [calendarMonth, calendarYear]);
  const holidayDates = useMemo(
    () => new Set((subsidiaryCalendar?.holidays || []).map((holiday) => datePart(holiday.date))),
    [subsidiaryCalendar?.holidays],
  );
  const weekdayOptions = [
    { value: 1, label: t('hr.absences.calendar.weekdays.0') }, { value: 2, label: t('hr.absences.calendar.weekdays.1') },
    { value: 3, label: t('hr.absences.calendar.weekdays.2') }, { value: 4, label: t('hr.absences.calendar.weekdays.3') },
    { value: 5, label: t('hr.absences.calendar.weekdays.4') }, { value: 6, label: t('hr.absences.calendar.weekdays.5') },
    { value: 0, label: t('hr.absences.calendar.weekdays.6') },
  ];

  // Mutation génération auto des absences
  const generateMutation = useMutation({
    mutationFn: () => generateDailyAbsences(subsidiary.id),
    onSuccess: (result) => {
      toast.success(t('hr.absences.feedback.generationComplete'), result.message);
      queryClient.invalidateQueries({ queryKey: ['absence-records'] });
      handleCloseModals();
    },
    onError: (error: any) => {
      toast.error(
        t('hr.absences.feedback.generationError'),
        error?.response?.data?.message ||
          t('hr.absences.feedback.generationErrorHelp'),
      );
      handleCloseModals();
    },
  });

  const filteredAbsences = useMemo(() => {
    return absences.filter((record) => {
      // Filtre recherche
      const searchLower = searchTerm.toLowerCase();
      const matchesSearch =
        !searchLower ||
        record.employeeName?.toLowerCase().includes(searchLower) ||
        record.reason?.toLowerCase().includes(searchLower) ||
        record.startDate?.includes(searchTerm) ||
        record.endDate?.includes(searchTerm);

      // Filtre type
      const matchesType =
        typeFilter === 'ALL' || record.typeAbsence === typeFilter;

      // Helper pour extraire la date au format YYYY-MM-DD
      const getDatePart = (dateStr: string | undefined | null): string => {
        if (!dateStr) return '';
        // Si la date contient un T, on prend la partie avant
        if (dateStr.includes('T')) return dateStr.split('T')[0];
        // Sinon on retourne la date telle quelle (déjà au format YYYY-MM-DD)
        return dateStr;
      };

      const startDate = getDatePart(record.startDate);
      const endDate = getDatePart(record.endDate);
      const hasDateRange = Boolean(dateFrom || dateTo);
      const matchesCalendarPeriod = selectedDay
        ? startDate <= selectedDay && endDate >= selectedDay
        : showAllPeriods || hasDateRange || (endDate >= monthStart && startDate <= monthEnd);

      // Filtre date début
      const matchesDateFrom = !dateFrom || endDate >= dateFrom;

      // Filtre date fin
      const matchesDateTo = !dateTo || startDate <= dateTo;

      return matchesSearch && matchesType && matchesDateFrom && matchesDateTo && matchesCalendarPeriod;
    }).sort((a, b) => datePart(b.startDate).localeCompare(datePart(a.startDate)));
  }, [absences, searchTerm, typeFilter, dateFrom, dateTo, selectedDay, showAllPeriods, monthStart, monthEnd]);
  const { pageItems: pageAbsences, meta: absencesMeta, setPage } = useClientPagination(filteredAbsences);

  const hasActiveFilters =
    searchTerm !== '' || !showAllPeriods ||
    typeFilter !== 'ALL' || selectedDay !== '' ||
    dateFrom !== '' ||
    dateTo !== '';

  const clearFilters = () => {
    setSearchTerm('');
    setTypeFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setSelectedDay('');
    setShowAllPeriods(false);
  };

  const absenceStats = useMemo(() => {
    const justified = monthAbsences.filter(
      (a) => a.typeAbsence === AbsenceType.JUSTIFIED,
    ).length;
    const unjustified = monthAbsences.filter(
      (a) => a.typeAbsence === AbsenceType.UNJUSTIFIED,
    ).length;
    const total = monthAbsences.length;

    return { justified, unjustified, total };
  }, [monthAbsences]);
  const globalStats = useMemo(() => ({
    total: absences.length,
    justified: absences.filter((a) => a.typeAbsence === AbsenceType.JUSTIFIED).length,
    unjustified: absences.filter((a) => a.typeAbsence === AbsenceType.UNJUSTIFIED).length,
  }), [absences]);

  const handleOpenAddModal = () => {
    setEditingAbsence(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEditModal = (absence: AbsenceRecord) => {
    setEditingAbsence(absence);
    setIsFormModalOpen(true);
  };

  const handleOpenDeleteModal = (absence: AbsenceRecord) => {
    setDeletingAbsence(absence);
  };

  const handleCloseModals = () => {
    setIsFormModalOpen(false);
    setDeletingAbsence(null);
    setEditingAbsence(null);
    setGeneratingAbsences(false);
  };

  const handleSaveAbsence = (absenceData: Partial<AbsenceRecord>) => {
    try {
      onSave(absenceData);
      toast.success(
        t('hr.absences.feedback.savedTitle'),
        t(editingAbsence ? 'hr.absences.feedback.updated' : 'hr.absences.feedback.added'),
      );
      handleCloseModals();
    } catch (error) {
      toast.error(
        t('hr.absences.feedback.saveError'),
        t('hr.absences.feedback.saveErrorHelp'),
      );
    }
  };

  const handleDeleteAbsence = () => {
    try {
      if (deletingAbsence) {
        onDelete(deletingAbsence.id);
        toast.success(
          t('hr.absences.feedback.deletedTitle'),
          t('hr.absences.feedback.deleted'),
        );
        handleCloseModals();
      }
    } catch (error) {
      toast.error(
        t('hr.absences.feedback.deleteError'),
        t('hr.absences.feedback.deleteErrorHelp'),
      );
    }
  };

  const handleGenerateDaily = () => {
    setGeneratingAbsences(true);
  };

  const handleConfirmGenerateDaily = () => {
    generateMutation.mutate();
  };

  const getTypeClass = (type: AbsenceType) => {
    switch (type) {
      case AbsenceType.JUSTIFIED:
        return 'bg-lime-100 text-lime-800';
      case AbsenceType.UNJUSTIFIED:
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-slate-100 text-slate-800';
    }
  };

  const handlePrint = () => {
    window.print();
    toast.info(t('hr.absences.feedback.printStarted'), t('hr.absences.feedback.printHelp'));
  };

  const handleExportCsv = () => {
    try {
      const headers = [
        { key: 'employeeName', label: t('hr.absences.table.employee') },
        { key: 'typeAbsence', label: t('hr.absences.table.type') },
        { key: 'startDate', label: t('hr.absences.table.startDate') },
        { key: 'endDate', label: t('hr.absences.table.endDate') },
        { key: 'reason', label: t('hr.absences.table.reason') },
      ];
      const data = absences.map((r) => ({
        ...r,
        typeAbsence: t(`hr.absenceType.${r.typeAbsence}`),
      }));
      exportToCsv('registre_absences', headers, data);
      toast.success(
        t('hr.absences.feedback.csvExported'),
        t('hr.absences.feedback.exportHelp'),
      );
    } catch (error) {
      toast.error(
        t('hr.absences.feedback.exportError'),
        t('hr.absences.feedback.csvExportErrorHelp'),
      );
    }
  };

  const handleExportPdf = () => {
    try {
      const headers = [
        { key: 'employeeName', label: t('hr.absences.table.employee') },
        { key: 'typeAbsence', label: t('hr.absences.table.type') },
        { key: 'startDate', label: t('hr.absences.table.startDate') },
        { key: 'endDate', label: t('hr.absences.table.endDate') },
        { key: 'reason', label: t('hr.absences.table.reason') },
      ];
      const data = absences.map((r) => ({
        ...r,
        typeAbsence: t(`hr.absenceType.${r.typeAbsence}`),
      }));
      exportToPdf(t('hr.absences.title'), headers, data, 'absences');
      toast.success(
        t('hr.absences.feedback.pdfExported'),
        t('hr.absences.feedback.exportHelp'),
      );
    } catch (error) {
      toast.error(
        t('hr.absences.feedback.exportError'),
        t('hr.absences.feedback.pdfExportErrorHelp'),
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="rounded-[var(--radius-lg)] bg-white p-5 sm:p-6 border border-[var(--border)] shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              {t('hr.absences.title')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(
                new Date(calendarYear, calendarMonth, 1),
              )}
              {' · '}
              {globalStats.total} absence(s) au cumul
            </p>
          </div>
          <div className="flex items-center gap-2 no-print flex-wrap">
            <button
              onClick={handleGenerateDaily}
              disabled={generateMutation.isPending}
              className="h-9 flex items-center gap-2 rounded-[var(--radius-md)] border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              title={t('hr.absences.actions.generateTooltip')}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  generateMutation.isPending ? 'animate-spin' : ''
                }`}
              />
              <span>
                {generateMutation.isPending
                  ? t('hr.absences.actions.generating')
                  : t('hr.absences.actions.generateDaily')}
              </span>
            </button>

            <button
              onClick={handleOpenAddModal}
              className="h-9 flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-foreground)] shadow-2xs transition-[filter] hover:brightness-95"
            >
              <IconPlus className="h-4 w-4" />
              <span>{t('hr.absences.add')}</span>
            </button>
            <button
              onClick={handlePrint}
              className="h-9 w-9 inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded-[var(--radius-md)] transition-colors"
              aria-label={t('common.print')}
              title={t('common.print')}
            >
              <IconPrint className="h-4 w-4" />
            </button>
            <button
              onClick={handleExportCsv}
              className="h-9 w-9 inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded-[var(--radius-md)] transition-colors"
              aria-label={t('common.export')}
              title={t('common.export')}
            >
              <IconExport className="h-4 w-4" />
            </button>
            <button
              onClick={handleExportPdf}
              className="h-9 w-9 inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 rounded-[var(--radius-md)] transition-colors"
              aria-label={t('common.exportPdf')}
              title={t('common.exportPdf')}
            >
              <IconPdf className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bandeau KPI sobre & interactif (directement en haut) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 no-print">
        <button
          type="button"
          onClick={() => {
            setTypeFilter('ALL');
            setSelectedDay('');
          }}
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            typeFilter === 'ALL'
              ? 'border-[var(--brand)] ring-1 ring-[var(--brand)]/25'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 truncate">
              {t('common.total')} · {t('hr.absences.calendar.thisMonth')}
            </span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-[var(--brand-soft)] text-[var(--brand-text)] inline-flex items-center justify-center shrink-0">
              <CalendarOff className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {absenceStats.total}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {globalStats.total} enregistrée(s) au cumul
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setTypeFilter((cur) =>
              cur === AbsenceType.JUSTIFIED ? 'ALL' : AbsenceType.JUSTIFIED,
            )
          }
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            typeFilter === AbsenceType.JUSTIFIED
              ? 'border-emerald-600 ring-1 ring-emerald-600/20'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 truncate">
              {t('hr.absences.calendar.justified')}
            </span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-emerald-50 text-emerald-700 inline-flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {absenceStats.justified}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {absenceStats.total > 0
              ? Math.round((absenceStats.justified / absenceStats.total) * 100)
              : 0}
            % du mois · {globalStats.justified} cumul
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setTypeFilter((cur) =>
              cur === AbsenceType.UNJUSTIFIED ? 'ALL' : AbsenceType.UNJUSTIFIED,
            )
          }
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            typeFilter === AbsenceType.UNJUSTIFIED
              ? 'border-red-600 ring-1 ring-red-600/20'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 truncate">
              {t('hr.absences.calendar.unjustified')}
            </span>
            <span
              className={`h-7 w-7 rounded-[var(--radius-sm)] inline-flex items-center justify-center shrink-0 ${
                absenceStats.unjustified > 0
                  ? 'bg-red-50 text-red-600'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums tracking-tight ${
              absenceStats.unjustified > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {absenceStats.unjustified}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {globalStats.unjustified} cumul · Cliquer pour filtrer
          </p>
        </button>

        <div className="rounded-[var(--radius-lg)] bg-white border border-[var(--border)] p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 truncate">
              Jours ouvrés & fériés
            </span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-slate-100 text-slate-600 inline-flex items-center justify-center shrink-0">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {subsidiaryCalendar?.workingDays?.length ?? 5} j/sem
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {(subsidiaryCalendar?.holidays || []).length} jour(s) férié(s) configuré(s)
          </p>
        </div>
      </div>

      {/* Registre des absences (directement sous les KPIs) */}
      <div className="rounded-[var(--radius-lg)] bg-white p-5 sm:p-6 border border-[var(--border)] shadow-2xs">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900 mb-1">
            {t('hr.absences.registry.title')}
          </h2>
          <p className="text-xs text-slate-500">
            {t('hr.absences.registry.subtitle')}
          </p>
        </div>
        <div className="no-print mb-5 space-y-3 rounded-[var(--radius-md)] border border-slate-100 bg-slate-50/70 p-4">
          <div className="flex flex-col gap-3 xl:flex-row">
            <div className="relative min-w-48 flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="search"
                aria-label={t('hr.absences.filters.searchPlaceholder')}
                placeholder={t('hr.absences.filters.searchPlaceholder')}
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                className="h-9 w-full rounded-[var(--radius-md)] border border-slate-200 bg-white pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
              />
            </div>
            <ErpSelect<'ALL' | AbsenceType>
              ariaLabel={t('hr.absences.filters.allTypes')}
              value={typeFilter}
              onChange={(val) => setTypeFilter(val)}
              leadingIcon={<Filter className="w-4 h-4" />}
              options={TYPE_OPTIONS.map((option) => ({
                value: option.value as 'ALL' | AbsenceType,
                label: t(option.translationKey),
              }))}
              size="sm"
              className="min-w-[180px]"
            />
            <label className="h-9 flex items-center gap-2 rounded-[var(--radius-md)] border border-slate-200 bg-white px-3 text-xs text-slate-700">
              <span>{t('hr.absences.filters.fromDate')}</span>
              <input
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(event) => setDateFrom(event.target.value)}
                className="min-w-0 text-xs focus:outline-none"
              />
            </label>
            <label className="h-9 flex items-center gap-2 rounded-[var(--radius-md)] border border-slate-200 bg-white px-3 text-xs text-slate-700">
              <span>{t('hr.absences.filters.toDate')}</span>
              <input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(event) => setDateTo(event.target.value)}
                className="min-w-0 text-xs focus:outline-none"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={showAllPeriods}
                onClick={() => { setShowAllPeriods((current) => !current); setSelectedDay(''); }}
                className={`h-8 rounded-[var(--radius-sm)] border px-3 text-xs transition-colors ${showAllPeriods ? 'border-[#D9F19C] bg-[var(--brand-soft)] font-semibold text-[var(--brand-text)]' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'}`}
              >
                {t('hr.absences.filters.allPeriods')}
              </button>
              {!showAllPeriods && !dateFrom && !dateTo && (
                <span className="text-xs text-slate-500">{t('hr.absences.filters.calendarPeriod', { month: new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(new Date(calendarYear, calendarMonth, 1)) })}</span>
              )}
              {selectedDay && <span className="text-xs text-slate-500">{t('hr.absences.filters.selectedDate', { date: selectedDay })}</span>}
            </div>
            <div className="flex items-center gap-4">
              <p className="text-xs text-slate-500 tabular-nums">
                {t('hr.absences.results.count', { count: filteredAbsences.length })}
                {hasActiveFilters && absences.length > 0 ? ` ${t('hr.absences.results.ofTotal', { total: absences.length })}` : ''}
              </p>
              {hasActiveFilters && (
                <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-800">
                  <X className="h-3.5 w-3.5" />{t('hr.absences.filters.reset')}
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left text-slate-700">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-6 py-3">
                  {t('hr.absences.table.employee')}
                </th>
                <th scope="col" className="px-6 py-3">
                  {t('hr.absences.table.type')}
                </th>
                <th scope="col" className="px-6 py-3">
                  {t('hr.absences.table.startDate')}
                </th>
                <th scope="col" className="px-6 py-3">
                  {t('hr.absences.table.endDate')}
                </th>
                <th scope="col" className="px-6 py-3">
                  {t('hr.absences.table.reason')}
                </th>
                <th scope="col" className="px-6 py-3 text-center no-print">
                  {t('hr.absences.table.document')}
                </th>
                <th scope="col" className="px-6 py-3 text-center no-print">
                  {t('common.actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <TableSkeleton rows={7} columns={7} />
              ) : filteredAbsences.length > 0 ? (
                pageAbsences.map((record) => (
                  <tr
                    key={record.id}
                    className="border-b border-[var(--border)] last:border-b-0 hover:bg-slate-50"
                  >
                    <td className="px-6 py-4 font-semibold">
                      {record.employeeName}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-semibold ${getTypeClass(
                          record.typeAbsence,
                        )}`}
                      >
                        {t(`hr.absenceType.${record.typeAbsence}`)}
                      </span>
                    </td>
                    <td className="px-6 py-4 tabular-nums">
                      {formatDate(record.startDate)}
                    </td>
                    <td className="px-6 py-4 tabular-nums">
                      {formatDate(record.endDate)}
                    </td>
                    <td className="px-6 py-4 max-w-xs truncate">
                      {record.reason}
                    </td>
                    <td className="px-6 py-4 text-center no-print">
                      {record.documentUrl ? (
                        <a
                          href={`${api.defaults.baseURL}${record.documentUrl}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center space-x-2 rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-[var(--brand-soft)] hover:text-[var(--brand-text)]"
                        >
                          <IconDownload className="h-4 w-4" />
                          <span>{t('hr.absences.table.download')}</span>
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {t('hr.absences.table.noDocument')}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-center space-x-1 no-print">
                      <button
                        onClick={() => handleOpenEditModal(record)}
                        className="rounded-full p-2 text-slate-500 transition-colors hover:bg-[var(--brand-soft)] hover:text-[var(--brand-text)]"
                        aria-label={t('common.edit')}
                      >
                        <IconEdit className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleOpenDeleteModal(record)}
                        className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-100 rounded-full transition-colors"
                        aria-label={t('common.delete')}
                      >
                        <IconDelete className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7}>
                    <EmptyState icon="inbox" title={t('hr.absences.registry.empty')} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <Pagination meta={absencesMeta} onPageChange={setPage} />
        </div>
      </div>

      {/* Calendrier mensuel & Paramétrage jours ouvrés/fériés côte à côte */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-8 rounded-[var(--radius-lg)] bg-white p-5 sm:p-6 border border-[var(--border)] shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <span className="rounded-[var(--radius-md)] bg-slate-100 p-2.5 text-slate-700">
                <CalendarDays className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-semibold text-slate-900">{t('hr.absences.calendar.title')}</h2>
                <p className="text-xs text-slate-500">{t('hr.absences.calendar.subtitle')}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => { const d = new Date(calendarYear, calendarMonth - 1, 1); setCalendarMonth(d.getMonth()); setCalendarYear(d.getFullYear()); setSelectedDay(''); setShowAllPeriods(false); }} className="p-2 rounded-[var(--radius-sm)] border border-slate-200 hover:bg-slate-50" aria-label={t('hr.absences.calendar.previousMonth')}><ChevronLeft className="w-4 h-4" /></button>
              <ErpSelect<number>
                ariaLabel={t('hr.absences.calendar.month')}
                value={calendarMonth}
                onChange={(val) => { setCalendarMonth(Number(val)); setSelectedDay(''); setShowAllPeriods(false); }}
                options={Array.from({ length: 12 }, (_, m) => ({
                  value: m,
                  label: new Intl.DateTimeFormat(language, { month: 'long' }).format(new Date(2024, m, 1)),
                }))}
                size="sm"
                className="min-w-[140px]"
              />
              <ErpSelect<number>
                ariaLabel={t('hr.absences.calendar.year')}
                value={calendarYear}
                onChange={(val) => { setCalendarYear(Number(val)); setSelectedDay(''); setShowAllPeriods(false); }}
                options={Array.from({ length: 9 }, (_, i) => calendarYear - 4 + i).map((year) => ({
                  value: year,
                  label: String(year),
                }))}
                size="sm"
                className="min-w-[100px]"
              />
              <button type="button" onClick={() => { const d = new Date(calendarYear, calendarMonth + 1, 1); setCalendarMonth(d.getMonth()); setCalendarYear(d.getFullYear()); setSelectedDay(''); setShowAllPeriods(false); }} className="p-2 rounded-[var(--radius-sm)] border border-slate-200 hover:bg-slate-50" aria-label={t('hr.absences.calendar.nextMonth')}><ChevronRight className="w-4 h-4" /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 mb-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-400">{weekdayOptions.map((day) => <div key={day.value} className="py-2">{day.label}</div>)}</div>
          <div className="grid grid-cols-7 gap-1.5">{calendarCells.map((day, index) => {
            if (!day) return <div key={`empty-${index}`} />;
            const key = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const count = dayCounts[key] || 0;
            const selected = selectedDay === key;
            const holiday = holidayDates.has(key);
            const working = subsidiaryCalendar?.workingDays.includes(new Date(`${key}T00:00:00.000Z`).getUTCDay()) ?? true;
            return <button key={key} type="button" onClick={() => setSelectedDay(selected ? '' : key)} className={`min-h-[54px] rounded-[var(--radius-sm)] border p-1.5 text-left transition ${selected ? 'border-[#8FB300] bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]/30' : holiday ? 'border-slate-200 bg-slate-50 hover:border-slate-300' : count ? 'border-lime-200 bg-lime-50/60 hover:border-lime-300' : 'border-slate-100 hover:bg-slate-50'}`}><span className="block text-xs font-semibold tabular-nums text-slate-700">{day}</span>{holiday && <span className="mt-1 block truncate text-[10px] font-semibold text-slate-600">{t('hr.absences.calendar.holidayTag')}</span>}{count > 0 && <span className="mt-1 inline-flex rounded-full bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--brand-text)] tabular-nums">{t('hr.absences.calendar.dayCount', { count })}</span>}{!working && !holiday && <span className="mt-1 block text-[10px] text-slate-400">{t('hr.absences.calendar.restDay')}</span>}</button>;
          })}</div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span><i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-[var(--brand)]" />{t('hr.absences.calendar.absenceDay')}</span><span className="tabular-nums">{t('hr.absences.calendar.monthCount', { count: monthAbsences.length })}</span></div>
        </section>

        <aside className="xl:col-span-4 rounded-[var(--radius-lg)] bg-white p-5 border border-[var(--border)] shadow-2xs space-y-5 no-print">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{t('hr.absences.calendar.workingDaysTitle')}</h3>
            <p className="mt-1 text-xs text-slate-500">{t('hr.absences.calendar.workingDaysHelp')}</p>
            <div className="mt-3 flex flex-wrap gap-2">{weekdayOptions.map((day) => {
              const checked = subsidiaryCalendar?.workingDays.includes(day.value) ?? [1, 2, 3, 4, 5].includes(day.value);
              return <label key={day.value} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-xs font-medium ${checked ? 'border-[#D9F19C] bg-[var(--brand-soft)] text-[var(--brand-text)]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}><input type="checkbox" checked={checked} disabled={workingDaysMutation.isPending || (checked && (subsidiaryCalendar?.workingDays.length || 5) === 1)} onChange={(event) => {
                const current = subsidiaryCalendar?.workingDays ?? [1, 2, 3, 4, 5];
                const next = event.target.checked ? [...current, day.value] : current.filter((value) => value !== day.value);
                workingDaysMutation.mutate(next);
              }} className="accent-[#8FB300]" />{day.label}</label>;
            })}</div>
          </div>
          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold text-slate-900">{t('hr.absences.calendar.holidaysTitle')}</h3>
            <p className="mt-1 text-xs text-slate-500">{t('hr.absences.calendar.holidaysHelp')}</p>
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
                <label className="text-xs text-slate-600">{t('hr.absences.calendar.date')}<input type="date" value={holidayDate} onChange={(event) => setHolidayDate(event.target.value)} className="mt-1 h-9 block w-full rounded-[var(--radius-sm)] border border-slate-200 px-2.5 text-sm" /></label>
                <label className="text-xs text-slate-600">{t('hr.absences.calendar.name')}<input type="text" maxLength={150} value={holidayName} onChange={(event) => setHolidayName(event.target.value)} placeholder={t('hr.absences.calendar.holidayPlaceholder')} className="mt-1 h-9 block w-full rounded-[var(--radius-sm)] border border-slate-200 px-2.5 text-sm" /></label>
              </div>
              <button type="button" disabled={!holidayDate || !holidayName.trim() || addHolidayMutation.isPending} onClick={() => addHolidayMutation.mutate()} className="h-9 w-full rounded-[var(--radius-sm)] bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-foreground)] hover:brightness-95 disabled:opacity-50">{t('hr.absences.calendar.addHoliday')}</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">{(subsidiaryCalendar?.holidays || []).filter((holiday) => datePart(holiday.date).startsWith(`${calendarYear}-`)).map((holiday) => <span key={holiday.id} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700">{formatDate(holiday.date)} · {holiday.name}<button type="button" onClick={() => removeHolidayMutation.mutate(holiday.id)} aria-label={t('hr.absences.calendar.deleteHoliday', { name: holiday.name })} className="ml-1 font-bold text-slate-400 hover:text-red-600">×</button></span>)}</div>
          </div>
        </aside>
      </div>

      {isFormModalOpen && (
        <AbsenceFormModal
          isOpen={isFormModalOpen}
          onClose={handleCloseModals}
          onSave={handleSaveAbsence}
          absence={editingAbsence}
          employees={employees}
          subsidiary={subsidiary}
        />
      )}

      {deletingAbsence && (
        <ConfirmationModal
          isOpen={!!deletingAbsence}
          onClose={handleCloseModals}
          onConfirm={handleDeleteAbsence}
          title={t('hr.absences.confirmations.deleteTitle')}
          message={t('hr.absences.confirmations.deleteMessage', { employee: deletingAbsence.employeeName })}
        />
      )}

      {generatingAbsences && (
        <ConfirmationModal
          isOpen={generatingAbsences}
          onClose={handleCloseModals}
          onConfirm={handleConfirmGenerateDaily}
          title={t('hr.absences.confirmations.generateTitle')}
          message={t('hr.absences.confirmations.generateMessage')}
          confirmButtonText={t('hr.absences.confirmations.generateConfirm')}
          isLoading={generateMutation.isPending}
        />
      )}
    </div>
  );
};

export default AbsenceManagement;
