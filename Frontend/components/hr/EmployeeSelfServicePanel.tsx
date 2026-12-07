import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileSignature, Lock, UserCheck } from 'lucide-react';
import { getMyEmployeeProfile, setEmployeePin } from '../../services/apihr/apiEmployees';
import { getMyRegularizations } from '../../services/apihr/apiRegularizations';
import { getMyLeaveRequests } from '../../services/apihr/apiLeaveRequests';
import { getMyAdvancesLoans } from '../../services/apihr/apiAdvancesLoans';
import {
  downloadPayslipPdf,
  getMyPayrolls,
  signMyPayrollRecord,
} from '../../services/apihr/apiPayroll';
import { PayrollRecord, PayrollStatus } from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import PayrollSignatureModal from './PayrollSignatureModal';

const EmployeeSelfServicePanel: React.FC = () => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [pinInput, setPinInput] = useState('');
  const [signingRecord, setSigningRecord] = useState<PayrollRecord | null>(null);

  const { data: myProfile } = useQuery({
    queryKey: ['my-employee-profile'],
    queryFn: getMyEmployeeProfile,
  });
  const { data: myPayrolls = [] } = useQuery({
    queryKey: ['my-payrolls'],
    queryFn: getMyPayrolls,
  });
  const { data: myRegs = [] } = useQuery({
    queryKey: ['my-regularizations'],
    queryFn: getMyRegularizations,
  });
  const { data: myLeaves = [] } = useQuery({
    queryKey: ['my-leave-requests'],
    queryFn: getMyLeaveRequests,
  });
  const { data: myLoans = [] } = useQuery({
    queryKey: ['my-advances-loans'],
    queryFn: getMyAdvancesLoans,
  });

  const pinMutation = useMutation({
    mutationFn: () => {
      if (!myProfile?.id) throw new Error('Profil salarié absent');
      return setEmployeePin(myProfile.id, pinInput);
    },
    onSuccess: () => {
      toast.success('PIN mis à jour', 'Votre nouveau PIN de pointage est actif.');
      setPinInput('');
      queryClient.invalidateQueries({ queryKey: ['my-employee-profile'] });
    },
    onError: () => toast.error('Erreur', 'Le PIN doit comporter 4 à 8 chiffres.'),
  });

  const signMutation = useMutation({
    mutationFn: ({ payrollId, signature }: { payrollId: string; signature: string }) =>
      signMyPayrollRecord(payrollId, signature),
    onSuccess: () => {
      toast.success('Bulletin émargé', 'Signature électronique enregistrée.');
      setSigningRecord(null);
      queryClient.invalidateQueries({ queryKey: ['my-payrolls'] });
    },
    onError: (err: any) =>
      toast.error('Erreur', err?.response?.data?.message || 'Émargement impossible.'),
  });

  const handleDownloadPdf = async (record: PayrollRecord) => {
    try {
      const blob = await downloadPayslipPdf(record.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bulletin-${record.payrollPeriod}-${record.employeeName.replace(/\s+/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Téléchargement impossible', 'Impossible de générer le PDF.');
    }
  };

  if (!myProfile) {
    return (
      <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <UserCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <p className="text-sm font-semibold text-slate-900">
          Aucun dossier salarié rattaché à votre compte
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Demandez au service RH de lier votre email professionnel à votre fiche employé.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {myProfile.firstName} {myProfile.lastName}
              </h3>
              <p className="text-xs text-slate-500">
                {myProfile.positions} · {myProfile.department}
              </p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
              {myProfile.hasPin ? 'PIN pointage actif' : 'PIN non configuré'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div>
              <p className="text-slate-500">Congés annuels restants</p>
              <p className="text-base font-bold text-slate-900 tabular-nums">
                {myProfile.leaveBalance?.annual ?? 0} j
              </p>
            </div>
            <div>
              <p className="text-slate-500">Régularisations</p>
              <p className="text-base font-bold text-slate-900 tabular-nums">
                {myRegs.length}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Demandes de congés</p>
              <p className="text-base font-bold text-slate-900 tabular-nums">
                {myLeaves.length}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Avances / prêts</p>
              <p className="text-base font-bold text-slate-900 tabular-nums">
                {myLoans.length}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
            <Lock className="w-4 h-4 text-slate-500" />
            Mon code PIN de pointage
          </div>
          <p className="text-xs text-slate-500">
            Code personnel à 4–8 chiffres exigé lors du pointage QR.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) =>
                setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))
              }
              placeholder="Nouveau PIN (4-8 chiffres)"
              className="h-9 flex-1 rounded-md border border-slate-300 px-3 text-sm tabular-nums"
            />
            <button
              type="button"
              disabled={!/^\d{4,8}$/.test(pinInput) || pinMutation.isPending}
              onClick={() => pinMutation.mutate()}
              className="h-9 px-3 rounded-md bg-[var(--brand)] text-[var(--brand-foreground)] text-xs font-semibold disabled:opacity-50"
            >
              Valider
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-[var(--border)]">
          <h4 className="text-sm font-semibold text-slate-900">
            Mes bulletins de paie
          </h4>
        </div>
        {myPayrolls.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-500">
            Aucun bulletin généré pour votre profil pour le moment.
          </p>
        ) : (
          <table className="w-full text-xs text-left text-slate-700">
            <thead className="bg-slate-50 border-b border-[var(--border)] text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Période</th>
                <th className="px-4 py-2.5 text-right">Brut</th>
                <th className="px-4 py-2.5 text-right">Retenues</th>
                <th className="px-4 py-2.5 text-right">Net à payer</th>
                <th className="px-4 py-2.5">Statut</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {myPayrolls.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-medium tabular-nums">
                    {rec.payrollPeriod}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCurrency(Number(rec.grossSalary))}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-red-600">
                    -{formatCurrency(Number(rec.deductions))}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                    {formatCurrency(Number(rec.netSalary))}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                      {t(`hrLot7.payrollStages.${rec.status}`)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(rec)}
                        className="h-9 px-3 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Bulletin PDF
                      </button>
                      {rec.status === PayrollStatus.PAID && !rec.signature && (
                        <button
                          type="button"
                          onClick={() => setSigningRecord(rec)}
                          className="h-9 px-3 rounded-md bg-[var(--brand)] text-[var(--brand-foreground)] font-semibold inline-flex items-center gap-1"
                        >
                          <FileSignature className="w-3.5 h-3.5" />
                          Émarger
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {signingRecord && (
        <PayrollSignatureModal
          isOpen={!!signingRecord}
          onClose={() => setSigningRecord(null)}
          record={signingRecord}
          onSaveSignature={(payrollId, signature) =>
            signMutation.mutate({ payrollId, signature })
          }
        />
      )}
    </div>
  );
};

export default EmployeeSelfServicePanel;
