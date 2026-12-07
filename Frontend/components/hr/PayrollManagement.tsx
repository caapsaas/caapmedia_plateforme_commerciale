import React, { useState, useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  Subsidiary,
  PayrollRecord,
  PayrollStatus,
  Employee,
  UserRole,
  PaymentMethod,
  PayrollPaymentBatch,
  TreasuryAccount,
} from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import ViewSignatureModal from './ViewSignatureModal';
import PayrollDetailsModal from './PayrollDetailsModal';
import PayrollSignatureModal from './PayrollSignatureModal';
import { exportToCsv } from '../../utils/csvExporter';
import { exportToPdf } from '../../utils/pdfExporter';
import IconPrint from '../icons/IconPrint';
import IconExport from '../icons/IconExport';
import IconPdf from '../icons/IconPdf';
import IconEye from '../icons/IconEye';
import { UseMutateFunction, useQuery, useQueryClient } from '@tanstack/react-query';
import SearchBar from './SearchBar';
import {
  getPayrollRecordsGlobal,
  accumulateCharges,
  submitPayrollPeriod,
  validatePayrollPeriod,
  listPayrollBatches,
  createPayrollBatch,
  approvePayrollBatch,
  downloadPayslipPdf,
  downloadBatchTransferOrderPdf,
} from '../../services/apihr/apiPayroll';
import { getTreasuryAccounts } from '../../services/apiFinance/apiTreasury';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import { ErpKpiCard, ErpSelect, SegmentedProgressBar } from '../ui';
import ModalShell from '../ui/ModalShell';
import Button from '../ui/Button';
import {
  Banknote,
  CheckCircle2,
  Clock,
  Download,
  Send,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface ProcessPayrollResponse {
  count: number;
  message: string;
}

interface PayrollManagementProps {
  subsidiary: Subsidiary;
  employees: Employee[];
  payrolls: PayrollRecord[];
  isLoading?: boolean;
  onProcessPayroll: UseMutateFunction<
    ProcessPayrollResponse,
    Error,
    { period: string; subsidiaryId?: string; riskGroup?: 'A' | 'B' | 'C' },
    unknown
  >;
  onSaveSignature: UseMutateFunction<
    PayrollRecord,
    Error,
    { payrollId: string; signature: string },
    unknown
  >;
}

const getLocalPayrollPeriod = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const PayrollManagement: React.FC<PayrollManagementProps> = ({
  subsidiary,
  employees,
  payrolls,
  isLoading = false,
  onProcessPayroll,
  onSaveSignature,
}) => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // États des modales
  const [viewingSignature, setViewingSignature] = useState<{
    name: string;
    signature: string;
  } | null>(null);
  const [signingRecord, setSigningRecord] = useState<PayrollRecord | null>(null);
  const [viewingDetails, setViewingDetails] = useState<PayrollRecord | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState(
    getLocalPayrollPeriod(),
  );
  const [isProcessing, setIsProcessing] = useState(false);

  // Lot 7 : 4-stage workflow & batches
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [batchMethod, setBatchMethod] = useState<PaymentMethod>(
    PaymentMethod.BANK_TRANSFER,
  );
  const [batchTreasuryId, setBatchTreasuryId] = useState('');
  const [batchNotes, setBatchNotes] = useState('');
  const [workflowBusy, setWorkflowBusy] = useState(false);

  const activeRole = user?.activeRole ?? user?.userRole;
  const isFinanceOrSuper =
    activeRole === UserRole.FINANCIAL_DIRECTOR ||
    activeRole === UserRole.SUPER_ADMIN;
  // Mirrors the backend @Roles on validate-period, which also lets ADMIN validate.
  const canValidatePeriod = isFinanceOrSuper || activeRole === UserRole.ADMIN;

  // État pour la sélection de filiale (SUPER_ADMIN uniquement)
  const [selectedSubsidiaryId, setSelectedSubsidiaryId] = useState<string | undefined>(
    (user?.userRole === UserRole.SUPER_ADMIN || user?.additionalRoles?.includes(UserRole.SUPER_ADMIN))
      ? undefined
      : subsidiary.id
  );

  // État pour la vue globale (SUPER_ADMIN uniquement)
  const [globalView, setGlobalView] = useState(false);
  const [globalPayrolls, setGlobalPayrolls] = useState<PayrollRecord[]>([]);
  const [isLoadingGlobal, setIsLoadingGlobal] = useState(false);

  // États pour les charges
  const [isGeneratingCharges, setIsGeneratingCharges] = useState(false);
  const [showRegenerateModal, setShowRegenerateModal] = useState(false);
  const [chargesData, setChargesData] = useState<any>(null);
  const [showChargesConfirmation, setShowChargesConfirmation] = useState(false);

  // Vérifier si l'utilisateur est SUPER_ADMIN
  const isSuperAdmin = user?.userRole === UserRole.SUPER_ADMIN || user?.additionalRoles?.includes(UserRole.SUPER_ADMIN);

  // Filiale cible pour les opérations
  const targetSubsidiaryId = selectedSubsidiaryId || subsidiary.id;

  const { data: batches = [] } = useQuery<PayrollPaymentBatch[]>({
    queryKey: ['payroll-batches', targetSubsidiaryId, selectedPeriod],
    queryFn: () =>
      listPayrollBatches({
        period: selectedPeriod,
        subsidiaryId: targetSubsidiaryId,
      }),
    enabled: !!targetSubsidiaryId && !globalView,
  });

  const { data: treasuryAccounts = [] } = useQuery<TreasuryAccount[]>({
    queryKey: ['treasury-accounts', targetSubsidiaryId],
    queryFn: () => getTreasuryAccounts(targetSubsidiaryId),
    enabled: !!targetSubsidiaryId && !globalView,
  });

  const refreshPayrollWorkflow = () => {
    queryClient.invalidateQueries({ queryKey: ['payrolls'] });
    queryClient.invalidateQueries({ queryKey: ['payroll-batches'] });
    queryClient.invalidateQueries({ queryKey: ['treasury-accounts'] });
  };

  // Handler pour basculer la vue globale
  const handleToggleGlobalView = async () => {
    if (globalView) {
      // Retour à la vue filiale
      setGlobalView(false);
      setGlobalPayrolls([]);
    } else {
      // Passer à la vue globale
      setIsLoadingGlobal(true);
      try {
        const data = await getPayrollRecordsGlobal();
        setGlobalPayrolls(data);
        setGlobalView(true);
        toast.success('Vue globale', 'Affichage de toutes les filiales');
      } catch (error) {
        toast.error('Erreur', 'Impossible de charger les données globales');
      } finally {
        setIsLoadingGlobal(false);
      }
    }
  };

  // Handler pour aller à la page de gestion des bonus
  const handleGoToBonus = () => {
    navigate({ to: '/dashboard/hr/bonus' });
  };

  // Handler pour accumuler les charges patronales (affiche modale)
  const handleAccumulateCharges = async () => {
    const month = selectedPeriod;

    if (!month) {
      toast.error('Période invalide', 'Sélectionnez une période valide');
      return;
    }
    if (!targetSubsidiaryId) {
      toast.error('Filiale requise', 'Sélectionnez une filiale avant de calculer les charges.');
      return;
    }

    setIsGeneratingCharges(true);
    try {
      const result: any = await accumulateCharges(month, targetSubsidiaryId);

      if (result.totalPayrolls === 0) {
        setIsGeneratingCharges(false);
        toast.info('Aucune donnée', `Aucune fiche de paie trouvée pour ${month}`);
      } else {
        setChargesData(result);
        setShowChargesConfirmation(true);
        setIsGeneratingCharges(false);
      }
    } catch (error: any) {
      setIsGeneratingCharges(false);
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        'Impossible de récupérer les charges.';
      toast.error('Erreur', msg);
    }
  };

  const closeChargesSummary = () => {
    setShowChargesConfirmation(false);
    setChargesData(null);
  };

  // Utiliser les données globales ou filiales selon la vue
  const currentPayrolls = globalView ? globalPayrolls : payrolls;

  // Filtrage des fiches de paie
  const filteredPayrolls = useMemo(() => {
    const payrollsArray = Array.isArray(currentPayrolls) ? currentPayrolls : [];
    return payrollsArray.filter((record) => {
      const searchLower = searchTerm.toLowerCase();
      const period = record.payrollPeriod || record.period || '';
      const matchesSearch =
        record.employeeName?.toLowerCase().includes(searchLower) ||
        period.toLowerCase().includes(searchLower);
      const matchesPeriod = selectedPeriod ? period === selectedPeriod : true;
      return matchesSearch && matchesPeriod;
    });
  }, [currentPayrolls, searchTerm, selectedPeriod]);
  const { pageItems: pagePayrolls, meta: payrollsMeta, setPage } = useClientPagination(filteredPayrolls);

  // Résumé financier
  const summary = useMemo(() => {
    const totalGross = filteredPayrolls.reduce(
      (sum, r) => sum + Number(r.grossSalary || 0),
      0,
    );
    const totalNet = filteredPayrolls.reduce(
      (sum, r) => sum + Number(r.netSalary || 0),
      0,
    );
    const totalDeductions = filteredPayrolls.reduce(
      (sum, r) => sum + Number(r.deductions || 0),
      0,
    );
    const pendingCount = filteredPayrolls.filter(
      (r) =>
        r.status === PayrollStatus.DRAFT ||
        r.status === PayrollStatus.PENDING ||
        r.status === PayrollStatus.VALIDATED ||
        r.status === PayrollStatus.IN_PAYMENT,
    ).length;
    const paidCount = filteredPayrolls.filter(
      (r) =>
        r.status === PayrollStatus.PAID || r.status === PayrollStatus.SIGNED,
    ).length;
    const draftCount = filteredPayrolls.filter(
      (r) => r.status === PayrollStatus.DRAFT && !r.submittedAt,
    ).length;
    const pendingValidationCount = filteredPayrolls.filter(
      (r) =>
        r.status === PayrollStatus.DRAFT || r.status === PayrollStatus.PENDING,
    ).length;
    const validatedCount = filteredPayrolls.filter(
      (r) => r.status === PayrollStatus.VALIDATED,
    ).length;

    return {
      totalGross,
      totalNet,
      totalDeductions,
      pendingCount,
      paidCount,
      draftCount,
      pendingValidationCount,
      validatedCount,
    };
  }, [filteredPayrolls]);

  // Historique réel de la masse salariale par période (Payroll Overview)
  const payrollHistorySeries = useMemo(() => {
    const byPeriod = new Map<string, { period: string; net: number; gross: number; count: number }>();
    for (const r of Array.isArray(currentPayrolls) ? currentPayrolls : []) {
      const p = r.payrollPeriod || r.period;
      if (!p) continue;
      const entry = byPeriod.get(p) ?? { period: p, net: 0, gross: 0, count: 0 };
      entry.net += Number(r.netSalary || 0);
      entry.gross += Number(r.grossSalary || 0);
      entry.count += 1;
      byPeriod.set(p, entry);
    }
    return Array.from(byPeriod.values()).sort((a, b) => a.period.localeCompare(b.period)).slice(-12);
  }, [currentPayrolls]);

  // ============================================================
  // HANDLERS
  // ============================================================

  const handleSign = (record: PayrollRecord) => {
    setSigningRecord(record);
  };

  const handleSaveSignature = (payrollId: string, signature: string) => {
    onSaveSignature(
      { payrollId, signature },
      {
        onSuccess: () => {
          toast.success(
            'Signature enregistrée',
            'La fiche de paie a été signée et marquée comme payée.',
          );
          setSigningRecord(null);
        },
        onError: () => {
          toast.error(
            'Erreur de signature',
            "Impossible d'enregistrer la signature.",
          );
        },
      },
    );
  };

  const handleProcessPayroll = (forceRegenerate: boolean = false) => {
    // Nettoyage + validation stricte YYYY-MM
    const period = (selectedPeriod || '').trim();

    if (!period || !/^\d{4}-\d{2}$/.test(period)) {
      toast.error('Période invalide', 'Utilisez le format YYYY-MM (ex: 2026-07)');
      return;
    }

    setIsProcessing(true);

    // La page parent fournit la filiale active; le backend en a besoin pour
    // les utilisateurs globaux et vérifie le scope pour les autres rôles.
    const payload: any = {
      period,
      subsidiaryId: targetSubsidiaryId,
      riskGroup: 'A',
      forceRegenerate
    };

    onProcessPayroll(
      payload,
      {
        onSuccess: (data: any) => {
          setIsProcessing(false);
          setShowRegenerateModal(false);

          // Si aucune fiche créée et aucune régénérée, proposer la régénération
          if (data.count === 0 && data.regenerated === 0 && !forceRegenerate) {
            setShowRegenerateModal(true);
            return;
          }

          if (data.count === 0 && data.regenerated === 0) {
            toast.info(
              'Aucune nouvelle fiche',
              data.message || 'Tous les employés ont déjà une fiche pour cette période.',
            );
          } else {
            const message = data.regenerated
              ? `${data.regenerated} fiche(s) régénérée(s) + ${data.count} fiche(s) créée(s)`
              : `${data.count} fiche(s) de paie créée(s)`;
            toast.success(
              'Paie générée',
              data.message || message,
            );
          }
        },
        onError: (error: any) => {
          setIsProcessing(false);
          const msg =
            error?.response?.data?.message ||
            error?.message ||
            'Une erreur est survenue lors de la génération de la paie.';
          toast.error('Erreur de traitement', msg);
        },
      },
    );
  };

  const handleRegenerateConfirm = () => {
    handleProcessPayroll(true);
  };

  const getStatusClass = (status: PayrollStatus | string) => {
    switch (status) {
      case PayrollStatus.SIGNED:
        return 'bg-emerald-100 text-emerald-900 border border-emerald-200';
      case PayrollStatus.PAID:
        return 'bg-green-100 text-green-800';
      case PayrollStatus.VALIDATED:
        return 'bg-sky-100 text-sky-800';
      case PayrollStatus.IN_PAYMENT:
        return 'bg-indigo-100 text-indigo-800';
      case PayrollStatus.PENDING:
        return 'bg-amber-100 text-amber-800';
      case PayrollStatus.DRAFT:
        return 'bg-slate-100 text-slate-700';
      default:
        return 'bg-slate-100 text-slate-800';
    }
  };

  const handleSubmitPeriod = async () => {
    setWorkflowBusy(true);
    try {
      const res = await submitPayrollPeriod({
        period: selectedPeriod,
        subsidiaryId: targetSubsidiaryId,
      });
      toast.success(
        'Période soumise au DAF',
        `${res.submittedCount} fiche(s) envoyée(s) en validation.`,
      );
      refreshPayrollWorkflow();
    } catch (err: any) {
      toast.error('Erreur', err?.response?.data?.message || 'Soumission impossible.');
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleValidatePeriod = async () => {
    setWorkflowBusy(true);
    try {
      const res = await validatePayrollPeriod({
        period: selectedPeriod,
        subsidiaryId: targetSubsidiaryId,
      });
      toast.success(
        'Budget paie validé',
        `${res.validatedCount} fiche(s) validée(s) · Dettes DGI/CNPS accumulées.`,
      );
      refreshPayrollWorkflow();
    } catch (err: any) {
      toast.error('Erreur validation', err?.response?.data?.message || 'Validation impossible.');
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchTreasuryId) return;
    setWorkflowBusy(true);
    try {
      const batch = await createPayrollBatch({
        period: selectedPeriod,
        subsidiaryId: targetSubsidiaryId,
        paymentMethod: batchMethod,
        treasuryAccountId: batchTreasuryId,
        notes: batchNotes || undefined,
      });
      toast.success(
        t('hrLot7.batch.batchCreatedTitle'),
        t('hrLot7.batch.batchCreatedBody', {
          reference: batch.reference,
          count: batch.recordsCount,
        }),
      );
      setIsBatchModalOpen(false);
      setBatchNotes('');
      refreshPayrollWorkflow();
    } catch (err: any) {
      toast.error(
        'Erreur paiement lot',
        err?.response?.data?.message || 'Vérifiez le solde et les fiches validées.',
      );
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleApproveBatch = async (batchId: string) => {
    setWorkflowBusy(true);
    try {
      await approvePayrollBatch(batchId);
      toast.success('Lot approuvé et payé', 'Les salaires et mensualités ont été soldés.');
      refreshPayrollWorkflow();
    } catch (err: any) {
      toast.error('Erreur approbation', err?.response?.data?.message || 'Action impossible.');
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleDownloadPayslip = async (record: PayrollRecord) => {
    try {
      const blob = await downloadPayslipPdf(record.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bulletin-${record.payrollPeriod}-${record.employeeName.replace(/\s+/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Erreur PDF', 'Impossible de télécharger le bulletin.');
    }
  };

  const handleDownloadTransferOrder = async (batch: PayrollPaymentBatch) => {
    try {
      const blob = await downloadBatchTransferOrderPdf(batch.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ordre-virement-${batch.reference}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Erreur PDF', 'Impossible de générer l’ordre de virement.');
    }
  };

  const handlePrint = () => {
    window.print();
    toast.info('Impression', "La page est en cours d'impression.");
  };

  const handleExportCsv = () => {
    try {
      const headers = [
        { key: 'employeeName', label: t('hr.payroll.employee') },
        { key: 'payrollPeriod', label: t('hr.payroll.period') },
        { key: 'grossSalary', label: 'Brut' },
        { key: 'deductions', label: 'Retenues' },
        { key: 'netSalary', label: t('hr.payroll.netSalary') },
        { key: 'paymentDate', label: t('hr.payroll.paymentDate') },
        { key: 'status', label: t('hr.payroll.status') },
      ];
      const data = filteredPayrolls.map((r) => ({
        ...r,
        payrollPeriod: r.payrollPeriod || r.period,
        status: t(`hr.payroll.status_${r.status}`),
      }));
      exportToCsv('registre_paie', headers, data);
      toast.success('Export CSV', 'Export réalisé avec succès.');
    } catch {
      toast.error('Erreur export', "Impossible d'exporter en CSV.");
    }
  };

  const handleExportPdf = () => {
    try {
      const headers = [
        { key: 'employeeName', label: t('hr.payroll.employee') },
        { key: 'payrollPeriod', label: t('hr.payroll.period') },
        { key: 'grossSalary', label: 'Brut' },
        { key: 'deductions', label: 'Retenues' },
        { key: 'netSalary', label: t('hr.payroll.netSalary') },
        { key: 'status', label: t('hr.payroll.status') },
      ];
      const data = filteredPayrolls.map((r) => ({
        employeeName: r.employeeName,
        payrollPeriod: r.payrollPeriod || r.period,
        grossSalary: formatCurrency(Number(r.grossSalary || 0)),
        deductions: formatCurrency(Number(r.deductions || 0)),
        netSalary: formatCurrency(Number(r.netSalary || 0)),
        status: t(`hr.payroll.status_${r.status}`),
      }));
      exportToPdf(t('hr.payroll.title'), headers, data, 'paie');
      toast.success('Export PDF', 'Export réalisé avec succès.');
    } catch {
      toast.error('Erreur export', "Impossible d'exporter en PDF.");
    }
  };

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div className="space-y-5">
      <section className="rounded-[var(--radius-md)] bg-white p-5 sm:p-6 border border-[var(--border)]">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">{t('hr.title')}</p>
            <h3 className="text-2xl font-semibold tracking-tight text-slate-900">{t('hr.payroll.title')}</h3>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-500">{t('hr.payroll.subtitle')}</p>
            {globalView && <p className="mt-2 inline-flex rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700">{t('hr.payroll.globalView')}</p>}
          </div>

          <div className="flex flex-wrap items-end gap-2.5 no-print xl:justify-end">
            <label className="text-xs font-medium text-slate-500">
              <span className="mb-1.5 block">{t('hr.payroll.period')}</span>
              <input type="month" value={selectedPeriod} onChange={(e) => setSelectedPeriod(e.target.value)} className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 shadow-sm outline-none transition focus:border-lime-400 focus:ring-4 focus:ring-lime-100" />
            </label>
            {isSuperAdmin && (
              <button onClick={handleToggleGlobalView} disabled={isLoadingGlobal} className={`h-10 rounded-xl border px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${globalView ? 'border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                {isLoadingGlobal ? t('hr.payroll.loading') : globalView ? t('hr.payroll.subsidiaryView') : t('hr.payroll.globalView')}
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 no-print">
          <button onClick={() => handleProcessPayroll()} disabled={isProcessing || globalView} className="inline-flex h-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-foreground)] shadow-2xs transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50" title={t('hr.payroll.processHelp')}>
            {isProcessing ? t('hr.payroll.processing') : t('hr.payroll.process')}
          </button>
          {summary.draftCount > 0 && !globalView && (
            <button onClick={handleSubmitPeriod} disabled={workflowBusy} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50">
              <Send className="w-3.5 h-3.5" />
              {t('hrLot7.actions.submitPeriod')} ({summary.draftCount})
            </button>
          )}
          {summary.pendingValidationCount > 0 && canValidatePeriod && !globalView && (
            <button onClick={handleValidatePeriod} disabled={workflowBusy} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              {t('hrLot7.actions.validatePeriod')} ({summary.pendingValidationCount})
            </button>
          )}
          {summary.validatedCount > 0 && !globalView && (
            <button onClick={() => setIsBatchModalOpen(true)} disabled={workflowBusy} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--radius-md)] bg-emerald-600 px-3 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t('hrLot7.actions.payByBatch')} ({summary.validatedCount})
            </button>
          )}
          <button onClick={handleGoToBonus} className="inline-flex h-9 items-center justify-center rounded-[var(--radius-md)] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50">{t('hr.payroll.bonusPayments')}</button>
          <button onClick={handleAccumulateCharges} disabled={isGeneratingCharges || globalView} className="inline-flex h-9 items-center justify-center rounded-[var(--radius-md)] border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
            {isGeneratingCharges ? t('hr.payroll.generatingCharges') : t('hr.payroll.generateCharges')}
          </button>
          <button onClick={() => navigate({ to: '/dashboard/hr/signing' })} className="inline-flex h-9 items-center justify-center rounded-[var(--radius-md)] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">{t('hr.payroll.goToPayments')}</button>
          <span className="mx-1 hidden h-6 border-l border-slate-200 sm:block" />
          <div className="ml-auto flex items-center gap-1">
            <button onClick={handlePrint} className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900" title={t('common.print')} aria-label={t('common.print')}><IconPrint className="h-4 w-4" /></button>
            <button onClick={handleExportCsv} className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900" title={t('common.export')} aria-label={t('common.export')}><IconExport className="h-4 w-4" /></button>
            <button onClick={handleExportPdf} className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900" title={t('common.exportPdf')} aria-label={t('common.exportPdf')}><IconPdf className="h-4 w-4" /></button>
          </div>
        </div>
      </section>

      {/* Bento Asymétrique Paie (modèle Payroll Overview : 2×2 KPIs + Courbe historique) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ErpKpiCard
            label={t('hr.payroll.records')}
            value={filteredPayrolls.length}
            icon={<Users className="w-4 h-4" />}
            tone="indigo"
            hint={`${summary.paidCount} payée(s) · ${summary.pendingCount} attente`}
          />
          <ErpKpiCard
            label={t('hr.payroll.totalGross')}
            value={formatCurrency(summary.totalGross)}
            icon={<Wallet className="w-4 h-4" />}
            tone="sky"
            hint={`Retenues : ${formatCurrency(summary.totalDeductions)}`}
          />
          <ErpKpiCard
            label={t('hr.payroll.totalNet')}
            value={formatCurrency(summary.totalNet)}
            icon={<Banknote className="w-4 h-4" />}
            tone="emerald"
            hint="Net à verser"
          />
          <ErpKpiCard
            label={t('hr.payroll.pending')}
            value={summary.pendingCount}
            icon={<Clock className="w-4 h-4" />}
            tone={summary.pendingCount > 0 ? 'amber' : 'lime'}
            hint={summary.pendingCount > 0 ? 'À signer' : 'Toutes soldées'}
            actionLabel={summary.pendingCount > 0 ? 'Signer' : undefined}
            onClick={summary.pendingCount > 0 ? () => navigate({ to: '/dashboard/hr/signing' }) : undefined}
          />
        </div>

        <div className="lg:col-span-7 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-[#65A30D]" />
                Évolution de la masse salariale
              </p>
              <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
                {formatCurrency(summary.totalNet)}
              </p>
              <p className="text-[11px] text-slate-400">
                Période sélectionnée ({selectedPeriod}) · {payrollHistorySeries.length} mois historisé(s)
              </p>
            </div>
          </div>

          <div className="h-44 w-full">
            {payrollHistorySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-[var(--border)] rounded-[var(--radius-md)]">
                Aucun historique de paie disponible sur ces périodes.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={payrollHistorySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="payrollNetGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#84CC16" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#84CC16" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                  <YAxis
                    hide
                    domain={[0, 'auto']}
                  />
                  <Tooltip
                    formatter={(val: number) => [formatCurrency(val), 'Net à payer']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E6ECF2',
                      fontSize: '12px',
                      boxShadow: '0 8px 24px -6px rgba(15,23,42,0.12)',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="net"
                    stroke="#65A30D"
                    strokeWidth={2.2}
                    fill="url(#payrollNetGrad)"
                    dot={{ r: 3.5, fill: '#84CC16', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                    activeDot={{ r: 5, fill: '#3F5300', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <SegmentedProgressBar
        title="Avancement des versements de paie"
        totalLabel={`${filteredPayrolls.length} bulletin(s)`}
        totalValue={formatCurrency(summary.totalNet)}
        segments={[
          {
            key: 'paid',
            label: 'Payées',
            countLabel: `${summary.paidCount} bull.`,
            value: summary.paidCount,
            formattedValue: `${summary.paidCount}`,
            barClass: 'bg-emerald-500',
            dotClass: 'bg-emerald-500',
          },
          {
            key: 'pending',
            label: 'En attente',
            countLabel: `${summary.pendingCount} bull.`,
            value: summary.pendingCount,
            formattedValue: `${summary.pendingCount}`,
            barClass: 'bg-amber-400',
            dotClass: 'bg-amber-400',
          },
        ]}
      />

      {!globalView && batches.length > 0 && (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 space-y-3 no-print">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
              Lots de paiement — {selectedPeriod} ({batches.length})
            </h4>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {batches.map((b) => (
              <div
                key={b.id}
                className="rounded-[var(--radius-md)] border border-slate-200 p-3 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {b.reference}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      b.status === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>
                <p className="text-slate-600 tabular-nums">
                  {b.recordsCount} salarié(s) ·{' '}
                  <strong className="text-slate-900">
                    {formatCurrency(Number(b.totalAmount))}
                  </strong>
                </p>
                <p className="text-[11px] text-slate-500">
                  {b.paymentMethod} · {b.treasuryAccount?.accountName || 'Compte'}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {b.status === 'PENDING_MAKER_CHECKER' && isFinanceOrSuper && (
                    <button
                      type="button"
                      disabled={workflowBusy || b.createdById === user?.id}
                      onClick={() => handleApproveBatch(b.id)}
                      className="h-8 px-2.5 rounded bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {t('hrLot7.actions.approveBatch')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadTransferOrder(b)}
                    className="h-8 px-2.5 rounded border border-slate-200 bg-white text-slate-700 text-[11px] font-medium hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    {t('hrLot7.actions.downloadTransferOrder')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recherche */}
      <div className="no-print">
        <SearchBar
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder={t('common.search') || 'Rechercher un employé ou une période...'}
          className="max-w-md"
        />
      </div>

      {/* Tableau */}
      <div className="overflow-hidden rounded-[var(--radius-md)] bg-white border border-[var(--border)]">
       <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-left text-sm text-slate-600">
          <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3.5">{t('hr.payroll.employee')}</th>
              {globalView && <th className="px-5 py-3.5">{t('hr.payroll.subsidiary')}</th>}
              <th className="px-5 py-3.5">{t('hr.payroll.period')}</th>
              <th className="px-5 py-3.5 text-right">{t('hr.payroll.gross')}</th>
              <th className="px-5 py-3.5 text-right">{t('hr.payroll.deductions')}</th>
              <th className="px-5 py-3.5 text-right">{t('hr.payroll.netSalary')}</th>
              <th className="px-5 py-3.5">{t('hr.payroll.paymentDate')}</th>
              <th className="px-5 py-3.5 text-center">{t('hr.payroll.status')}</th>
              <th className="px-5 py-3.5 text-right no-print">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <TableSkeleton rows={7} columns={globalView ? 9 : 8} />
            ) : filteredPayrolls.length === 0 ? (
              <tr>
                <td colSpan={globalView ? 9 : 8}>
                  <EmptyState icon="finance" title={t('hr.payroll.title')} description={t('hr.payroll.noPayrollFound')} />
                </td>
              </tr>
            ) : (
              pagePayrolls.map((record) => (
                <tr
                  key={record.id}
                  className="border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50/70"
                >
                  <td className="px-5 py-4 font-medium text-slate-900">
                    <div className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-semibold text-slate-600">{record.employeeName?.split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase()}</span>{record.employeeName}</div>
                  </td>
                  {globalView && (
                    <td className="px-5 py-4 text-sm text-slate-600">
                      {(record as any).subsidiary?.subsidiaryName || '—'}
                    </td>
                  )}
                  <td className="px-5 py-4 text-sm text-slate-600">
                    {record.payrollPeriod || record.period}
                  </td>
                  <td className="px-5 py-4 text-right tabular-nums">
                    {formatCurrency(Number(record.grossSalary || 0))}
                  </td>
                  <td className="px-5 py-4 text-right tabular-nums text-slate-500">
                    {formatCurrency(Number(record.deductions || 0))}
                  </td>
                  <td className="px-5 py-4 text-right font-semibold tabular-nums text-slate-900">
                    {formatCurrency(Number(record.netSalary || 0))}
                  </td>
                  <td className="px-5 py-4 text-sm text-slate-500">
                    {record.paymentDate
                      ? new Date(record.paymentDate).toLocaleDateString('fr-FR')
                      : '—'}
                  </td>
                  <td className="px-5 py-4 text-center">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${getStatusClass(record.status)}`}
                    >
                      {t(`hrLot7.payrollStages.${record.status}`) || t(`hr.payroll.status_${record.status}`)}
                    </span>
                  </td>
                  {/* <td className="px-4 py-3 text-center no-print">
                    {record.signature ? (
                      <button
                        onClick={() =>
                          setViewingSignature({
                            name: record.employeeName,
                            signature: record.signature!,
                          })
                        }
                        className="flex items-center mx-auto space-x-1 px-3 py-1 bg-green-100 text-green-700 text-xs font-semibold rounded-md hover:bg-green-200 transition-colors"
                      >
                        <IconSignature className="h-4 w-4" />
                        <span>{t('common.view')}</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => handleSign(record)}
                        className="px-3 py-1 bg-blue-500 text-white text-xs font-semibold rounded-md hover:bg-blue-600 transition-colors"
                      >
                        {t('hr.payroll.sign')}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center space-x-1 no-print">
                    <button
                      onClick={() => setViewingDetails(record)}
                      className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-full transition-colors"
                      title="Voir le détail"
                    >
                      <IconEye className="h-5 w-5" />
                    </button>
                  </td> */}
                  <td className="px-5 py-4 text-right no-print">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDownloadPayslip(record)}
                        className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                        title={t('hrLot7.actions.downloadPayslip')}
                        aria-label={t('hrLot7.actions.downloadPayslip')}
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      <button onClick={() => setViewingDetails(record)} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900" title={t('hr.payroll.details')} aria-label={t('hr.payroll.details')}><IconEye className="h-4 w-4" /></button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <Pagination meta={payrollsMeta} onPageChange={setPage} />
       </div>
      </div>

      {/* Modale de confirmation régénération */}
      {showRegenerateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
            <div className="bg-gradient-to-r from-orange-500 to-orange-600 px-6 py-4 text-white">
              <h2 className="text-lg font-bold">⚠️ Régénérer les fiches de paie</h2>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-slate-700">
                Cette action va <strong>supprimer et regénérer</strong> toutes les fiches de paie existantes pour la période <strong>{selectedPeriod}</strong> avec les données actuelles des employés.
              </p>
              <p className="text-sm text-slate-600">
                ✅ Utilisez cette option après avoir modifié les informations d'un employé (salaire, bonus, etc.)
              </p>
            </div>
            <div className="bg-slate-50 px-6 py-4 flex justify-end gap-2">
              <button
                onClick={() => setShowRegenerateModal(false)}
                className="px-4 py-2 bg-slate-300 text-slate-800 font-semibold rounded-md hover:bg-slate-400 transition-colors"
              >
                Annuler
              </button>
              <button
                onClick={handleRegenerateConfirm}
                disabled={isProcessing}
                className="px-4 py-2 bg-[var(--brand)] text-[var(--brand-foreground)] font-semibold rounded-[var(--radius-sm)] hover:brightness-95 transition-[filter] disabled:opacity-50"
              >
                {isProcessing ? 'Régénération...' : 'Regénérer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale de confirmation des charges - Design moderne */}
      {showChargesConfirmation && chargesData && (() => {
        // Calculer le total de toutes les charges affichées
        let totalAllCharges = 0;

        // Salaires nets
        Object.values(chargesData.salaryDeductions.byPaymentMethod).forEach((deductions: any) => {
          totalAllCharges += deductions.netSalary;
        });

        // Charges patronales
        Object.values(chargesData.employerCharges).forEach((charge: any) => {
          totalAllCharges += charge.amount;
        });

        // Primes mensuelles
        totalAllCharges += chargesData.monthlyPrimes?.totalPrimes || 0;

        // Bonus nets
        totalAllCharges += chargesData.bonusCharges?.netBonusesTotal || 0;

        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4">
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            {/* En-tête avec gradient vert */}
            <div className="border-b border-slate-100 bg-white px-6 py-5 text-slate-900 sm:px-8">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight">Résumé des charges</h2>
                  <p className="mt-1 text-sm text-slate-500">Période : {selectedPeriod} · {chargesData.totalPayrolls} fiche(s)</p>
                </div>
              </div>
            </div>

            {/* Contenu scrollable */}
            <div className="max-h-[65vh] space-y-4 overflow-y-auto p-5 sm:p-6">
              {/* Salaires par mode de paiement - SECTION PRINCIPALE */}
              {chargesData.salaryDeductions?.grandTotal > 0 && (
                <div className="bg-[var(--brand-soft)]/50 rounded-xl p-5 border border-[#D9F19C]">
                  <p className="text-sm font-bold text-[var(--brand-text)] mb-4 uppercase tracking-wide">Salaires par mode de paiement</p>
                  <div className="space-y-3">
                    {Object.entries(chargesData.salaryDeductions.byPaymentMethod).map(([method, deductions]: [string, any]) => {
                      const methodLabel: Record<string, string> = {
                        BANK_TRANSFER: 'Virement bancaire',
                        CHECK: 'Chèque',
                        CASH: 'Espèce',
                        UNKNOWN: 'Autre',
                      };
                      return (
                        <div key={method} className="bg-white rounded-lg p-4 border border-slate-200 hover:border-[#A8CC14] transition-colors">
                          <p className="font-bold text-slate-800 mb-3">{methodLabel[method] || method}</p>
                          <div className="space-y-2 text-sm">
                            <div className="flex justify-between items-center">
                              <span className="text-slate-600">Salaire brut</span>
                              <span className="font-semibold tabular-nums text-slate-900">{formatCurrency(deductions.grossSalary)}</span>
                            </div>
                            <div className="border-t border-slate-100 pt-2"></div>
                            <div className="flex justify-between items-center text-slate-600 text-xs tabular-nums">
                              <span>CNPS</span>
                              <span>{deductions.cnps > 0 ? `- ${formatCurrency(deductions.cnps)}` : '-'}</span>
                            </div>
                            {deductions.cfc > 0 && (
                              <div className="flex justify-between items-center text-slate-600 text-xs tabular-nums">
                                <span>CFC</span>
                                <span>- {formatCurrency(deductions.cfc)}</span>
                              </div>
                            )}
                            {deductions.irpp > 0 && (
                              <div className="flex justify-between items-center text-slate-600 text-xs tabular-nums">
                                <span>IRPP</span>
                                <span>- {formatCurrency(deductions.irpp)}</span>
                              </div>
                            )}
                            {deductions.cac > 0 && (
                              <div className="flex justify-between items-center text-slate-600 text-xs tabular-nums">
                                <span>CAC</span>
                                <span>- {formatCurrency(deductions.cac)}</span>
                              </div>
                            )}
                            {deductions.other > 0 && (
                              <div className="flex justify-between items-center text-slate-600 text-xs tabular-nums">
                                <span>Autres retenues</span>
                                <span>- {formatCurrency(deductions.other)}</span>
                              </div>
                            )}
                            <div className="border-t border-slate-100 pt-2"></div>
                            <div className="flex justify-between items-center bg-[#F4FCE3] p-3 rounded-lg">
                              <span className="font-bold text-[var(--brand-text)]">Salaire net</span>
                              <span className="font-bold text-lg tabular-nums text-[var(--brand-text)]">{formatCurrency(deductions.netSalary)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Charges patronales */}
              {Object.keys(chargesData.employerCharges || {}).length > 0 && (
                <div className="bg-gradient-to-br from-blue-50 to-white rounded-xl p-5 border-2 border-blue-200">
                  <p className="text-sm font-bold text-blue-900 mb-3 uppercase tracking-wide">💼 Charges patronales</p>
                  <div className="space-y-2">
                    {Object.entries(chargesData.employerCharges).map(([type, data]: [string, any]) => (
                      <div key={type} className="flex justify-between text-sm px-3 py-2 bg-white rounded border border-blue-100">
                        <span className="font-medium text-slate-700">{type}</span>
                        <span className="font-bold text-blue-700">{formatCurrency(data.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Primes mensuelles */}
              {chargesData.monthlyPrimes?.totalPrimes > 0 && (
                <div className="bg-gradient-to-br from-purple-50 to-white rounded-xl p-5 border-2 border-purple-200">
                  <p className="text-sm font-bold text-purple-900 mb-3 uppercase tracking-wide">🏆 Primes mensuelles</p>
                  <div className="text-sm space-y-2">
                    <div className="flex justify-between px-3 py-2 bg-white rounded border border-purple-100">
                      <span className="text-slate-600">Total</span>
                      <span className="font-bold text-purple-700">{formatCurrency(chargesData.monthlyPrimes.totalPrimes)}</span>
                    </div>
                    <div className="flex justify-between px-3 py-2 bg-white rounded border border-purple-100 text-xs">
                      <span className="text-slate-600">{chargesData.monthlyPrimes.employeesWithPrimes} employé(s) • Moy. {formatCurrency(chargesData.monthlyPrimes.averagePrimePerEmployee)}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Charges liées aux bonus */}
              {chargesData.bonusCharges?.totalBonuses > 0 && (
                <div className="bg-gradient-to-br from-amber-50 to-white rounded-xl p-5 border-2 border-amber-200">
                  <p className="text-sm font-bold text-amber-900 mb-3 uppercase tracking-wide">🎁 Charges liées aux bonus</p>
                  <div className="text-sm space-y-2">
                    <div className="flex justify-between px-3 py-2 bg-white rounded border border-amber-100">
                      <span className="text-slate-600">{chargesData.bonusCharges.totalBonuses} bonus à payer</span>
                      <span className="font-bold text-amber-700">{formatCurrency(chargesData.bonusCharges.netBonusesTotal)}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Total général - En évidence */}
              <div className="bg-[var(--brand)] rounded-xl p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-[var(--brand-foreground)] uppercase tracking-widest">Montant total des charges</p>
                    <p className="text-xs text-[var(--brand-foreground)]/80 mt-1">Tous les éléments ci-dessus</p>
                  </div>
                  <div className="text-right">
                    <p className="text-3xl font-black tabular-nums text-[var(--brand-foreground)]">
                      {formatCurrency(totalAllCharges)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Boutons d'action */}
            <div className="flex justify-end gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-4 sm:px-6">
              <button
                onClick={closeChargesSummary}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      <ModalShell
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        title={`Payer les salaires validés — ${selectedPeriod}`}
        closeOnBackdrop={false}
      >
        <form onSubmit={handleCreateBatch} className="space-y-4">
          <p className="text-xs text-slate-600">
            {t('hrLot7.batch.batchIntro', { count: summary.validatedCount })}
          </p>
          <ErpSelect<PaymentMethod>
            label="Mode de paiement du lot"
            value={batchMethod}
            onChange={setBatchMethod}
            options={[
              { value: PaymentMethod.BANK_TRANSFER, label: 'Virement bancaire groupé' },
              { value: PaymentMethod.CHECK, label: 'Chèques' },
              { value: PaymentMethod.CASH, label: 'Caisse / Espèces' },
            ]}
            className="w-full"
          />
          <ErpSelect
            label="Compte de trésorerie payeur"
            value={batchTreasuryId}
            onChange={setBatchTreasuryId}
            placeholder="Sélectionnez un compte..."
            options={treasuryAccounts.map((acc) => ({
              value: acc.id,
              label: `${acc.accountName} (${formatCurrency(Number(acc.balance))})`,
            }))}
            className="w-full"
          />
          <label className="block text-xs font-semibold text-slate-700">
            Note / Référence interne
            <input
              type="text"
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
              placeholder="Virement paie fin de mois..."
            />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsBatchModalOpen(false)}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              variant="brand"
              disabled={!batchTreasuryId}
              isLoading={workflowBusy}
            >
              Exécuter le lot
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* Modales */}
      {viewingSignature && (
        <ViewSignatureModal
          isOpen={!!viewingSignature}
          onClose={() => setViewingSignature(null)}
          signatureUrl={viewingSignature.signature}
          name={viewingSignature.name}
        />
      )}

      {signingRecord && (
        <PayrollSignatureModal
          isOpen={!!signingRecord}
          onClose={() => setSigningRecord(null)}
          onSaveSignature={handleSaveSignature}
          record={signingRecord}
        />
      )}

     {viewingDetails && (
  <PayrollDetailsModal
    isOpen={!!viewingDetails}
    onClose={() => setViewingDetails(null)}
    record={viewingDetails}
    company={{
      name: subsidiary?.name,
      address: subsidiary?.address,
      city: '',
      niu: subsidiary?.niu,
      cnpsNumber: '',
      phone: subsidiary?.phone,
      email: subsidiary?.email,
    }}
  />
)}

    </div>
  );
};

export default PayrollManagement;
