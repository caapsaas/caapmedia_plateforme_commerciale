import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import { PayrollRecord } from '../../types';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import DocumentHeader from '../common/DocumentHeader';
import DocumentFooter from '../common/DocumentFooter';
import DocumentWatermark from '../common/DocumentWatermark';
import { exportElementToPdf, printElementAsPdf } from '../../utils/pdfUtils';

interface PayrollDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: PayrollRecord | null;
}

const PayrollDetailsModal: React.FC<PayrollDetailsModalProps> = ({
  isOpen,
  onClose,
  record,
}) => {
  const { subsidiary } = useAuth();
  const { t } = useI18n();

  if (!isOpen || !record) return null;

  const period = record.payrollPeriod || record.period || '—';
  const paymentDate = record.paymentDate
    ? new Date(record.paymentDate).toLocaleDateString('fr-FR')
    : '—';

  const baseSalary = Number(record.baseSalary || 0);
  const bonus = Number(record.bonus || 0);
  const allowances = Number(record.allowances || 0);
  const overtime = Number(record.overtime || 0);
  const otherEarnings = Number(record.otherEarnings || 0);
  const grossSalary = Number(record.grossSalary || 0);

  const cnpsEmployee = Number(record.cnpsEmployee || 0);
  const cfcEmployee = Number(record.cfcEmployee || 0);
  const irpp = Number(record.irpp || 0);
  const cac = Number(record.cac || 0);
  const otherDeductions = Number(record.otherDeductions || 0);
  const totalDeductions = Number(record.deductions || 0);
  const netSalary = Number(record.netSalary || 0);

  const cnpsEmployer = Number(record.cnpsEmployer || 0);
  const cfcEmployer = Number(record.cfcEmployer || 0);
  const fne = Number(record.fne || 0);
  const totalEmployerCost = Number(
    record.totalEmployerCost ||
      grossSalary + cnpsEmployer + cfcEmployer + fne,
  );

  const handlePrint = () => {
    printElementAsPdf(`payroll-${record.id}`, {
      title: `Bulletin_Paie_${record.employeeName}_${period}`,
    });
  };

  const handleExportPdf = async () => {
    await exportElementToPdf(`payroll-${record.id}`, {
      filename: `Bulletin_Paie_${record.employeeName}_${period}.pdf`,
      orientation: 'portrait',
    });
  };

  const cnpsBase = Math.min(grossSalary, 750_000);

  const fmt = (n: number) =>
    n > 0
      ? n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '';

  return (
    <>
      <style>{`
        @media print {
          body > * { display: none !important; }
          .print-modal-overlay {
            display: block !important;
            position: static !important;
            background: none !important;
            z-index: auto !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .print-modal-overlay > div {
            display: block !important;
            box-shadow: none !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
          }
          .print-content {
            display: block !important;
            box-shadow: none !important;
            width: 100% !important;
            max-width: 100% !important;
            max-height: none !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            background: white !important;
          }
          .print-actions-bar,
          .print-modal-header { display: none !important; }
          .print-preview-scroll {
            padding: 0 !important;
            background: white !important;
            overflow: visible !important;
          }
          .print-area {
            display: block !important;
            background: white !important;
            width: 100% !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
          }
        }
      `}</style>

      <div
        className="print-modal-overlay fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-3 sm:p-5"
        role="dialog"
        aria-modal="true"
        onClick={onClose}
      >
        <div
          className="print-content bg-white w-full max-w-5xl rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* En-tête modale sobre */}
          <div className="print-modal-header px-6 py-4 bg-white border-b border-[var(--border)] flex items-center justify-between gap-4 shrink-0">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                {t('payrollPrint.title')} — {record.employeeName || '—'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {t('payrollPrint.period', { period })}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="h-8 w-8 rounded-[var(--radius-sm)] text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Zone d'aperçu document A4 */}
          <div className="print-preview-scroll overflow-y-auto flex-1 bg-slate-100 p-4 sm:p-6">
            <div
              id={`payroll-${record.id}`}
              className="print-area relative w-[210mm] p-8 bg-white mx-auto text-[11px] leading-tight text-slate-900 font-sans shadow-sm border border-slate-200"
            >
              <DocumentWatermark />

              {/* EN-TÊTE OFFICIEL CAAPMEDIA */}
              {subsidiary && <DocumentHeader subsidiary={subsidiary} showFiscalInfo />}

              {/* TITRE & MÉTADONNÉES DOCUMENT */}
              <div className="flex justify-between items-start gap-6 mb-6 pb-4 border-b border-slate-200">
                <div>
                  <h1 className="font-bold text-2xl text-slate-900 uppercase tracking-tight">
                    {t('payrollPrint.title')}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    {t('payrollPrint.period', { period })}
                  </p>
                </div>
                <div className="text-right space-y-1 text-xs">
                  {record.employeeId && (
                    <p className="text-slate-600">
                      <span className="text-slate-400 uppercase text-[10px] tracking-wide mr-1.5">
                        Matricule
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {record.employeeId}
                      </span>
                    </p>
                  )}
                  <p className="text-slate-600">
                    Date de paiement :{' '}
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {paymentDate}
                    </span>
                  </p>
                </div>
              </div>

              {/* BLOC SALARIÉ (style aligné sur Facture / Bon de commande) */}
              <div className="grid grid-cols-2 gap-8 mb-6">
                <div className="rounded-[var(--radius-sm)] border border-slate-200 bg-slate-50/60 px-4 py-3">
                  <h3 className="font-semibold text-slate-500 uppercase text-[10px] tracking-[0.1em] mb-1.5 border-b border-slate-200 pb-1">
                    Bénéficiaire
                  </h3>
                  <p className="font-bold text-sm text-slate-900">
                    {record.employeeName || 'N/A'}
                  </p>
                  {(record as any).position && (
                    <p className="text-[11px] text-slate-600 mt-1">
                      Poste : <span className="font-medium text-slate-800">{(record as any).position}</span>
                    </p>
                  )}
                </div>

                <div className="rounded-[var(--radius-sm)] border border-slate-200 bg-slate-50/60 px-4 py-3">
                  <h3 className="font-semibold text-slate-500 uppercase text-[10px] tracking-[0.1em] mb-1.5 border-b border-slate-200 pb-1">
                    Synthèse du versement
                  </h3>
                  <div className="flex justify-between text-[11px] text-slate-600">
                    <span>Statut</span>
                    <span className="font-semibold text-slate-900">
                      {record.status ? t(`hr.payroll.status_${record.status}`) : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-600 mt-1">
                    <span>Net à payer</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {netSalary.toLocaleString('fr-FR')} FCFA
                    </span>
                  </div>
                </div>
              </div>

              {/* TABLEAU PRINCIPAL (style DocumentTable CaapMedia) */}
              <div className="mb-5 overflow-hidden border-y border-slate-200">
                <table className="w-full text-[11px] text-left text-slate-700 border-collapse">
                  <thead className="text-[10px] text-slate-700 uppercase bg-slate-50 border-b-2 border-[#c6e911]">
                    <tr>
                      <th className="px-3 py-2.5 text-left font-semibold tracking-wide w-[38%]">
                        Éléments de paie
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold tracking-wide w-[13%]">
                        Base
                      </th>
                      <th className="px-3 py-2.5 text-center font-semibold tracking-wide w-[10%]">
                        Taux
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold tracking-wide w-[13%]">
                        À déduire
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold tracking-wide w-[13%]">
                        À payer
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold tracking-wide w-[13%]">
                        Ch. patronales
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {/* GAINS */}
                    <tr className="border-b border-slate-100 bg-white">
                      <td className="px-3 py-2 font-medium text-slate-900">Salaire de base</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(baseSalary)}</td>
                      <td className="px-3 py-2 text-center text-slate-400">—</td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900">
                        {fmt(baseSalary)}
                      </td>
                      <td className="px-3 py-2"></td>
                    </tr>

                    {bonus > 0 && (
                      <tr className="border-b border-slate-100 bg-slate-50/60">
                        <td className="px-3 py-2">Primes / Bonus</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(bonus)}</td>
                        <td className="px-3 py-2 text-center text-slate-400">—</td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(bonus)}</td>
                        <td className="px-3 py-2"></td>
                      </tr>
                    )}

                    {allowances > 0 && (
                      <tr className="border-b border-slate-100 bg-white">
                        <td className="px-3 py-2">Indemnités</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(allowances)}</td>
                        <td className="px-3 py-2 text-center text-slate-400">—</td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(allowances)}</td>
                        <td className="px-3 py-2"></td>
                      </tr>
                    )}

                    {overtime > 0 && (
                      <tr className="border-b border-slate-100 bg-slate-50/60">
                        <td className="px-3 py-2">Heures supplémentaires</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(overtime)}</td>
                        <td className="px-3 py-2 text-center text-slate-400">—</td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(overtime)}</td>
                        <td className="px-3 py-2"></td>
                      </tr>
                    )}

                    {otherEarnings > 0 && (
                      <tr className="border-b border-slate-100 bg-white">
                        <td className="px-3 py-2">Autres gains</td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(otherEarnings)}</td>
                        <td className="px-3 py-2 text-center text-slate-400">—</td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-right tabular-nums">{fmt(otherEarnings)}</td>
                        <td className="px-3 py-2"></td>
                      </tr>
                    )}

                    {/* Salaire brut */}
                    <tr className="border-y border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <td className="px-3 py-2">Salaire brut</td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(grossSalary)}</td>
                      <td className="px-3 py-2"></td>
                    </tr>

                    {/* COTISATIONS SALARIÉ */}
                    <tr className="bg-white">
                      <td colSpan={6} className="px-3 pt-3 pb-1 font-semibold text-[10px] uppercase tracking-wider text-slate-500">
                        Cotisations salariales & retenues fiscales
                      </td>
                    </tr>

                    {cnpsEmployee > 0 && (
                      <tr className="border-b border-slate-100 bg-white">
                        <td className="px-3 py-1.5 pl-5">CNPS Pension vieillesse</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(cnpsBase)}</td>
                        <td className="px-3 py-1.5 text-center tabular-nums">4,20 %</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(cnpsEmployee)}</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5"></td>
                      </tr>
                    )}

                    {cfcEmployee > 0 && (
                      <tr className="border-b border-slate-100 bg-slate-50/60">
                        <td className="px-3 py-1.5 pl-5">Crédit Foncier – CFC</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(grossSalary)}</td>
                        <td className="px-3 py-1.5 text-center tabular-nums">1,00 %</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(cfcEmployee)}</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5"></td>
                      </tr>
                    )}

                    {irpp > 0 && (
                      <tr className="border-b border-slate-100 bg-white">
                        <td className="px-3 py-1.5 pl-5">IRPP (Impôt sur le revenu)</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">
                          {fmt(grossSalary - cnpsEmployee - cfcEmployee)}
                        </td>
                        <td className="px-3 py-1.5 text-center text-slate-400">—</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(irpp)}</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5"></td>
                      </tr>
                    )}

                    {cac > 0 && (
                      <tr className="border-b border-slate-100 bg-slate-50/60">
                        <td className="px-3 py-1.5 pl-5">CAC (10 % IRPP)</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(irpp)}</td>
                        <td className="px-3 py-1.5 text-center tabular-nums">10 %</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(cac)}</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5"></td>
                      </tr>
                    )}

                    {otherDeductions > 0 && (
                      <tr className="border-b border-slate-100 bg-white">
                        <td className="px-3 py-1.5 pl-5">Autres retenues (avances / prêts / absences)</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5 text-center text-slate-400">—</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(otherDeductions)}</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5"></td>
                      </tr>
                    )}

                    {/* Total cotisations salariales */}
                    <tr className="border-y border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <td className="px-3 py-2">Total des cotisations et retenues</td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmt(totalDeductions)}
                      </td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                    </tr>

                    {/* CHARGES PATRONALES */}
                    <tr className="bg-white">
                      <td colSpan={6} className="px-3 pt-3 pb-1 font-semibold text-[10px] uppercase tracking-wider text-slate-500">
                        Charges patronales
                      </td>
                    </tr>

                    {cnpsEmployer > 0 && (
                      <tr className="border-b border-slate-100 bg-white">
                        <td className="px-3 py-1.5 pl-5">CNPS Employeur</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(cnpsBase)}</td>
                        <td className="px-3 py-1.5 text-center text-slate-400">—</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(cnpsEmployer)}</td>
                      </tr>
                    )}

                    {cfcEmployer > 0 && (
                      <tr className="border-b border-slate-100 bg-slate-50/60">
                        <td className="px-3 py-1.5 pl-5">Crédit Foncier Employeur</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(grossSalary)}</td>
                        <td className="px-3 py-1.5 text-center tabular-nums">1,50 %</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(cfcEmployer)}</td>
                      </tr>
                    )}

                    {fne > 0 && (
                      <tr className="border-b border-slate-100 bg-white">
                        <td className="px-3 py-1.5 pl-5">FNE – Fonds National de l’Emploi</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(grossSalary)}</td>
                        <td className="px-3 py-1.5 text-center tabular-nums">1,00 %</td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5"></td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{fmt(fne)}</td>
                      </tr>
                    )}

                    {/* Total charges patronales */}
                    <tr className="border-y border-slate-200 bg-slate-50 font-semibold text-slate-900">
                      <td className="px-3 py-2">Total charges patronales</td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {fmt(cnpsEmployer + cfcEmployer + fne)}
                      </td>
                    </tr>

                    {/* NET À PAYER */}
                    <tr className="bg-[#f4fce3] border-y-2 border-[#c6e911]">
                      <td className="px-3 py-3 font-bold text-sm text-slate-900" colSpan={4}>
                        Net à payer
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-sm text-slate-900 tabular-nums">
                        {fmt(netSalary)}
                      </td>
                      <td className="px-3 py-3"></td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* BANDEAU RÉCAPITULATIF CUMULS */}
              <div className="mb-6 overflow-hidden border-y border-slate-200">
                <table className="w-full text-[10px] text-slate-700 border-collapse">
                  <thead className="bg-slate-50 text-slate-700 uppercase border-b-2 border-[#c6e911]">
                    <tr>
                      <th className="px-2 py-2 text-left font-semibold w-[9%]">Cumul</th>
                      <th className="px-2 py-2 text-center font-semibold">Heures</th>
                      <th className="px-2 py-2 text-center font-semibold">Heures suppl.</th>
                      <th className="px-2 py-2 text-right font-semibold">Brut</th>
                      <th className="px-2 py-2 text-right font-semibold">Plafond CNPS</th>
                      <th className="px-2 py-2 text-right font-semibold">Net imposable</th>
                      <th className="px-2 py-2 text-right font-semibold">Ch. patronales</th>
                      <th className="px-2 py-2 text-right font-semibold">Coût global</th>
                      <th className="px-2 py-2 text-right font-semibold">Total versé</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-100 bg-white">
                      <td className="px-2 py-2 font-semibold text-slate-900">Mensuel</td>
                      <td className="px-2 py-2 text-center tabular-nums">
                        {(record as any).hours || '—'}
                      </td>
                      <td className="px-2 py-2 text-center tabular-nums">
                        {(record as any).overtimeHours || '—'}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(grossSalary)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{fmt(cnpsBase)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {fmt(grossSalary - cnpsEmployee - cfcEmployee)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {fmt(cnpsEmployer + cfcEmployer + fne)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums font-semibold text-slate-900">
                        {fmt(totalEmployerCost)}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums font-semibold text-slate-900">
                        {fmt(netSalary)}
                      </td>
                    </tr>
                    {(record as any).annualGross != null && (
                      <tr className="bg-slate-50/70">
                        <td className="px-2 py-2 font-semibold text-slate-900">Annuel</td>
                        <td className="px-2 py-2 text-center tabular-nums">
                          {(record as any).annualHours || '—'}
                        </td>
                        <td className="px-2 py-2 text-center">—</td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {fmt(Number((record as any).annualGross || 0))}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {fmt(Number((record as any).annualCnpsCeiling || 0))}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {fmt(Number((record as any).annualTaxable || 0))}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {fmt(Number((record as any).annualEmployerCharges || 0))}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {fmt(Number((record as any).annualTotalCost || 0))}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">
                          {fmt(Number((record as any).annualNet || 0))}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* SIGNATURES */}
              <div className="grid grid-cols-2 gap-12 mt-6 mb-4">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                    Signature de l’employeur
                  </p>
                  <div className="border-b border-slate-400 h-14" />
                  <p className="text-[9px] text-slate-400 text-center mt-1">Date & Signature</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
                    Signature du salarié
                  </p>
                  {record.signature ? (
                    <div className="flex flex-col items-center">
                      <img
                        src={record.signature}
                        alt="Signature"
                        className="h-12 object-contain mb-1"
                      />
                      <div className="border-b border-slate-400 w-full" />
                      <p className="text-[9px] text-slate-400 text-center mt-1">Lu et approuvé</p>
                    </div>
                  ) : (
                    <>
                      <div className="border-b border-slate-400 h-14" />
                      <p className="text-[9px] text-slate-400 text-center mt-1">Lu et approuvé</p>
                    </>
                  )}
                </div>
              </div>

              <p className="text-[9px] italic text-slate-500 mt-4">{t('payrollPrint.keepNotice')}</p>

              {/* PIED DE PAGE LÉGAL OFFICIEL */}
              {subsidiary && <DocumentFooter showSignature={false} subsidiary={subsidiary} />}
            </div>
          </div>

          {/* BARRE D'ACTIONS MODALE (sans émojis) */}
          <div className="print-actions-bar px-6 py-3.5 bg-slate-50 border-t border-[var(--border)] flex flex-wrap justify-between items-center gap-3 shrink-0">
            <p className="text-xs text-slate-500">
              {t('payrollPrint.title')} · {record.employeeName || '—'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 border border-slate-200 bg-white text-slate-700 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('common.close')}</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="h-9 px-3.5 border border-slate-200 bg-white text-slate-700 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t('common.print')}</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-xs font-semibold rounded-[var(--radius-sm)] hover:brightness-95 transition-[filter] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('common.exportPdf')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default PayrollDetailsModal;
