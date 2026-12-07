import Pagination from '../common/Pagination';
import { usePopup } from '../../context/PopupContext';
import { useClientPagination } from '../../hooks/useClientPagination';
import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Edit3,
  GraduationCap,
  LayoutList,
  Plus,
  Search,
  Table2,
  Target,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import { UserRole } from '../../types';
import { useI18n } from '../../i18n';
import {
  convertPreHireTraining,
  deletePreHireTraining,
  getPreHireTrainings,
  PreHireEmployeeInput,
  PreHireTraining,
  PreHireTrainingInput,
  PreHireTrainingStatus,
  savePreHireTraining,
} from '../../services/apihr/apiPreHireTraining';
import { ErpKpiCard, ErpSelect, SegmentedProgressBar } from '../ui';
import EmptyState from '../ui/EmptyState';

const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  targetPosition: '',
  department: '',
  mentorName: '',
  startDate: today(),
  plannedEndDate: '',
  status: 'PLANNED' as PreHireTrainingStatus,
  progress: 0,
  acquiredClients: 0,
  acquiredProspects: 0,
  evaluation: '',
  outcome: '',
  notes: '',
};
const emptyEmployee = (): PreHireEmployeeInput => ({
  firstName: '',
  lastName: '',
  birthDate: '',
  address: '',
  phone: '',
  email: '',
  nationality: 'Camerounaise',
  socialSecurityNumber: '',
  positions: '',
  department: '',
  hireDate: today(),
  workLocation: '',
  baseSalary: 0,
  bonus: 0,
  gender: 'OTHER',
  contractType: 'CDI',
  status: 'ACTIVE',
  paymentMethod: 'BANK_TRANSFER',
});

const STATUS_BADGE: Record<PreHireTrainingStatus, string> = {
  PLANNED: 'bg-slate-100 text-slate-700 border-slate-200',
  IN_PROGRESS: 'bg-sky-50 text-sky-700 border-sky-200',
  COMPLETED: 'bg-amber-50 text-amber-800 border-amber-200',
  HIRED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  NOT_RETAINED: 'bg-red-50 text-red-700 border-red-200',
  CANCELLED: 'bg-slate-100 text-slate-500 border-slate-200',
};

const PreHireTrainingManagement: React.FC<{
  subsidiaryId: string;
  onConverted: () => void;
}> = ({ subsidiaryId, onConverted }) => {
  const { t, language } = useI18n();
  const { confirmAction } = usePopup();
  const { user } = useAuth();
  const activeRole = user?.activeRole ?? user?.userRole;
  const canManagePreHire =
    activeRole === UserRole.PRE_HIRE_MANAGER ||
    activeRole === UserRole.SUPER_ADMIN ||
    activeRole === UserRole.ADMIN ||
    activeRole === UserRole.HR_MANAGER;
  const client = useQueryClient();

  const [editing, setEditing] = useState<PreHireTraining | null>(null);
  const [converting, setConverting] = useState<PreHireTraining | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [employeeForm, setEmployeeForm] =
    useState<PreHireEmployeeInput>(emptyEmployee());
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | PreHireTrainingStatus>('ALL');
  const [viewMode, setViewMode] = useState<'list' | 'table'>('list');

  const closeForm = () => {
    setEditing(null);
    setForm(emptyForm);
    setError('');
  };
  const openCreate = () => {
    closeForm();
    setEditing({ id: '' } as PreHireTraining);
  };
  const closeConversion = () => {
    setConverting(null);
    setEmployeeForm(emptyEmployee());
    setError('');
  };

  const { data = [], isLoading } = useQuery({
    queryKey: ['pre-hire-training', subsidiaryId],
    queryFn: () => getPreHireTrainings(subsidiaryId),
  });

  const refresh = () => {
    client.invalidateQueries({ queryKey: ['pre-hire-training', subsidiaryId] });
    client.invalidateQueries({ queryKey: ['employees'] });
  };

  const save = useMutation({
    mutationFn: (input: PreHireTrainingInput) =>
      savePreHireTraining(input, editing?.id || undefined),
    onSuccess: () => {
      refresh();
      closeForm();
    },
  });
  const remove = useMutation({
    mutationFn: deletePreHireTraining,
    onSuccess: refresh,
  });
  const convert = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: PreHireEmployeeInput;
    }) => convertPreHireTraining(id, input),
    onSuccess: () => {
      refresh();
      closeConversion();
      onConverted();
    },
  });

  const startEdit = (record: PreHireTraining) => {
    setError('');
    setEditing(record);
    setForm({
      ...emptyForm,
      ...record,
      email: record.email || '',
      department: record.department || '',
      mentorName: record.mentorName || '',
      startDate: record.startDate.slice(0, 10),
      plannedEndDate: record.plannedEndDate?.slice(0, 10) || '',
      evaluation: record.evaluation || '',
      outcome: record.outcome || '',
      notes: record.notes || '',
    });
  };

  const openConversion = (record: PreHireTraining) => {
    setConverting(record);
    setEmployeeForm({
      ...emptyEmployee(),
      firstName: record.firstName,
      lastName: record.lastName,
      email: record.email || '',
      phone: record.phone,
      positions: record.targetPosition,
      department: record.department || '',
      workLocation: record.subsidiary?.subsidiaryName || '',
    });
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const input = {
      ...form,
      email: form.email || undefined,
      department: form.department || undefined,
      mentorName: form.mentorName || undefined,
      plannedEndDate: form.plannedEndDate || undefined,
      evaluation: form.evaluation || undefined,
      outcome: form.outcome || undefined,
      notes: form.notes || undefined,
      subsidiaryId,
      ...(!canManagePreHire
        ? { acquiredClients: undefined, acquiredProspects: undefined }
        : {}),
    };
    save.mutate(input, { onError: () => setError(t('hr.preHire.saveError')) });
  };

  const submitConversion = (event: React.FormEvent) => {
    event.preventDefault();
    if (
      !converting ||
      !employeeForm.gender ||
      !employeeForm.contractType ||
      !employeeForm.paymentMethod
    )
      return;
    setError('');
    convert.mutate(
      { id: converting.id, input: employeeForm },
      { onError: () => setError(t('hr.preHire.convertError')) },
    );
  };

  const statusLabel = (status: PreHireTrainingStatus) =>
    t(`hr.preHire.status.${status}`);
  const formatDate = (value?: string | null) =>
    value ? new Intl.DateTimeFormat(language).format(new Date(value)) : '—';

  const metrics = useMemo(() => {
    const total = data.length;
    const planned = data.filter((i) => i.status === 'PLANNED').length;
    const active = data.filter((i) => i.status === 'IN_PROGRESS').length;
    const completed = data.filter((i) => i.status === 'COMPLETED').length;
    const hired = data.filter((i) => i.status === 'HIRED').length;
    const notRetained = data.filter((i) => i.status === 'NOT_RETAINED').length;
    const avgProgress =
      total > 0
        ? Math.round(data.reduce((s, i) => s + Number(i.progress || 0), 0) / total)
        : 0;
    const hireRatePct = total > 0 ? Math.round((hired / total) * 100) : 0;
    const clientsTotal = data.reduce(
      (sum, item) => sum + (item.acquiredClients || 0),
      0,
    );
    const prospectsTotal = data.reduce(
      (sum, item) => sum + (item.acquiredProspects || 0),
      0,
    );

    const chartData = [
      { name: statusLabel('PLANNED'), count: planned, color: '#64748B' },
      { name: statusLabel('IN_PROGRESS'), count: active, color: '#0EA5E9' },
      { name: statusLabel('COMPLETED'), count: completed, color: '#F59E0B' },
      { name: statusLabel('HIRED'), count: hired, color: '#10B981' },
      { name: statusLabel('NOT_RETAINED'), count: notRetained, color: '#EF4444' },
    ];

    return {
      total,
      planned,
      active,
      completed,
      hired,
      avgProgress,
      hireRatePct,
      clientsTotal,
      prospectsTotal,
      chartData,
    };
  }, [data, t]);

  const filtered = useMemo(
    () =>
      data.filter((record) => {
        const matchesStatus = filter === 'ALL' || record.status === filter;
        const text =
          `${record.firstName} ${record.lastName} ${record.email || ''} ${record.targetPosition} ${record.department || ''}`.toLocaleLowerCase();
        return matchesStatus && text.includes(search.toLocaleLowerCase().trim());
      }),
    [data, filter, search],
  );
  const { pageItems, meta, setPage } = useClientPagination(filtered);

  const employeeFields: {
    key: keyof PreHireEmployeeInput;
    type?: string;
    required?: boolean;
  }[] = [
    { key: 'firstName', required: true },
    { key: 'lastName', required: true },
    { key: 'email', type: 'email', required: true },
    { key: 'phone', required: true },
    { key: 'birthDate', type: 'date', required: true },
    { key: 'address', required: true },
    { key: 'nationality', required: true },
    { key: 'socialSecurityNumber', required: true },
    { key: 'positions', required: true },
    { key: 'department', required: true },
    { key: 'hireDate', type: 'date', required: true },
    { key: 'workLocation', required: true },
    { key: 'baseSalary', type: 'number', required: true },
    { key: 'bonus', type: 'number' },
  ];

  const renderActions = (record: PreHireTraining) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {!record.employeeId &&
        !['NOT_RETAINED', 'CANCELLED'].includes(record.status) && (
          <button
            type="button"
            onClick={() => openConversion(record)}
            className="mr-auto h-9 inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-foreground)] shadow-2xs transition hover:brightness-95"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            {t('hr.preHire.convert')}
          </button>
        )}
      {record.employeeId && (
        <span className="mr-auto inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {t('hr.preHire.employeeCreated')}
        </span>
      )}
      <button
        type="button"
        onClick={() => startEdit(record)}
        className="h-9 inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
      >
        <Edit3 className="w-3.5 h-3.5" />
        {t('hr.preHire.edit')}
      </button>
      <button
        type="button"
        onClick={async () => {
          if (
            await confirmAction(t('hr.preHire.confirmDelete'), {
              isDangerous: true,
            })
          ) {
            remove.mutate(record.id);
          }
        }}
        className="h-9 inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-red-200 px-3 text-xs font-medium text-red-700 hover:bg-red-50"
      >
        <Trash2 className="w-3.5 h-3.5" />
        {t('hr.preHire.delete')}
      </button>
    </div>
  );

  return (
    <section className="space-y-5">
      {/* Header card Precision Workspace */}
      <div className="rounded-[var(--radius-lg)] bg-white p-5 sm:p-6 border border-[var(--border)] shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--brand-text)]">
              {t('hr.preHire.eyebrow')}
            </p>
            <h3 className="mt-1 text-xl font-bold tracking-tight text-slate-900">
              {t('hr.preHire.title')}
            </h3>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              {t('hr.preHire.subtitle')}
            </p>
          </div>
          {canManagePreHire && (
            <button
              type="button"
              onClick={openCreate}
              className="h-10 inline-flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-foreground)] shadow-2xs transition hover:brightness-95"
            >
              <Plus className="w-4 h-4" />
              {t('hr.preHire.add')}
            </button>
          )}
        </div>
        <div className="rounded-[var(--radius-md)] border border-[#D9F19C] bg-[var(--brand-soft)]/60 px-3.5 py-2.5 text-xs text-[var(--brand-text)] font-medium">
          ⓘ {t('hr.preHire.noCommitment')}
        </div>
      </div>

      {/* Bento Asymétrique (2x2 KPIs + Graphe répartition entonnoir) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ErpKpiCard
            label={t('hr.preHire.stats.total')}
            value={metrics.total}
            icon={<GraduationCap className="w-4 h-4" />}
            tone="indigo"
            hint={`${metrics.active} en cours · ${metrics.planned} planifiés`}
          />
          <ErpKpiCard
            label="Taux d’embauche"
            value={`${metrics.hireRatePct} %`}
            icon={<UserCheck className="w-4 h-4" />}
            tone="emerald"
            hint={`${metrics.hired} intégré(s) au personnel`}
          />
          <ErpKpiCard
            label={t('hr.preHire.stats.completed')}
            value={metrics.completed}
            icon={<CheckCircle2 className="w-4 h-4" />}
            tone={metrics.completed > 0 ? 'amber' : 'sky'}
            hint="Prêts à convertir en employé"
          />
          <ErpKpiCard
            label="Traction commerciale"
            value={`${metrics.clientsTotal} cl.`}
            icon={<Target className="w-4 h-4" />}
            tone="lime"
            hint={`${metrics.prospectsTotal} prospect(s) · Moy. ${metrics.avgProgress}%`}
          />
        </div>

        <div className="lg:col-span-7 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-2xs flex flex-col justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5 text-[#65A30D]" />
              Entonnoir & répartition des parcours pré-embauche
            </p>
            <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
              {metrics.avgProgress}% de progression moyenne
            </p>
          </div>
          <div className="h-44 w-full min-h-[176px]">
            {metrics.total === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-[var(--border)] rounded-[var(--radius-md)]">
                Aucun parcours de pré-embauche enregistré.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={176}>
                <BarChart
                  data={metrics.chartData}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#F1F5F9"
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: '#94A3B8' }}
                    axisLine={false}
                    tickLine={false}
                    width={28}
                  />
                  <Tooltip
                    formatter={(v: number) => [`${v} candidat(s)`, 'Effectif']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E6ECF2',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
                    {metrics.chartData.map((item, idx) => (
                      <Cell key={idx} fill={item.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Barre d'avancement globale du vivier */}
      <SegmentedProgressBar
        title="Progression du vivier pré-embauche"
        totalLabel={`${metrics.total} candidat(s)`}
        totalValue={`${metrics.hired} embauché(s)`}
        segments={[
          {
            key: 'hired',
            label: statusLabel('HIRED'),
            countLabel: `${metrics.hired}`,
            value: metrics.hired,
            formattedValue: `${metrics.hired}`,
            barClass: 'bg-emerald-500',
            dotClass: 'bg-emerald-500',
          },
          {
            key: 'completed',
            label: statusLabel('COMPLETED'),
            countLabel: `${metrics.completed}`,
            value: metrics.completed,
            formattedValue: `${metrics.completed}`,
            barClass: 'bg-amber-400',
            dotClass: 'bg-amber-400',
          },
          {
            key: 'in_progress',
            label: statusLabel('IN_PROGRESS'),
            countLabel: `${metrics.active}`,
            value: metrics.active,
            formattedValue: `${metrics.active}`,
            barClass: 'bg-sky-500',
            dotClass: 'bg-sky-500',
          },
          {
            key: 'planned',
            label: statusLabel('PLANNED'),
            countLabel: `${metrics.planned}`,
            value: metrics.planned,
            formattedValue: `${metrics.planned}`,
            barClass: 'bg-slate-400',
            dotClass: 'bg-slate-400',
          },
        ]}
      />

      {/* Filtres & Switch vue */}
      <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-white p-4 border border-[var(--border)]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('hr.preHire.search')}
              className="h-9 w-full rounded-[var(--radius-md)] border border-slate-200 pl-9 pr-3 text-sm outline-none focus:border-[var(--brand)] focus:ring-2 focus:ring-[var(--brand)]/20"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'PLANNED', 'IN_PROGRESS', 'COMPLETED', 'HIRED'] as const).map(
              (status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setFilter(status)}
                  className={`h-9 rounded-full px-3 text-xs font-semibold border transition-colors ${
                    filter === status
                      ? 'bg-[var(--brand)] border-[var(--brand)] text-[var(--brand-foreground)]'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {status === 'ALL'
                    ? t('hr.preHire.allStatuses')
                    : statusLabel(status)}
                </button>
              ),
            )}
          </div>
          <div
            className="flex shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-1"
            role="group"
            aria-label={t('hr.preHire.viewMode')}
          >
            <button
              type="button"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <LayoutList size={15} />
              {t('hr.preHire.listView')}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Table2 size={15} />
              {t('hr.preHire.tableView')}
            </button>
          </div>
        </div>
      </div>

      {/* Modale Création / Édition */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
          role="presentation"
        >
          <form
            onSubmit={submit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="prehire-form-title"
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-[var(--radius-lg)] border border-slate-200 bg-white p-5 shadow-2xl md:p-7"
          >
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[var(--brand-text)]">
                  {t('hr.preHire.eyebrow')}
                </p>
                <h4
                  id="prehire-form-title"
                  className="mt-1 text-lg font-bold text-slate-900"
                >
                  {editing.id ? t('hr.preHire.edit') : t('hr.preHire.add')}
                </h4>
              </div>
              <button
                type="button"
                disabled={save.isPending}
                onClick={closeForm}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                aria-label={t('hr.preHire.cancel')}
              >
                <X size={18} />
              </button>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {(
                [
                  'firstName',
                  'lastName',
                  'phone',
                  'email',
                  'targetPosition',
                  'department',
                  'mentorName',
                  'startDate',
                  'plannedEndDate',
                ] as const
              ).map((key) => (
                <label key={key} className="space-y-1 text-xs font-medium text-slate-700">
                  <span>
                    {t(`hr.preHire.fields.${key}`)}
                    {['firstName', 'lastName', 'phone', 'targetPosition', 'startDate'].includes(
                      key,
                    )
                      ? ' *'
                      : ''}
                  </span>
                  <input
                    required={[
                      'firstName',
                      'lastName',
                      'phone',
                      'targetPosition',
                      'startDate',
                    ].includes(key)}
                    type={
                      key.toLowerCase().includes('date')
                        ? 'date'
                        : key === 'email'
                          ? 'email'
                          : 'text'
                    }
                    value={form[key] as string}
                    onChange={(event) =>
                      setForm({ ...form, [key]: event.target.value })
                    }
                    className="h-9 w-full rounded-[var(--radius-md)] border border-slate-300 px-3 text-sm"
                  />
                </label>
              ))}
              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>{t('hr.preHire.fields.status')}</span>
                <ErpSelect<PreHireTrainingStatus>
                  ariaLabel={t('hr.preHire.fields.status')}
                  value={form.status}
                  disabled={!!editing.employeeId}
                  onChange={(val) => setForm({ ...form, status: val })}
                  options={(
                    [
                      'PLANNED',
                      'IN_PROGRESS',
                      'COMPLETED',
                      'HIRED',
                      'NOT_RETAINED',
                      'CANCELLED',
                    ] as PreHireTrainingStatus[]
                  ).map((status) => ({
                    value: status,
                    label: statusLabel(status),
                    disabled: status === 'HIRED' && !editing.employeeId,
                  }))}
                  size="md"
                  className="w-full"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>
                  {t('hr.preHire.fields.progress')} · {form.progress}%
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={form.progress}
                  onChange={(event) =>
                    setForm({ ...form, progress: Number(event.target.value) })
                  }
                  className="w-full accent-[#8FB300]"
                />
              </label>
              <div className="rounded-[var(--radius-md)] border border-slate-200 bg-slate-50 p-4 md:col-span-2">
                <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-800">
                  {t('hr.preHire.results.title')}
                </h5>
                <p className="mt-1 text-xs text-slate-500">
                  {t('hr.preHire.results.help')}
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-medium text-slate-700">
                    <span>{t('hr.preHire.results.clients')}</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.acquiredClients}
                      disabled={
                        !canManagePreHire ||
                        !['COMPLETED', 'HIRED'].includes(form.status)
                      }
                      onChange={(event) =>
                        setForm({
                          ...form,
                          acquiredClients: Math.max(0, Number(event.target.value)),
                        })
                      }
                      className="h-9 w-full rounded-[var(--radius-md)] border border-slate-200 bg-white px-3 text-sm tabular-nums disabled:bg-slate-100"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-700">
                    <span>{t('hr.preHire.results.prospects')}</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.acquiredProspects}
                      disabled={
                        !canManagePreHire ||
                        !['COMPLETED', 'HIRED'].includes(form.status)
                      }
                      onChange={(event) =>
                        setForm({
                          ...form,
                          acquiredProspects: Math.max(
                            0,
                            Number(event.target.value),
                          ),
                        })
                      }
                      className="h-9 w-full rounded-[var(--radius-md)] border border-slate-200 bg-white px-3 text-sm tabular-nums disabled:bg-slate-100"
                    />
                  </label>
                </div>
              </div>
              {(['evaluation', 'outcome', 'notes'] as const).map((key) => (
                <label
                  key={key}
                  className="space-y-1 text-xs font-medium text-slate-700 md:col-span-2"
                >
                  <span>{t(`hr.preHire.fields.${key}`)}</span>
                  <textarea
                    rows={2}
                    value={form[key]}
                    onChange={(event) =>
                      setForm({ ...form, [key]: event.target.value })
                    }
                    className="w-full rounded-[var(--radius-md)] border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              ))}
              {error && (
                <p className="text-xs text-red-600 md:col-span-2">{error}</p>
              )}
              <div className="flex justify-end gap-2 md:col-span-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={save.isPending}
                  onClick={closeForm}
                  className="h-9 rounded-[var(--radius-md)] border border-slate-200 px-4 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                >
                  {t('hr.preHire.cancel')}
                </button>
                <button
                  disabled={save.isPending}
                  className="h-9 rounded-[var(--radius-md)] bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-foreground)] disabled:opacity-50"
                >
                  {save.isPending ? t('hr.preHire.saving') : t('hr.preHire.save')}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Liste / Table */}
      {isLoading ? (
        <div className="rounded-[var(--radius-lg)] bg-white p-8 text-center text-sm text-slate-500 border border-[var(--border)]">
          {t('hr.preHire.loading')}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-white p-8">
          <EmptyState
            icon="inbox"
            title={t('hr.preHire.title')}
            description={
              search || filter !== 'ALL'
                ? t('hr.preHire.noResults')
                : t('hr.preHire.empty')
            }
          />
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-[var(--radius-lg)] bg-white border border-[var(--border)] shadow-2xs">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-slate-50 border-b border-[var(--border)] text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">{t('hr.preHire.candidate')}</th>
                <th className="px-4 py-3">
                  {t('hr.preHire.fields.targetPosition')}
                </th>
                <th className="px-4 py-3">{t('hr.preHire.fields.status')}</th>
                <th className="px-4 py-3">{t('hr.preHire.fields.startDate')}</th>
                <th className="px-4 py-3">
                  {t('hr.preHire.fields.plannedEndDate')}
                </th>
                <th className="px-4 py-3">{t('hr.preHire.fields.progress')}</th>
                <th className="px-4 py-3 text-right">
                  {t('hr.preHire.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageItems.map((record) => (
                <tr key={record.id} className="align-middle hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {record.firstName} {record.lastName}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {record.email || record.phone}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">
                      {record.targetPosition}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {record.department || '—'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_BADGE[record.status]}`}
                    >
                      {statusLabel(record.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">
                    {formatDate(record.startDate)}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">
                    {formatDate(record.plannedEndDate)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[var(--brand)]"
                          style={{ width: `${record.progress}%` }}
                        />
                      </div>
                      <span className="tabular-nums text-slate-600">
                        {record.progress}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">{renderActions(record)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {pageItems.map((record) => (
            <article
              key={record.id}
              className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-white p-5 shadow-2xs transition-colors hover:border-slate-300"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-sm font-bold text-[var(--brand-text)]">
                    {record.firstName[0]}
                    {record.lastName[0]}
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-slate-900">
                      {record.firstName} {record.lastName}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {record.targetPosition}
                      {record.department ? ` · ${record.department}` : ''}
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${STATUS_BADGE[record.status]}`}
                >
                  {statusLabel(record.status)}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-600 tabular-nums">
                <p>Tél : {record.phone}</p>
                <p>Tuteur : {record.mentorName || '—'}</p>
                <p>
                  {t('hr.preHire.fields.startDate')} :{' '}
                  {formatDate(record.startDate)}
                </p>
                <p>
                  {t('hr.preHire.fields.plannedEndDate')} :{' '}
                  {formatDate(record.plannedEndDate)}
                </p>
              </div>
              <div className="mt-4">
                <div className="mb-1 flex justify-between text-xs text-slate-500 tabular-nums">
                  <span>{t('hr.preHire.fields.progress')}</span>
                  <span className="font-semibold text-slate-800">
                    {record.progress}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-700"
                    style={{ width: `${record.progress}%` }}
                  />
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-[var(--radius-md)] border border-slate-100 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] text-slate-500">
                    {t('hr.preHire.results.clients')}
                  </p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                    {record.acquiredClients || 0}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-slate-100 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] text-slate-500">
                    {t('hr.preHire.results.prospects')}
                  </p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                    {record.acquiredProspects || 0}
                  </p>
                </div>
              </div>
              {record.evaluation && (
                <p className="mt-3 line-clamp-2 text-xs text-slate-600">
                  <strong>{t('hr.preHire.fields.evaluation')} :</strong>{' '}
                  {record.evaluation}
                </p>
              )}
              <div className="mt-4 border-t border-slate-100 pt-3.5">
                {renderActions(record)}
              </div>
            </article>
          ))}
        </div>
      )}

      <Pagination meta={meta} onPageChange={setPage} />

      {/* Modale Conversion en Employé */}
      {converting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitConversion}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-[var(--radius-lg)] border border-slate-200 bg-white p-5 shadow-2xl md:p-7"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[var(--brand-text)]">
                  {t('hr.preHire.convert')}
                </p>
                <h3 className="mt-1 text-xl font-bold text-slate-900">
                  {converting.firstName} {converting.lastName}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {t('hr.preHire.convertHelp')}
                </p>
              </div>
              <button
                type="button"
                onClick={closeConversion}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label={t('hr.preHire.cancel')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {employeeFields.map(({ key, type, required }) => (
                <label
                  key={key}
                  className="space-y-1 text-xs font-medium text-slate-700"
                >
                  <span>
                    {t(`hr.preHire.employeeFields.${key}`)}
                    {required ? ' *' : ''}
                  </span>
                  <input
                    required={required}
                    type={type || 'text'}
                    min={type === 'number' ? 0 : undefined}
                    step={type === 'number' ? '0.01' : undefined}
                    value={String(employeeForm[key] ?? '')}
                    onChange={(event) =>
                      setEmployeeForm({
                        ...employeeForm,
                        [key]:
                          type === 'number'
                            ? Number(event.target.value)
                            : event.target.value,
                      } as PreHireEmployeeInput)
                    }
                    className="h-9 w-full rounded-[var(--radius-md)] border border-slate-300 px-3 text-sm"
                  />
                </label>
              ))}
              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>{t('hr.preHire.employeeFields.gender')} *</span>
                <ErpSelect<PreHireEmployeeInput['gender']>
                  ariaLabel={t('hr.preHire.employeeFields.gender')}
                  required
                  value={employeeForm.gender}
                  onChange={(val) =>
                    setEmployeeForm({ ...employeeForm, gender: val })
                  }
                  options={[
                    { value: 'MALE', label: t('hr.preHire.gender.MALE') },
                    { value: 'FEMALE', label: t('hr.preHire.gender.FEMALE') },
                    { value: 'OTHER', label: t('hr.preHire.gender.OTHER') },
                  ]}
                  size="md"
                  className="w-full"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>{t('hr.preHire.employeeFields.contractType')} *</span>
                <ErpSelect<PreHireEmployeeInput['contractType']>
                  ariaLabel={t('hr.preHire.employeeFields.contractType')}
                  required
                  value={employeeForm.contractType}
                  onChange={(val) =>
                    setEmployeeForm({ ...employeeForm, contractType: val })
                  }
                  options={(
                    ['CDI', 'CDD', 'FREELANCE', 'INTERNSHIP'] as const
                  ).map((value) => ({
                    value,
                    label: t(`hr.preHire.contract.${value}`),
                  }))}
                  size="md"
                  className="w-full"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-slate-700">
                <span>{t('hr.preHire.employeeFields.paymentMethod')} *</span>
                <ErpSelect<PreHireEmployeeInput['paymentMethod']>
                  ariaLabel={t('hr.preHire.employeeFields.paymentMethod')}
                  required
                  value={employeeForm.paymentMethod}
                  onChange={(val) =>
                    setEmployeeForm({ ...employeeForm, paymentMethod: val })
                  }
                  options={(['CASH', 'CHECK', 'BANK_TRANSFER'] as const).map(
                    (value) => ({
                      value,
                      label: t(`hr.preHire.payment.${value}`),
                    }),
                  )}
                  size="md"
                  className="w-full"
                />
              </label>
              {employeeForm.paymentMethod === 'BANK_TRANSFER' && (
                <>
                  <label className="space-y-1 text-xs font-medium text-slate-700">
                    <span>{t('hr.preHire.employeeFields.bankName')} *</span>
                    <input
                      required
                      value={employeeForm.bankName || ''}
                      onChange={(event) =>
                        setEmployeeForm({
                          ...employeeForm,
                          bankName: event.target.value,
                        })
                      }
                      className="h-9 w-full rounded-[var(--radius-md)] border border-slate-300 px-3 text-sm"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-slate-700">
                    <span>
                      {t('hr.preHire.employeeFields.bankAccountNumber')} *
                    </span>
                    <input
                      required
                      value={employeeForm.bankAccountNumber || ''}
                      onChange={(event) =>
                        setEmployeeForm({
                          ...employeeForm,
                          bankAccountNumber: event.target.value,
                        })
                      }
                      className="h-9 w-full rounded-[var(--radius-md)] border border-slate-300 px-3 text-sm"
                    />
                  </label>
                </>
              )}
            </div>
            {error && <p className="mt-4 text-xs text-red-600">{error}</p>}
            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={closeConversion}
                className="h-9 rounded-[var(--radius-md)] border border-slate-200 px-4 text-xs font-medium hover:bg-slate-50"
              >
                {t('hr.preHire.cancel')}
              </button>
              <button
                disabled={convert.isPending}
                className="h-9 rounded-[var(--radius-md)] bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-foreground)] hover:brightness-95 disabled:opacity-50"
              >
                {convert.isPending
                  ? t('hr.preHire.converting')
                  : t('hr.preHire.confirmConvert')}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};

export default PreHireTrainingManagement;
