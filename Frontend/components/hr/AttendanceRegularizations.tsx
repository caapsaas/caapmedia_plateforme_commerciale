import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, Plus, X } from 'lucide-react';
import {
  AttendanceRegularization,
  Employee,
  RegularizationReason,
  RegularizationStatus,
  Subsidiary,
} from '../../types';
import {
  approveRegularization,
  createRegularization,
  getRegularizations,
  rejectRegularization,
} from '../../services/apihr/apiRegularizations';
import { useToast } from '../../context/ToastContext';
import { ErpSelect } from '../ui';
import EmptyState from '../ui/EmptyState';
import TableSkeleton from '../ui/TableSkeleton';
import ModalShell from '../ui/ModalShell';
import Button from '../ui/Button';

interface Props {
  subsidiary: Subsidiary;
  employees: Employee[];
}

const REASON_LABELS: Record<RegularizationReason, string> = {
  FORGOT_BADGE: 'Oubli de badgeage',
  EXTERNAL_MISSION: 'Mission extérieure',
  CLIENT_INTERVENTION: 'Intervention chez client',
  OTHER: 'Autre motif justifiable',
};

const STATUS_STYLE: Record<RegularizationStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
};

const AttendanceRegularizations: React.FC<Props> = ({ subsidiary, employees }) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [form, setForm] = useState({
    employeeId: '',
    targetDate: new Date().toISOString().slice(0, 10),
    action: 'arrival' as 'arrival' | 'departure',
    reason: 'FORGOT_BADGE' as RegularizationReason,
    details: '',
    arrivalTime: '08:30',
    departureTime: '',
  });

  const { data: items = [], isLoading } = useQuery<AttendanceRegularization[]>({
    queryKey: ['attendance-regularizations', subsidiary.id],
    queryFn: () => getRegularizations({ subsidiaryId: subsidiary.id }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['attendance-regularizations'] });
    queryClient.invalidateQueries({ queryKey: ['attendance-records'] });
    queryClient.invalidateQueries({ queryKey: ['absences'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createRegularization({
        employeeId: form.employeeId || undefined,
        targetDate: form.targetDate,
        action: form.action,
        reason: form.reason,
        details: form.details,
        arrivalTime: form.arrivalTime
          ? `${form.targetDate}T${form.arrivalTime}:00`
          : undefined,
        departureTime: form.departureTime
          ? `${form.targetDate}T${form.departureTime}:00`
          : undefined,
      }),
    onSuccess: () => {
      toast.success('Régularisation créée', 'La demande a été enregistrée.');
      setIsCreateOpen(false);
      setForm((p) => ({ ...p, details: '' }));
      invalidate();
    },
    onError: (err: any) => {
      toast.error(
        'Erreur',
        err?.response?.data?.message || 'Impossible de créer la régularisation.',
      );
    },
  });

  const approveMutation = useMutation({
    mutationFn: approveRegularization,
    onSuccess: () => {
      toast.success('Régularisation approuvée', 'Le pointage et les absences associés ont été mis à jour.');
      invalidate();
    },
    onError: () => toast.error('Erreur', 'Validation impossible.'),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      rejectRegularization(id, reason),
    onSuccess: () => {
      toast.success('Demande rejetée');
      setRejectingId(null);
      setRejectionReason('');
      invalidate();
    },
    onError: () => toast.error('Erreur', 'Rejet impossible.'),
  });

  const filtered = useMemo(
    () =>
      items.filter((i) =>
        statusFilter === 'ALL' ? true : i.status === statusFilter,
      ),
    [items, statusFilter],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-[var(--radius-lg)] border border-[var(--border)]">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Régularisations de pointage
          </h3>
          <p className="text-xs text-slate-500">
            Oublis de badgeage, missions extérieures et correction automatique des absences injustifiées.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ErpSelect
            ariaLabel="Filtrer par statut"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'Tous les statuts' },
              { value: 'PENDING', label: 'En attente' },
              { value: 'APPROVED', label: 'Approuvées' },
              { value: 'REJECTED', label: 'Rejetées' },
            ]}
            className="min-w-40"
          />
          <Button
            variant="brand"
            onClick={() => setIsCreateOpen(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Nouvelle régularisation
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-x-auto">
          <table className="w-full">
            <tbody>
              <TableSkeleton columns={6} rows={5} />
            </tbody>
          </table>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-8">
          <EmptyState
            icon="document"
            title="Aucune régularisation"
            description="Aucune demande de régularisation ne correspond à ce filtre."
          />
        </div>
      ) : (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-x-auto">
          <table className="w-full text-xs text-left text-slate-700">
            <thead className="bg-slate-50 border-b border-[var(--border)] text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Employé</th>
                <th className="px-4 py-3">Date ciblée</th>
                <th className="px-4 py-3">Motif</th>
                <th className="px-4 py-3">Horaires proposés</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {item.employee
                      ? `${item.employee.firstName} ${item.employee.lastName}`
                      : item.employeeId}
                    {item.employee?.department && (
                      <span className="block text-[11px] font-normal text-slate-500">
                        {item.employee.department}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {new Date(item.targetDate).toLocaleDateString('fr-FR')}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-medium text-slate-800">
                      {REASON_LABELS[item.reason] || item.reason}
                    </span>
                    <p className="text-[11px] text-slate-500 line-clamp-2 max-w-xs">
                      {item.details}
                    </p>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      {item.arrivalTime
                        ? new Date(item.arrivalTime).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}{' '}
                      →{' '}
                      {item.departureTime
                        ? new Date(item.departureTime).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_STYLE[item.status]}`}
                    >
                      {item.status}
                    </span>
                    {item.rejectionReason && (
                      <p className="text-[11px] text-red-600 mt-1">
                        {item.rejectionReason}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {item.status === 'PENDING' && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => approveMutation.mutate(item.id)}
                          disabled={approveMutation.isPending}
                          className="h-9 px-3 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approuver
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingId(item.id);
                            setRejectionReason('');
                          }}
                          className="h-9 px-3 rounded-md border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100 inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          Rejeter
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ModalShell
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Nouvelle régularisation de pointage"
        closeOnBackdrop={false}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <ErpSelect
            label="Employé concerné"
            value={form.employeeId}
            onChange={(val) => setForm((p) => ({ ...p, employeeId: val }))}
            options={[
              { value: '', label: 'Moi-même (employé connecté)' },
              ...employees.map((e) => ({
                value: e.id,
                label: `${e.firstName} ${e.lastName}`,
              })),
            ]}
            className="w-full"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Date ciblée
              <input
                type="date"
                required
                value={form.targetDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, targetDate: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </label>
            <ErpSelect<RegularizationReason>
              label="Motif"
              value={form.reason}
              onChange={(val) => setForm((p) => ({ ...p, reason: val }))}
              options={Object.entries(REASON_LABELS).map(([value, label]) => ({
                value: value as RegularizationReason,
                label,
              }))}
              className="w-full"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Heure d’arrivée
              <input
                type="time"
                value={form.arrivalTime}
                onChange={(e) =>
                  setForm((p) => ({ ...p, arrivalTime: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm tabular-nums"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Heure de départ (optionnel)
              <input
                type="time"
                value={form.departureTime}
                onChange={(e) =>
                  setForm((p) => ({ ...p, departureTime: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm tabular-nums"
              />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700">
            Justification détaillée
            <textarea
              required
              rows={3}
              value={form.details}
              onChange={(e) =>
                setForm((p) => ({ ...p, details: e.target.value }))
              }
              className="mt-1 w-full rounded-md border border-slate-300 p-2.5 text-sm"
              placeholder="Décrivez le contexte (mission client, panne réseau, oubli...)..."
            />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsCreateOpen(false)}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              variant="brand"
              isLoading={createMutation.isPending}
            >
              Enregistrer
            </Button>
          </div>
        </form>
      </ModalShell>

      <ModalShell
        isOpen={!!rejectingId}
        onClose={() => setRejectingId(null)}
        title="Motif du rejet"
        closeOnBackdrop={false}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (rejectingId) {
              rejectMutation.mutate({
                id: rejectingId,
                reason: rejectionReason.trim(),
              });
            }
          }}
          className="space-y-4"
        >
          <label className="block text-xs font-semibold text-slate-700">
            Raison du refus
            <textarea
              required
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 p-2.5 text-sm"
              placeholder="Indiquez le motif de refus..."
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRejectingId(null)}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              variant="danger"
              isLoading={rejectMutation.isPending}
            >
              Confirmer le rejet
            </Button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

export default AttendanceRegularizations;
