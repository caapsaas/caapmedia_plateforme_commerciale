import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CashFlowActivity,
  CashFlowStatement,
  getCashFlowStatement,
} from '../../services/apiAccounting/apiReports';
import { FiscalYear } from '../../services/apiAccounting/apiPeriods';
import { useToast } from '../../context/ToastContext';
import SubsidiaryFilter from '../filters/SubsidiaryFilter';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import { Button, ErpSelect } from '../ui';

const ACTIVITIES: { key: CashFlowActivity; label: string }[] = [
  { key: 'operating', label: 'Flux des activités opérationnelles' },
  { key: 'investing', label: "Flux des activités d'investissement" },
  { key: 'financing', label: 'Flux des activités de financement' },
];

const fmt = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 0 });

/** Lignes à plat (titre, détail par compte, sous-total) partagées par l'écran et le PDF. */
function statementRows(statement: CashFlowStatement): { label: string; amount: number; level: 'title' | 'detail' | 'total' }[] {
  const rows: { label: string; amount: number; level: 'title' | 'detail' | 'total' }[] = [
    { label: 'Trésorerie au début de l’exercice', amount: statement.openingCash, level: 'total' },
  ];
  for (const { key, label } of ACTIVITIES) {
    const details = Object.entries(statement.details[key]).sort(([a], [b]) => a.localeCompare(b));
    for (const [account, amount] of details) {
      rows.push({ label: `Compte ${account}`, amount, level: 'detail' });
    }
    rows.push({ label, amount: statement[key], level: 'title' });
  }
  rows.push(
    { label: 'Variation nette de trésorerie', amount: statement.netChange, level: 'total' },
    { label: 'Trésorerie à la fin de l’exercice', amount: statement.closingCash, level: 'total' },
  );
  return rows;
}

const CashFlowStatementView: React.FC<{ fiscalPeriods: FiscalYear[] }> = ({ fiscalPeriods }) => {
  const toast = useToast();
  const [fiscalYearId, setFiscalYearId] = useState('');
  const [subsidiaryId, setSubsidiaryId] = useState('');

  useEffect(() => {
    if (!fiscalYearId && fiscalPeriods.length > 0) {
      setFiscalYearId((fiscalPeriods.find((p) => !p.isClosed) ?? fiscalPeriods[0]).id);
    }
  }, [fiscalPeriods, fiscalYearId]);

  const { data: statement, isLoading, isError } = useQuery({
    queryKey: ['cash-flow-statement', fiscalYearId, subsidiaryId],
    queryFn: () => getCashFlowStatement(fiscalYearId, subsidiaryId || undefined),
    enabled: Boolean(fiscalYearId),
  });

  const yearName = fiscalPeriods.find((p) => p.id === fiscalYearId)?.name ?? '';

  const exportPdf = () => {
    if (!statement) return;
    try {
      const doc = new jsPDF('p', 'mm', 'a4');
      doc.setFontSize(15);
      doc.text('Tableau des flux de trésorerie (méthode directe)', 14, 16);
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text(`Exercice : ${yearName} — Imprimé le ${new Date().toLocaleDateString('fr-FR')}`, 14, 22);
      autoTable(doc, {
        startY: 28,
        head: [['Rubrique', 'Montant (FCFA)']],
        body: statementRows(statement).map((row) => [row.level === 'detail' ? `    ${row.label}` : row.label, fmt(row.amount)]),
        didParseCell: (cell) => {
          const row = statementRows(statement)[cell.row.index];
          if (cell.section === 'body' && row && row.level !== 'detail') cell.cell.styles.fontStyle = 'bold';
        },
        theme: 'grid',
        headStyles: { fillColor: [198, 233, 17], textColor: [0, 0, 0], fontStyle: 'bold' },
        columnStyles: { 1: { halign: 'right' } },
        bodyStyles: { fontSize: 9 },
      });
      doc.save(`TFT_${yearName || 'exercice'}.pdf`);
    } catch {
      toast.error('Erreur lors de la génération du PDF.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h3 className="text-xl font-bold text-slate-800">Tableau des flux de trésorerie</h3>
          <p className="text-sm text-slate-500">Méthode directe, à partir des mouvements des comptes 52, 53 et 57.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ErpSelect
            value={fiscalYearId}
            onChange={setFiscalYearId}
            options={fiscalPeriods.map((p) => ({ value: p.id, label: p.name }))}
            placeholder="Aucun exercice"
            ariaLabel="Exercice fiscal"
            size="sm"
            className="min-w-[160px]"
          />
          <SubsidiaryFilter value={subsidiaryId} onChange={setSubsidiaryId} />
          <Button variant="outline" size="sm" onClick={exportPdf} disabled={!statement}>
            <Download className="mr-1.5 h-4 w-4" />
            PDF
          </Button>
        </div>
      </div>

      {!fiscalYearId ? (
        <EmptyState icon="document" title="Aucun exercice" description="Créez un exercice fiscal dans les paramètres." />
      ) : isLoading ? (
        <TableSkeleton rows={8} columns={2} />
      ) : isError || !statement ? (
        <EmptyState icon="document" title="Tableau indisponible" description="Le calcul a échoué, réessayez plus tard." />
      ) : (
        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-white">
          <table className="w-full text-sm">
            <tbody>
              {statementRows(statement).map((row, index) => (
                <tr
                  key={`${row.label}-${index}`}
                  className={row.level === 'detail' ? 'text-slate-600' : 'border-t border-slate-200 bg-slate-50 font-semibold text-slate-800'}
                >
                  <td className={`px-4 py-2 ${row.level === 'detail' ? 'pl-8' : ''}`}>{row.label}</td>
                  <td className={`px-4 py-2 text-right tabular-nums ${row.amount < 0 ? 'text-red-600' : ''}`}>{fmt(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default CashFlowStatementView;
