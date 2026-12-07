import React, { useEffect, useState, useMemo } from 'react';
import { useQuery, UseMutateFunction } from '@tanstack/react-query';
import {
  Subsidiary,
  Employee,
  EmployeeFormData,
  ContractType,
  EmployeeStatus,
} from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import ConfirmationModal from '../common/ConfirmationModal';
import { exportToCsv } from '../../utils/csvExporter';
import { exportToPdf } from '../../utils/pdfExporter';
import SearchBar from './SearchBar';
import { getEmployees, getEmployeesPaginated } from '../../services/apihr/apiEmployees';
import { uploadEmployeeDocuments, deleteEmployeeDocument } from '../../services/apihr/apiEmployeeDocuments';
import Card, { CardBody } from '../ui/Card';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import { ErpKpiCard, ErpSelect, SegmentedProgressBar } from '../ui';
import EmployeeCard from './EmployeeCard';
import EmployeeCardSkeleton from './EmployeeCardSkeleton';
import EmployeeFormModalModern from './EmployeeFormModalModern';
import EmployeeDetailsModalModern from './EmployeeDetailsModalModern';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import {
  BarChart3,
  Edit,
  Eye,
  FileText,
  KeyRound,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wallet,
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

const EMPLOYEES_PAGE_SIZE = 10;

interface EmployeeDatabaseModernProps {
  subsidiary: Subsidiary;
  subsidiaryFilterId?: string;
  onSave: (employee: Partial<Employee>) => Promise<Employee>;
  onDelete: UseMutateFunction<Employee, Error, string, unknown>;
}

type ViewMode = 'table' | 'cards';
type SortMode = 'name-asc' | 'name-desc' | 'hire-date' | 'salary';
type ChartBreakdown = 'department' | 'contract';

const hasFileObject = (obj: any): boolean => {
  return obj && typeof obj === 'object' && 'file' in obj;
};

const CONTRACT_COLORS: Record<string, string> = {
  CDI: '#10B981',
  CDD: '#0EA5E9',
  FREELANCE: '#6366F1',
  INTERNSHIP: '#F59E0B',
};

const EmployeeDatabaseModern: React.FC<EmployeeDatabaseModernProps> = ({
  subsidiary,
  subsidiaryFilterId,
  onSave,
  onDelete,
}) => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();

  const [searchTerm, setSearchTerm] = useState(() => {
    return localStorage.getItem('employeeSearchTerm') || '';
  });
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem('employeeViewMode');
    return (saved as ViewMode) || 'table';
  });
  const [sortMode, setSortMode] = useState<SortMode>(() => {
    const saved = localStorage.getItem('employeeSortMode');
    return (saved as SortMode) || 'name-asc';
  });
  const [chartMode, setChartMode] = useState<ChartBreakdown>('department');
  const [page, setPage] = useState(1);
  const [isExporting, setIsExporting] = useState(false);

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [deletingEmployee, setDeletingEmployee] = useState<Employee | null>(null);
  const [viewingEmployee, setViewingEmployee] = useState<Employee | null>(null);

  useEffect(() => {
    setPage(1);
  }, [searchTerm]);

  const { data: paginatedEmployees, isLoading } = useQuery({
    queryKey: ['employees', subsidiary.id, subsidiaryFilterId, 'paginated', page, searchTerm],
    queryFn: () =>
      getEmployeesPaginated({
        page,
        limit: EMPLOYEES_PAGE_SIZE,
        search: searchTerm || undefined,
        includeRelations: true,
        subsidiaryId: subsidiaryFilterId,
      }),
  });

  const employees = paginatedEmployees?.data || [];
  const meta = paginatedEmployees?.meta;

  const { data: allEmployeesForStats = [] } = useQuery({
    queryKey: ['employees', subsidiary.id, subsidiaryFilterId, 'all-for-stats'],
    queryFn: () => getEmployees(false, subsidiaryFilterId),
  });

  const stats = useMemo(() => {
    const total = allEmployeesForStats.length;
    const active = allEmployeesForStats.filter(
      (e) => e.status === EmployeeStatus.ACTIVE,
    ).length;
    const onLeave = allEmployeesForStats.filter(
      (e) => e.status === EmployeeStatus.ON_LEAVE,
    ).length;
    const totalSalary = allEmployeesForStats.reduce(
      (s, e) => s + Number(e.baseSalary || 0),
      0,
    );
    const avgSalary = total > 0 ? totalSalary / total : 0;
    const withCnps = allEmployeesForStats.filter(
      (e) => Boolean(e.cnpsNumber && e.cnpsNumber.trim()),
    ).length;
    const withPin = allEmployeesForStats.filter((e) => Boolean(e.hasPin)).length;
    const cnpsPct = total > 0 ? Math.round((withCnps / total) * 100) : 0;

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const recentHires = allEmployeesForStats.filter(
      (e) => new Date(e.hireDate) >= thirtyDaysAgo,
    ).length;

    const deptCounts = new Map<string, number>();
    const contractCounts: Record<string, number> = {
      CDI: 0,
      CDD: 0,
      FREELANCE: 0,
      INTERNSHIP: 0,
    };

    for (const emp of allEmployeesForStats) {
      const dept = emp.department?.trim() || 'Non affecté';
      deptCounts.set(dept, (deptCounts.get(dept) ?? 0) + 1);
      const ct = emp.contractType || 'CDI';
      contractCounts[ct] = (contractCounts[ct] ?? 0) + 1;
    }

    const byDepartment = [...deptCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([name, count]) => ({ name, count }));

    const byContract = Object.entries(contractCounts)
      .filter(([, count]) => count > 0)
      .map(([name, count]) => ({
        key: name,
        name: t(`hr.contractType.${name}`) || name,
        count,
        color: CONTRACT_COLORS[name] || '#64748B',
      }));

    return {
      total,
      active,
      onLeave,
      totalSalary,
      avgSalary,
      withCnps,
      withPin,
      cnpsPct,
      recentHires,
      byDepartment,
      byContract,
      contractCounts,
    };
  }, [allEmployeesForStats, t]);

  const sortedEmployees = useMemo(() => {
    const result = [...employees];
    result.sort((a, b) => {
      switch (sortMode) {
        case 'name-asc':
          return `${a.firstName} ${a.lastName}`.localeCompare(
            `${b.firstName} ${b.lastName}`,
          );
        case 'name-desc':
          return `${b.firstName} ${b.lastName}`.localeCompare(
            `${a.firstName} ${a.lastName}`,
          );
        case 'hire-date':
          return new Date(b.hireDate).getTime() - new Date(a.hireDate).getTime();
        case 'salary':
          return Number(b.baseSalary || 0) - Number(a.baseSalary || 0);
        default:
          return 0;
      }
    });
    return result;
  }, [employees, sortMode]);

  const handleOpenAddModal = () => {
    setEditingEmployee(null);
    setIsFormModalOpen(true);
  };

  const handleSaveEmployee = async (employeeData: EmployeeFormData) => {
    try {
      const processedData = { ...employeeData };

      if (processedData.documents) {
        const documents = processedData.documents as any;
        const filesToUpload: { fieldname: string; file: File }[] = [];

        if (hasFileObject(documents.contract)) {
          filesToUpload.push({
            fieldname: 'contract',
            file: documents.contract.file,
          });
          if (editingEmployee?.documents?.contract?.url) {
            deleteEmployeeDocument(editingEmployee.documents.contract.url);
          }
        }
        if (hasFileObject(documents.idCard)) {
          filesToUpload.push({ fieldname: 'idCard', file: documents.idCard.file });
          if (editingEmployee?.documents?.idCard?.url) {
            deleteEmployeeDocument(editingEmployee.documents.idCard.url);
          }
        }
        if (hasFileObject(documents.workPermit)) {
          filesToUpload.push({
            fieldname: 'workPermit',
            file: documents.workPermit.file,
          });
          if (editingEmployee?.documents?.workPermit?.url) {
            deleteEmployeeDocument(editingEmployee.documents.workPermit.url);
          }
        }
        if (Array.isArray(documents.diplomas)) {
          documents.diplomas.forEach((diploma: any, index: number) => {
            if (hasFileObject(diploma)) {
              filesToUpload.push({
                fieldname: `diplomas_${index}`,
                file: diploma.file,
              });
            }
          });
        }

        if (filesToUpload.length > 0) {
          const uploadResponse = await uploadEmployeeDocuments(filesToUpload);
          for (const uploaded of uploadResponse.uploadedFiles) {
            if (uploaded.fieldname === 'contract' && hasFileObject(documents.contract)) {
              documents.contract = {
                name: documents.contract.name,
                url: uploaded.url,
              };
            } else if (
              uploaded.fieldname === 'idCard' &&
              hasFileObject(documents.idCard)
            ) {
              documents.idCard = { name: documents.idCard.name, url: uploaded.url };
            } else if (
              uploaded.fieldname === 'workPermit' &&
              hasFileObject(documents.workPermit)
            ) {
              documents.workPermit = {
                name: documents.workPermit.name,
                url: uploaded.url,
              };
            } else if (uploaded.fieldname.startsWith('diplomas_')) {
              const index = parseInt(uploaded.fieldname.split('_')[1], 10);
              if (hasFileObject(documents.diplomas[index])) {
                documents.diplomas[index] = {
                  name: documents.diplomas[index].name,
                  url: uploaded.url,
                };
              }
            }
          }
        }

        if (hasFileObject(documents.contract)) documents.contract = null;
        if (hasFileObject(documents.idCard)) documents.idCard = null;
        if (hasFileObject(documents.workPermit)) documents.workPermit = null;
        if (Array.isArray(documents.diplomas)) {
          documents.diplomas = documents.diplomas.filter(
            (d: any) => !hasFileObject(d),
          );
        }
      }

      const saveData = editingEmployee
        ? { ...processedData, id: editingEmployee.id }
        : processedData;
      const saved = await onSave(saveData);
      toast.success(t('common.success'), t('hr.employee.saved'));
      setIsFormModalOpen(false);
      setEditingEmployee(null);
      return saved;
    } catch (error) {
      console.error('Error saving employee:', error);
      throw error;
    }
  };

  const handleDeleteEmployee = async () => {
    if (!deletingEmployee) return;
    try {
      await onDelete(deletingEmployee.id);
      toast.success(t('common.success'), t('hr.employee.deleted'));
      setDeletingEmployee(null);
    } catch {
      toast.error(t('common.error'), t('hr.employee.deleteFailed'));
    }
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const all = await getEmployees(true, subsidiaryFilterId);
      if (all.length === 0) {
        toast.warning(t('common.warning'), t('hr.noEmployeesToExport'));
        return;
      }
      const headers = [
        { key: 'firstName', label: t('configuration.form.firstName') },
        { key: 'lastName', label: t('configuration.form.lastName') },
        { key: 'email', label: t('common.email') },
        { key: 'department', label: t('configuration.form.department') },
        { key: 'positions', label: t('configuration.form.position') },
        { key: 'contractType', label: t('configuration.form.contractType') },
        { key: 'status', label: t('hr.table.status') },
      ];
      exportToCsv(`employees-${subsidiary.id}`, headers, all);
      toast.success(t('common.success'), t('hr.exportedCsv'));
    } catch {
      toast.error(t('common.error'), t('hr.exportFailed'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      const all = await getEmployees(true, subsidiaryFilterId);
      if (all.length === 0) {
        toast.warning(t('common.warning'), t('hr.noEmployeesToExport'));
        return;
      }
      const headers = [
        { key: 'firstName', label: t('configuration.form.firstName') },
        { key: 'lastName', label: t('configuration.form.lastName') },
        { key: 'email', label: t('common.email') },
        { key: 'department', label: t('configuration.form.department') },
        { key: 'positions', label: t('configuration.form.position') },
        { key: 'contractType', label: t('hr.table.contract') },
        { key: 'status', label: t('hr.table.status') },
      ];
      exportToPdf(
        t('hr.employees.title'),
        headers,
        all.map((e) => ({
          firstName: e.firstName,
          lastName: e.lastName,
          email: e.email,
          department: e.department,
          positions: e.positions,
          contractType: e.contractType,
          status: e.status,
        })),
        `employees-${subsidiary.id}`,
      );
      toast.success(t('common.success'), t('hr.exportedPdf'));
    } catch {
      toast.error(t('common.error'), t('hr.exportFailed'));
    } finally {
      setIsExporting(false);
    }
  };

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem('employeeViewMode', mode);
  };

  const handleSearchChange = (value: string) => {
    setSearchTerm(value);
    localStorage.setItem('employeeSearchTerm', value);
  };

  const handleSortChange = (mode: SortMode) => {
    setSortMode(mode);
    localStorage.setItem('employeeSortMode', mode);
  };

  const activeChartData =
    chartMode === 'department' ? stats.byDepartment : stats.byContract;

  return (
    <div className="space-y-5">
      {/* En-tête Precision Workspace */}
      <section className="rounded-[var(--radius-lg)] bg-white p-5 sm:p-6 border border-[var(--border)] shadow-2xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
              {t('hr.title')} · Personnel
            </p>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              {t('hr.employees.title')}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">
              {t('hr.employees.directorySubtitle')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<BarChart3 className="w-4 h-4" />}
              onClick={handleExportCsv}
              disabled={isExporting}
            >
              {t('hr.actions.csv')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<FileText className="w-4 h-4" />}
              onClick={handleExportPdf}
              disabled={isExporting}
            >
              {t('hr.actions.pdf')}
            </Button>
            <Button
              variant="brand"
              size="md"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={handleOpenAddModal}
            >
              {t('hr.employees.add')}
            </Button>
          </div>
        </div>
      </section>

      {/* Bento Asymétrique RH (modèle Paie / Commandes : 2x2 KPIs + Graphe répartition) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ErpKpiCard
            label={t('hr.stats.totalEmployees')}
            value={stats.total}
            icon={<Users className="w-4 h-4" />}
            tone="indigo"
            hint={`${stats.active} actif(s) · ${stats.onLeave} en congé`}
          />
          <ErpKpiCard
            label="Masse salariale base"
            value={formatCurrency(stats.totalSalary)}
            icon={<Wallet className="w-4 h-4" />}
            tone="emerald"
            hint={`Moy. ${formatCurrency(stats.avgSalary)}`}
          />
          <ErpKpiCard
            label="Conformité CNPS & PIN"
            value={`${stats.cnpsPct} %`}
            icon={<ShieldCheck className="w-4 h-4" />}
            tone="sky"
            hint={`${stats.withCnps}/${stats.total} CNPS · ${stats.withPin} PIN`}
          />
          <ErpKpiCard
            label={t('hr.stats.recentlyAdded')}
            value={stats.recentHires}
            icon={<Sparkles className="w-4 h-4" />}
            tone={stats.recentHires > 0 ? 'lime' : 'amber'}
            hint="Entrées sur 30 jours"
          />
        </div>

        <div className="lg:col-span-7 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <BarChart3 className="h-3.5 w-3.5 text-[#65A30D]" />
                Répartition de l’effectif
              </p>
              <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
                {stats.total} collaborateur(s) · {stats.byDepartment.length}{' '}
                département(s)
              </p>
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setChartMode('department')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  chartMode === 'department'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Par département
              </button>
              <button
                type="button"
                onClick={() => setChartMode('contract')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  chartMode === 'contract'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Par contrat
              </button>
            </div>
          </div>

          <div className="h-44 w-full min-h-[176px]">
            {activeChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-[var(--border)] rounded-[var(--radius-md)]">
                Aucun effectif enregistré sur cette filiale.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={176}>
                <BarChart
                  data={activeChartData}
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
                    formatter={(val: number) => [`${val} collaborateur(s)`, 'Effectif']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E6ECF2',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
                    {activeChartData.map((entry: any, idx: number) => (
                      <Cell
                        key={idx}
                        fill={
                          entry.color ||
                          ['#65A30D', '#0EA5E9', '#6366F1', '#10B981', '#F59E0B'][
                            idx % 5
                          ]
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Barre segmentée des types de contrat */}
      <SegmentedProgressBar
        title="Répartition contractuelle de l’effectif"
        totalLabel={`${stats.total} dossier(s)`}
        totalValue={`${stats.active} actif(s)`}
        segments={[
          {
            key: 'cdi',
            label: 'CDI',
            countLabel: `${stats.contractCounts.CDI || 0}`,
            value: stats.contractCounts.CDI || 0,
            formattedValue: `${stats.contractCounts.CDI || 0}`,
            barClass: 'bg-emerald-500',
            dotClass: 'bg-emerald-500',
          },
          {
            key: 'cdd',
            label: 'CDD',
            countLabel: `${stats.contractCounts.CDD || 0}`,
            value: stats.contractCounts.CDD || 0,
            formattedValue: `${stats.contractCounts.CDD || 0}`,
            barClass: 'bg-sky-500',
            dotClass: 'bg-sky-500',
          },
          {
            key: 'internship',
            label: 'Stages',
            countLabel: `${stats.contractCounts.INTERNSHIP || 0}`,
            value: stats.contractCounts.INTERNSHIP || 0,
            formattedValue: `${stats.contractCounts.INTERNSHIP || 0}`,
            barClass: 'bg-amber-400',
            dotClass: 'bg-amber-400',
          },
          {
            key: 'freelance',
            label: 'Prestataires',
            countLabel: `${stats.contractCounts.FREELANCE || 0}`,
            value: stats.contractCounts.FREELANCE || 0,
            formattedValue: `${stats.contractCounts.FREELANCE || 0}`,
            barClass: 'bg-indigo-500',
            dotClass: 'bg-indigo-500',
          },
        ]}
      />

      {/* Filtres, Tri & Mode d'affichage */}
      <Card className="!rounded-[var(--radius-lg)] !border-[var(--border)] !shadow-2xs">
        <CardBody className="!p-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="min-w-0 flex-1">
              <SearchBar value={searchTerm} onChange={handleSearchChange} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ErpSelect<SortMode>
                ariaLabel="Trier par"
                value={sortMode}
                onChange={handleSortChange}
                options={[
                  { value: 'name-asc', label: 'Nom (A → Z)' },
                  { value: 'name-desc', label: 'Nom (Z → A)' },
                  { value: 'hire-date', label: 'Embauche récente' },
                  { value: 'salary', label: 'Salaire décroissant' },
                ]}
                className="min-w-44"
              />
              <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => handleViewModeChange('table')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t('hr.viewMode.table')}
                </button>
                <button
                  type="button"
                  onClick={() => handleViewModeChange('cards')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === 'cards'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t('hr.viewMode.cards')}
                </button>
              </div>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Liste Employés - Table */}
      {viewMode === 'table' && (
        <Card className="!overflow-hidden !rounded-[var(--radius-lg)] !border-[var(--border)] !shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead className="border-b border-slate-200 bg-slate-50/80">
                <tr>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {t('hr.table.name')}
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Poste & Département
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {t('hr.table.email')}
                  </th>
                  <th className="px-5 py-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Salaire base
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {t('hr.table.status')}
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {t('hr.table.contract')}
                  </th>
                  <th className="px-5 py-3.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Sécurité
                  </th>
                  <th className="px-5 py-3.5 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {t('hr.table.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <TableSkeleton rows={EMPLOYEES_PAGE_SIZE} columns={8} />
                ) : sortedEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState
                        icon="inbox"
                        title={t('hr.employees.title')}
                        description={t('hr.noEmployeesFound')}
                      />
                    </td>
                  </tr>
                ) : (
                  sortedEmployees.map((employee, idx) => (
                    <tr
                      key={employee.id}
                      className={`border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50/70 ${
                        idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-xs font-bold text-[var(--brand-text)]">
                            {`${employee.firstName?.[0] || ''}${employee.lastName?.[0] || ''}`.toUpperCase()}
                          </span>
                          <div>
                            <p className="font-semibold text-sm text-slate-900">
                              {employee.firstName} {employee.lastName}
                            </p>
                            <p className="font-mono text-[11px] text-slate-400">
                              {employee.id}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <p className="font-medium text-slate-800">
                          {employee.positions}
                        </p>
                        <p className="text-slate-500">{employee.department}</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        {employee.email}
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs font-semibold tabular-nums text-slate-900">
                        {formatCurrency(Number(employee.baseSalary || 0))}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge
                          variant={
                            employee.status === EmployeeStatus.ACTIVE
                              ? 'success'
                              : employee.status === EmployeeStatus.ON_LEAVE
                                ? 'warning'
                                : 'danger'
                          }
                          size="sm"
                        >
                          {t(`hr.employeeStatus.${employee.status}`) ||
                            employee.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge
                          variant={
                            employee.contractType === ContractType.CDI
                              ? 'success'
                              : employee.contractType === ContractType.CDD
                                ? 'warning'
                                : 'info'
                          }
                          size="sm"
                        >
                          {employee.contractType}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            employee.hasPin
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <KeyRound className="w-3 h-3" />
                          {employee.hasPin ? 'PIN actif' : 'Sans PIN'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => setViewingEmployee(employee)}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                            title={t('hr.actions.view')}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              setEditingEmployee(employee);
                              setIsFormModalOpen(true);
                            }}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-[var(--brand-soft)] hover:text-[var(--brand-text)]"
                            title={t('hr.actions.edit')}
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeletingEmployee(employee)}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
                            title="Archiver"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Liste Employés - Cartes */}
      {viewMode === 'cards' &&
        (isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: EMPLOYEES_PAGE_SIZE }).map((_, idx) => (
              <EmployeeCardSkeleton key={idx} />
            ))}
          </div>
        ) : sortedEmployees.length === 0 ? (
          <Card>
            <EmptyState
              icon="inbox"
              title={t('hr.employees.title')}
              description={t('hr.noEmployeesFound')}
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedEmployees.map((employee) => (
              <EmployeeCard
                key={employee.id}
                employee={employee}
                onView={() => setViewingEmployee(employee)}
                onEdit={() => {
                  setEditingEmployee(employee);
                  setIsFormModalOpen(true);
                }}
                onDelete={() => setDeletingEmployee(employee)}
              />
            ))}
          </div>
        ))}

      {meta && <Pagination meta={meta} onPageChange={setPage} />}

      {/* Modales */}
      <EmployeeFormModalModern
        isOpen={isFormModalOpen}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingEmployee(null);
        }}
        onSave={handleSaveEmployee}
        employee={editingEmployee}
      />

      <ConfirmationModal
        isOpen={!!deletingEmployee}
        title="Archiver ce dossier collaborateur"
        message={`Voulez-vous archiver le dossier de ${deletingEmployee?.firstName} ${deletingEmployee?.lastName} ? L’historique de paie, pointage et congés reste conservé pour audit.`}
        confirmButtonText="Archiver"
        isDangerous={true}
        onConfirm={handleDeleteEmployee}
        onClose={() => setDeletingEmployee(null)}
      />

      <EmployeeDetailsModalModern
        isOpen={!!viewingEmployee}
        onClose={() => setViewingEmployee(null)}
        employee={viewingEmployee}
        onEdit={(emp) => {
          setViewingEmployee(null);
          setEditingEmployee(emp);
          setIsFormModalOpen(true);
        }}
      />
    </div>
  );
};

export default EmployeeDatabaseModern;
