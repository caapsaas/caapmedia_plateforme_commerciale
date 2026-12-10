import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  AssistBoardEmployee,
  getAttendanceAssistBoard,
  submitAssistedAttendance,
} from '../../services/apihr/apiAttendance';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/apiError';
import ErpSelect from '../ui/ErpSelect';
import EmptyState from '../ui/EmptyState';
import TableSkeleton from '../ui/TableSkeleton';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';

interface AssistedAttendancePanelProps {
  subsidiaryId: string;
  canEdit: boolean;
}

const ASSIST_REASON_PRESETS = [
  'Téléphone éteint ou batterie déchargée',
  'Pas de smartphone compatible GPS',
  'Panne GPS ou réseau mobile sur place',
  'Autre motif justifié au secrétariat',
];

type AssistFilter = 'ALL' | 'NOT_ARRIVED' | 'AT_WORK' | 'DEPARTED';

const AssistedAttendancePanel: React.FC<AssistedAttendancePanelProps> = ({
  subsidiaryId,
  canEdit,
}) => {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<AssistFilter>('ALL');
  const [reasonPreset, setReasonPreset] = useState(ASSIST_REASON_PRESETS[0]);
  const [customReason, setCustomReason] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['attendance-assist-board', subsidiaryId],
    queryFn: () => getAttendanceAssistBoard(subsidiaryId),
    enabled: !!subsidiaryId,
  });

  const assistMutation = useMutation({
    mutationFn: (payload: {
      employeeId: string;
      action: 'arrival' | 'departure';
      reason: string;
    }) => submitAssistedAttendance({ ...payload, subsidiaryId }),
    onSuccess: (saved) => {
      toast.success(
        'Pointage assisté enregistré',
        `${saved.employeeName || 'Employé'} mis à jour.`,
      );
      void queryClient.invalidateQueries({
        queryKey: ['attendance-assist-board', subsidiaryId],
      });
      void queryClient.invalidateQueries({ queryKey: ['attendance-records'] });
    },
    onError: (err) => {
      toast.error(
        'Pointage impossible',
        getApiErrorMessage(err, 'Impossible d’enregistrer le pointage assisté.'),
      );
    },
  });

  const employees = data?.employees ?? [];

  const getEmployeeDayState = (emp: AssistBoardEmployee): Exclude<AssistFilter, 'ALL'> => {
    const rec = emp.todayRecord;
    if (!rec?.arrivalTime) return 'NOT_ARRIVED';
    if (!rec.departureTime) return 'AT_WORK';
    return 'DEPARTED';
  };

  const stats = useMemo(() => {
    let notArrived = 0;
    let atWork = 0;
    let departed = 0;
    for (const emp of employees) {
      const state = getEmployeeDayState(emp);
      if (state === 'NOT_ARRIVED') notArrived++;
      else if (state === 'AT_WORK') atWork++;
      else departed++;
    }
    return { total: employees.length, notArrived, atWork, departed };
  }, [employees]);

  const filtered = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return employees.filter((emp) => {
      const state = getEmployeeDayState(emp);
      if (statusFilter !== 'ALL' && state !== statusFilter) return false;
      if (!query) return true;
      const fullName = `${emp.firstName} ${emp.lastName}`.toLowerCase();
      return (
        fullName.includes(query) ||
        emp.id.toLowerCase().includes(query) ||
        (emp.department || '').toLowerCase().includes(query) ||
        (emp.positions || '').toLowerCase().includes(query)
      );
    });
  }, [employees, searchTerm, statusFilter]);

  const { pageItems, meta, setPage } = useClientPagination(filtered);

  const effectiveReason =
    reasonPreset === ASSIST_REASON_PRESETS[ASSIST_REASON_PRESETS.length - 1]
      ? customReason.trim() || reasonPreset
      : reasonPreset;

  const formatTime = (value?: string | null) =>
    value
      ? new Date(value).toLocaleTimeString('fr-FR', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : '—';

  const handleAssist = (
    emp: AssistBoardEmployee,
    action: 'arrival' | 'departure',
  ) => {
    if (!canEdit) return;
    if (effectiveReason.length < 3) {
      toast.warning(
        'Motif requis',
        'Précisez la raison du pointage assisté (3 caractères minimum).',
      );
      return;
    }
    assistMutation.mutate({
      employeeId: emp.id,
      action,
      reason: effectiveReason,
    });
  };

  return (
    <div className="space-y-5">
      {/* KPI du jour */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            statusFilter === 'ALL'
              ? 'border-[var(--brand)] ring-1 ring-[var(--brand)]/25'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Effectif actif</span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-[var(--brand-soft)] text-[var(--brand-text)] inline-flex items-center justify-center">
              <Users className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {stats.total}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Début : {data?.subsidiary.attendanceStartTime || '08:30'} (+
            {data?.subsidiary.lateToleranceMinutes ?? 0} min)
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((cur) =>
              cur === 'NOT_ARRIVED' ? 'ALL' : 'NOT_ARRIVED',
            )
          }
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            statusFilter === 'NOT_ARRIVED'
              ? 'border-amber-500 ring-1 ring-amber-500/20'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Non arrivés</span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-amber-50 text-amber-700 inline-flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {stats.notArrived}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">En attente de pointage</p>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((cur) => (cur === 'AT_WORK' ? 'ALL' : 'AT_WORK'))
          }
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            statusFilter === 'AT_WORK'
              ? 'border-emerald-600 ring-1 ring-emerald-600/20'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Au travail</span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-emerald-50 text-emerald-700 inline-flex items-center justify-center">
              <UserCheck className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {stats.atWork}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Arrivée enregistrée</p>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((cur) => (cur === 'DEPARTED' ? 'ALL' : 'DEPARTED'))
          }
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            statusFilter === 'DEPARTED'
              ? 'border-[var(--brand)] ring-1 ring-[var(--brand)]/25'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Partis</span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-slate-100 text-slate-700 inline-flex items-center justify-center">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {stats.departed}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Journée clôturée</p>
        </button>
      </div>

      {/* Motif & filtres */}
      <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-2xs space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Pointage assisté au secrétariat
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Réservé aux collaborateurs sans smartphone disponible ou rencontrant un blocage GPS. Chaque action est horodatée par le serveur et auditée.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-2 border-t border-slate-100">
          <div className="md:col-span-5 space-y-1">
            <label className="block text-[11px] font-medium text-slate-500">
              Motif du pointage assisté
            </label>
            <ErpSelect
              value={reasonPreset}
              onChange={setReasonPreset}
              ariaLabel="Motif du pointage assisté"
              size="sm"
              className="w-full"
              options={ASSIST_REASON_PRESETS.map((r) => ({ value: r, label: r }))}
            />
          </div>

          {reasonPreset ===
            ASSIST_REASON_PRESETS[ASSIST_REASON_PRESETS.length - 1] && (
            <div className="md:col-span-4 space-y-1">
              <label className="block text-[11px] font-medium text-slate-500">
                Précision du motif
              </label>
              <input
                type="text"
                maxLength={200}
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Ex: Téléphone en réparation…"
                className="h-9 w-full rounded-[var(--radius-sm)] border border-slate-200 px-3 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
              />
            </div>
          )}

          <div
            className={`${
              reasonPreset ===
              ASSIST_REASON_PRESETS[ASSIST_REASON_PRESETS.length - 1]
                ? 'md:col-span-3'
                : 'md:col-span-7'
            } space-y-1`}
          >
            <label className="block text-[11px] font-medium text-slate-500">
              Rechercher un employé
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Nom, matricule, poste…"
                className="h-9 w-full rounded-[var(--radius-sm)] border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
              />
            </div>
          </div>
        </div>

        {/* Tableau du personnel */}
        <div className="overflow-x-auto border-t border-[var(--border)]">
          <table className="w-full text-[13px] text-left text-slate-700">
            <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
              <tr>
                <th className="px-4 py-2.5">Employé</th>
                <th className="px-4 py-2.5">Poste / Service</th>
                <th className="px-4 py-2.5">Arrivée</th>
                <th className="px-4 py-2.5">Départ</th>
                <th className="px-4 py-2.5">Statut & Origine</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <TableSkeleton rows={6} columns={6} />
              ) : pageItems.length > 0 ? (
                pageItems.map((emp) => {
                  const state = getEmployeeDayState(emp);
                  const rec = emp.todayRecord;
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {emp.firstName} {emp.lastName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400">{emp.id}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p>{emp.positions || '—'}</p>
                        {emp.department && (
                          <p className="text-[11px] text-slate-400">{emp.department}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-xs font-medium text-slate-900">
                        {formatTime(rec?.arrivalTime)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-xs font-medium text-slate-900">
                        {formatTime(rec?.departureTime)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              state === 'NOT_ARRIVED'
                                ? 'bg-slate-100 text-slate-700 border-slate-200'
                                : state === 'DEPARTED'
                                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                                  : rec?.status === 'LATE'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {state === 'NOT_ARRIVED'
                              ? 'Pas encore arrivé'
                              : state === 'DEPARTED'
                                ? 'Parti'
                                : rec?.status === 'LATE'
                                  ? 'Au travail (Retard)'
                                  : 'Au travail'}
                          </span>
                          {rec?.source === 'SECRETARY_ASSIST' && (
                            <span className="text-[11px] text-slate-500">
                              Secrétariat{rec.assistReason ? ` · ${rec.assistReason}` : ''}
                            </span>
                          )}
                          {rec?.source === 'QR_MOBILE' && (
                            <span className="text-[11px] text-slate-400">Mobile QR</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {state === 'NOT_ARRIVED' && canEdit && (
                          <button
                            type="button"
                            disabled={assistMutation.isPending}
                            onClick={() => handleAssist(emp, 'arrival')}
                            className="h-8 px-3 rounded-[var(--radius-sm)] bg-[var(--brand)] text-[var(--brand-foreground)] text-xs font-semibold hover:brightness-95 transition-[filter] inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            <span>Pointer l’arrivée</span>
                          </button>
                        )}
                        {state === 'AT_WORK' && canEdit && (
                          <button
                            type="button"
                            disabled={assistMutation.isPending}
                            onClick={() => handleAssist(emp, 'departure')}
                            className="h-8 px-3 rounded-[var(--radius-sm)] border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Pointer le départ</span>
                          </button>
                        )}
                        {state === 'DEPARTED' && (
                          <span className="text-xs text-slate-400">Clôturé</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6}>
                    <EmptyState icon="inbox" title="Aucun collaborateur correspondant" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      </div>
    </div>
  );
};

export default AssistedAttendancePanel;
