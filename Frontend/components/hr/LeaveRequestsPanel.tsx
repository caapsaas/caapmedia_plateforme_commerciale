import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Check, Plus, X } from 'lucide-react';
import {
  Employee,
  LeaveRequest,
  LeaveRequestStatus,
  LeaveType,
  Subsidiary,
} from '../../types';
import {
  approveLeaveRequest,
  cancelLeaveRequest,
  createLeaveRequest,
  getLeaveRequests,
  rejectLeaveRequest,
} from '../../services/apihr/apiLeaveRequests';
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

const LEAVE_LABELS: Record<LeaveType, string> = {
  ANNUAL: 'Congé annuel',
  SICK: 'Maladie',
  PERSONAL: 'Permission personnelle',
  MATERNITY: 'Maternité',
  PATERNITY: 'Paternité',
  OTHER: 'Autre',
  UNPAID: 'Sans solde',
};

const STATUS_STYLE: Record<LeaveRequestStatus, string> = {
  REQUESTED: 'bg-amber-50 text-amber-800 border-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

const LeaveRequestsPanel: React.FC<Props> = ({ subsidiary, employees }) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [form, setForm] = useState({
    employeeId: '',
    leaveType: LeaveType.ANNUAL,
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const { data: requests = [], isLoading } = useQuery<LeaveRequest[]>({
    queryKey: ['leave-requests', subsidiary.id],
    queryFn: () => getLeaveRequests({ subsidiaryId: subsidiary.id }),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['leave-requests'] });
    queryClient.invalidateQueries({ queryKey: ['employees'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createLeaveRequest({
        employeeId: form.employeeId || undefined,
        leaveType: form.leaveType,
        startDate: form.startDate,
        endDate: form.endDate,
        reason: form.reason,
      }),
    onSuccess: () => {
      toast.success('Demande de congé enregistrée');
      setIsCreateOpen(false);
      setForm((p) => ({ ...p, reason: '' }));
      invalidate();
    },
    onError: (err: any) => {
      toast.error(
        'Erreur',
        err?.response?.data?.message || 'Impossible d’enregistrer la demande.',
      );
    },
  });

  const approveMutation = useMutation({
    mutationFn: approveLeaveRequest,
    onSuccess: () => {
      toast.success('Congé approuvé', 'Le solde de congés de l’employé a été décrémenté.');
      invalidate();
    },
    onError: (err: any) =>
      toast.error('Erreur', err?.response?.data?.message || 'Validation impossible.'),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      rejectLeaveRequest(id, reason),
    onSuccess: () => {
      toast.success('Demande rejetée');
      setRejectingId(null);
      setRejectionReason('');
      invalidate();
    },
    onError: () => toast.error('Erreur', 'Rejet impossible.'),
  });

  const cancelMutation = useMutation({
    mutationFn: cancelLeaveRequest,
    onSuccess: () => {
      toast.success('Demande annulée');
      invalidate();
    },
  });

  const filtered = useMemo(
    () =>
      requests.filter((r) =>
        statusFilter === 'ALL' ? true : r.status === statusFilter,
      ),
    [requests, statusFilter],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-[var(--radius-lg)] border border-[var(--border)]">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Demandes de congés
          </h3>
          <p className="text-xs text-slate-500">
            Workflow complet : demande → validation RH → décompte automatique du solde annuel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ErpSelect
            ariaLabel="Filtrer par statut"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'Tous les statuts' },
              { value: 'REQUESTED', label: 'En attente' },
              { value: 'APPROVED', label: 'Approuvés' },
              { value: 'REJECTED', label: 'Rejetés' },
              { value: 'CANCELLED', label: 'Annulés' },
            ]}
            className="min-w-40"
          />
          <Button
            variant="brand"
            onClick={() => setIsCreateOpen(true)}
            leftIcon={<Plus className="w-4 h-4" />}
          >
            Nouvelle demande
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-x-auto">
          <table className="w-full">
            <tbody>
              <TableSkeleton columns={7} rows={5} />
            </tbody>
          </table>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-8">
          <EmptyState
            icon="inbox"
            title="Aucune demande de congé"
            description="Créez une demande ou élargissez le filtre de statut."
          />
        </div>
      ) : (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-x-auto">
          <table className="w-full text-xs text-left text-slate-700">
            <thead className="bg-slate-50 border-b border-[var(--border)] text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Employé</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Période</th>
                <th className="px-4 py-3 text-right">Jours</th>
                <th className="px-4 py-3">Motif</th>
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
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {LEAVE_LABELS[item.leaveType] || item.leaveType}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {new Date(item.startDate).toLocaleDateString('fr-FR')} →{' '}
                      {new Date(item.endDate).toLocaleDateString('fr-FR')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums">
                    {item.daysCount} j
                  </td>
                  <td className="px-4 py-3 text-slate-600 max-w-xs truncate">
                    {item.reason}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_STYLE[item.status]}`}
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
                    {item.status === 'REQUESTED' && (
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
                        <button
                          type="button"
                          onClick={() => cancelMutation.mutate(item.id)}
                          className="h-9 px-2.5 rounded-md border border-slate-200 text-slate-600 text-xs hover:bg-slate-100"
                        >
                          Annuler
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
        title="Nouvelle demande de congé"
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
            label="Employé"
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
          <ErpSelect<LeaveType>
            label="Type de congé"
            value={form.leaveType}
            onChange={(val) => setForm((p) => ({ ...p, leaveType: val }))}
            options={Object.entries(LEAVE_LABELS).map(([value, label]) => ({
              value: value as LeaveType,
              label,
            }))}
            className="w-full"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Date de début
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, startDate: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Date de fin
              <input
                type="date"
                required
                min={form.startDate}
                value={form.endDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, endDate: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700">
            Motif
            <textarea
              required
              rows={3}
              value={form.reason}
              onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
              className="mt-1 w-full rounded-md border border-slate-300 p-2.5 text-sm"
              placeholder="Précisez la raison de la demande..."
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
              Soumettre
            </Button>
          </div>
        </form>
      </ModalShell>

      <ModalShell
        isOpen={!!rejectingId}
        onClose={() => setRejectingId(null)}
        title="Rejeter la demande de congé"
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
            Motif du rejet
            <textarea
              required
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 p-2.5 text-sm"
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

export default LeaveRequestsPanel;
