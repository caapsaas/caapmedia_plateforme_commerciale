import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Check, Plus, X } from 'lucide-react';
import {
  AdvanceLoanStatus,
  AdvanceLoanType,
  Employee,
  SalaryAdvanceLoan,
  Subsidiary,
  TreasuryAccount,
  UserRole,
} from '../../types';
import {
  approveAdvanceLoan,
  createAdvanceLoan,
  disburseAdvanceLoan,
  getAdvancesLoans,
  rejectAdvanceLoan,
} from '../../services/apihr/apiAdvancesLoans';
import { getTreasuryAccounts } from '../../services/apiFinance/apiTreasury';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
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

const STATUS_STYLE: Record<AdvanceLoanStatus, string> = {
  REQUESTED: 'bg-amber-50 text-amber-800 border-amber-200',
  APPROVED: 'bg-sky-50 text-sky-800 border-sky-200',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
  REPAYING: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  SETTLED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

const AdvancesLoansPanel: React.FC<Props> = ({ subsidiary, employees }) => {
  const { formatCurrency } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const activeRole = user?.activeRole ?? user?.userRole;
  const canDisburse =
    activeRole === UserRole.FINANCIAL_DIRECTOR ||
    activeRole === UserRole.ADMIN ||
    activeRole === UserRole.SUPER_ADMIN;

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [disbursingLoan, setDisbursingLoan] =
    useState<SalaryAdvanceLoan | null>(null);
  const [treasuryAccountId, setTreasuryAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  const [form, setForm] = useState({
    employeeId: '',
    type: 'SALARY_ADVANCE' as AdvanceLoanType,
    amount: 50000,
    installmentsCount: 1,
    startPeriod: new Date().toISOString().slice(0, 7),
    reason: '',
  });

  const { data: loans = [], isLoading } = useQuery<SalaryAdvanceLoan[]>({
    queryKey: ['advances-loans', subsidiary.id],
    queryFn: () => getAdvancesLoans({ subsidiaryId: subsidiary.id }),
  });

  const { data: treasuryAccounts = [] } = useQuery<TreasuryAccount[]>({
    queryKey: ['treasury-accounts', subsidiary.id],
    queryFn: () => getTreasuryAccounts(subsidiary.id),
    enabled: canDisburse,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['advances-loans'] });
    queryClient.invalidateQueries({ queryKey: ['treasury-accounts'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createAdvanceLoan({
        employeeId: form.employeeId || undefined,
        type: form.type,
        amount: Number(form.amount),
        installmentsCount:
          form.type === 'SALARY_ADVANCE'
            ? 1
            : Math.max(1, Number(form.installmentsCount)),
        startPeriod: form.startPeriod,
        reason: form.reason,
      }),
    onSuccess: () => {
      toast.success('Demande enregistrée');
      setIsCreateOpen(false);
      setForm((p) => ({ ...p, reason: '' }));
      invalidate();
    },
    onError: (err: any) =>
      toast.error('Erreur', err?.response?.data?.message || 'Création impossible.'),
  });

  const approveMutation = useMutation({
    mutationFn: approveAdvanceLoan,
    onSuccess: () => {
      toast.success('Demande approuvée', 'Prête pour décaissement en trésorerie.');
      invalidate();
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      rejectAdvanceLoan(id, reason),
    onSuccess: () => {
      toast.success('Demande rejetée');
      setRejectingId(null);
      setRejectionReason('');
      invalidate();
    },
  });

  const disburseMutation = useMutation({
    mutationFn: ({
      id,
      accountId,
      ref,
    }: {
      id: string;
      accountId: string;
      ref?: string;
    }) => disburseAdvanceLoan(id, { treasuryAccountId: accountId, reference: ref }),
    onSuccess: () => {
      toast.success(
        'Fonds décaissés',
        'Échéancier généré et écriture comptable envoyée en comptabilité.',
      );
      setDisbursingLoan(null);
      setTreasuryAccountId('');
      setReference('');
      invalidate();
    },
    onError: (err: any) =>
      toast.error(
        'Erreur décaissement',
        err?.response?.data?.message || 'Solde insuffisant ou compte invalide.',
      ),
  });

  const filtered = useMemo(
    () =>
      loans.filter((l) =>
        statusFilter === 'ALL' ? true : l.status === statusFilter,
      ),
    [loans, statusFilter],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-[var(--radius-lg)] border border-[var(--border)]">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Avances sur salaire & prêts employés
          </h3>
          <p className="text-xs text-slate-500">
            Validation RH, décaissement réel trésorerie (421000) et retenue automatique sur les bulletins mensuels.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ErpSelect
            ariaLabel="Filtrer par statut"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'Tous les statuts' },
              { value: 'REQUESTED', label: 'En attente RH' },
              { value: 'APPROVED', label: 'À décaisser' },
              { value: 'REPAYING', label: 'En remboursement' },
              { value: 'SETTLED', label: 'Soldés' },
              { value: 'REJECTED', label: 'Rejetés' },
            ]}
            className="min-w-44"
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
              <TableSkeleton columns={6} rows={5} />
            </tbody>
          </table>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-8">
          <EmptyState
            icon="finance"
            title="Aucune avance ou prêt"
            description="Les avances sur salaire et prêts employés apparaîtront ici."
          />
        </div>
      ) : (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-x-auto">
          <table className="w-full text-xs text-left text-slate-700">
            <thead className="bg-slate-50 border-b border-[var(--border)] text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Employé</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Montant</th>
                <th className="px-4 py-3">Échéancier</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered.map((loan) => {
                const deductedCount =
                  loan.installments?.filter((i) => i.status === 'DEDUCTED')
                    .length ?? 0;
                return (
                  <tr key={loan.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {loan.employee
                        ? `${loan.employee.firstName} ${loan.employee.lastName}`
                        : loan.employeeId}
                      <p className="text-[11px] font-normal text-slate-500 truncate max-w-xs">
                        {loan.reason}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {loan.type === 'SALARY_ADVANCE'
                        ? 'Avance sur salaire'
                        : 'Prêt employé'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {formatCurrency(Number(loan.amount))}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {loan.installmentsCount} mens. à partir de{' '}
                      {loan.startPeriod}
                      {loan.installments && loan.installments.length > 0 && (
                        <span className="block text-[11px] text-slate-500">
                          {deductedCount}/{loan.installments.length} retenue(s)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_STYLE[loan.status]}`}
                      >
                        {loan.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {loan.status === 'REQUESTED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => approveMutation.mutate(loan.id)}
                              className="h-9 px-3 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approuver
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingId(loan.id);
                                setRejectionReason('');
                              }}
                              className="h-9 px-3 rounded-md border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100 inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              Rejeter
                            </button>
                          </>
                        )}
                        {loan.status === 'APPROVED' && canDisburse && (
                          <button
                            type="button"
                            onClick={() => setDisbursingLoan(loan)}
                            className="h-9 px-3 rounded-[var(--radius-sm)] bg-[var(--brand)] text-[var(--brand-foreground)] text-xs font-semibold hover:brightness-95 inline-flex items-center gap-1"
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            Décaisser
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ModalShell
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Demande d’avance ou prêt employé"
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ErpSelect<AdvanceLoanType>
              label="Nature"
              value={form.type}
              onChange={(val) =>
                setForm((p) => ({
                  ...p,
                  type: val,
                  installmentsCount: val === 'SALARY_ADVANCE' ? 1 : p.installmentsCount,
                }))
              }
              options={[
                { value: 'SALARY_ADVANCE', label: 'Avance sur salaire (1 mois)' },
                { value: 'EMPLOYEE_LOAN', label: 'Prêt employé (étalé)' },
              ]}
              className="w-full"
            />
            <label className="text-xs font-semibold text-slate-700">
              Montant demandé (FCFA)
              <input
                type="number"
                required
                min={1000}
                value={form.amount}
                onChange={(e) =>
                  setForm((p) => ({ ...p, amount: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm tabular-nums"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Mensualités (mois)
              <input
                type="number"
                min={1}
                max={24}
                disabled={form.type === 'SALARY_ADVANCE'}
                value={form.type === 'SALARY_ADVANCE' ? 1 : form.installmentsCount}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    installmentsCount: Number(e.target.value),
                  }))
                }
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm tabular-nums disabled:bg-slate-100"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Mois de début de retenue
              <input
                type="month"
                required
                value={form.startPeriod}
                onChange={(e) =>
                  setForm((p) => ({ ...p, startPeriod: e.target.value }))
                }
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm tabular-nums"
              />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700">
            Motif
            <textarea
              required
              rows={2}
              value={form.reason}
              onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
              className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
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
        isOpen={!!disbursingLoan}
        onClose={() => setDisbursingLoan(null)}
        title="Décaisser l’avance / prêt"
        closeOnBackdrop={false}
      >
        {disbursingLoan && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              disburseMutation.mutate({
                id: disbursingLoan.id,
                accountId: treasuryAccountId,
                ref: reference || undefined,
              });
            }}
            className="space-y-4"
          >
            <div className="rounded-md bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <p className="font-semibold text-slate-900">
                Montant : {formatCurrency(Number(disbursingLoan.amount))}
              </p>
              <p className="text-slate-600 tabular-nums">
                Remboursement en {disbursingLoan.installmentsCount} mensualité(s)
                dès {disbursingLoan.startPeriod}
              </p>
            </div>
            <ErpSelect
              label="Compte de trésorerie source"
              value={treasuryAccountId}
              onChange={setTreasuryAccountId}
              placeholder="Sélectionnez un compte..."
              options={treasuryAccounts.map((acc) => ({
                value: acc.id,
                label: `${acc.accountName} (${formatCurrency(Number(acc.balance))})`,
              }))}
              className="w-full"
            />
            <label className="block text-xs font-semibold text-slate-700">
              Référence pièce (optionnel)
              <input
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
                placeholder="VIR / CHQ / CAISSE..."
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setDisbursingLoan(null)}
              >
                Annuler
              </Button>
              <Button
                type="submit"
                variant="brand"
                disabled={!treasuryAccountId}
                isLoading={disburseMutation.isPending}
              >
                Confirmer le décaissement
              </Button>
            </div>
          </form>
        )}
      </ModalShell>

      <ModalShell
        isOpen={!!rejectingId}
        onClose={() => setRejectingId(null)}
        title="Rejeter la demande"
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
              Rejeter
            </Button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

export default AdvancesLoansPanel;
