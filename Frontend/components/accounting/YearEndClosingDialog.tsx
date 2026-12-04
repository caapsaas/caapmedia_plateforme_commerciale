import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AppropriationInput,
  ClosingLine,
  closeFiscalYearWithEntries,
  previewClosing,
} from '../../services/apiAccounting/apiClosing';
import { FiscalYear } from '../../services/apiAccounting/apiPeriods';
import { useToast } from '../../context/ToastContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { Button } from '../ui';

const fmt = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const errorMessage = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Opération impossible.';

const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none';

const LinesTable: React.FC<{ title: string; lines: ClosingLine[] }> = ({ title, lines }) => (
  <details className="rounded-lg border border-slate-200">
    <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">
      {title} — {lines.length} ligne(s)
    </summary>
    <table className="w-full text-xs">
      <thead className="bg-slate-50 text-slate-500">
        <tr>
          <th className="px-3 py-1.5 text-left font-medium">Compte</th>
          <th className="px-3 py-1.5 text-right font-medium">Débit</th>
          <th className="px-3 py-1.5 text-right font-medium">Crédit</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line, index) => (
          <tr key={`${line.accountNumber}-${index}`} className="border-t border-slate-100">
            <td className="px-3 py-1">{line.accountNumber}</td>
            <td className="px-3 py-1 text-right tabular-nums">{line.debitAmount ? fmt(line.debitAmount) : ''}</td>
            <td className="px-3 py-1 text-right tabular-nums">{line.creditAmount ? fmt(line.creditAmount) : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </details>
);

/**
 * Clôture en deux temps : aperçu des écritures (résultat, affectation, à-nouveaux)
 * recalculé à chaque changement d'affectation, puis passation définitive.
 */
const YearEndClosingDialog: React.FC<{ fiscalYear: FiscalYear; onClose: () => void }> = ({ fiscalYear, onClose }) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [legalReserve, setLegalReserve] = useState('');
  const [dividends, setDividends] = useState('');
  const appropriation: AppropriationInput = {
    legalReserve: Number(legalReserve) || 0,
    dividends: Number(dividends) || 0,
  };

  const { data: plan, isFetching, error } = useQuery({
    queryKey: ['closing-preview', fiscalYear.id, appropriation.legalReserve, appropriation.dividends],
    queryFn: () => previewClosing(fiscalYear.id, appropriation),
    retry: false,
  });

  const closeMutation = useMutation({
    mutationFn: () => closeFiscalYearWithEntries(fiscalYear.id, appropriation),
    onSuccess: () => {
      toast.success(`Exercice ${fiscalYear.name} clôturé, à-nouveaux reportés.`);
      queryClient.invalidateQueries({ queryKey: ['accounting-periods'] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  useEscapeKey(onClose);
  const isProfit = (plan?.result ?? 0) > 0;
  const resultLabel = (result: number) =>
    result === 0 ? 'Résultat nul' : `${result > 0 ? 'Bénéfice' : 'Perte'} de ${fmt(Math.abs(result))} FCFA`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Clôture — ${fiscalYear.name}`}
        className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-t-xl bg-white p-5 shadow-xl sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h4 className="text-base font-semibold text-slate-800">Clôture — {fiscalYear.name}</h4>
          <p className="text-sm text-slate-500">
            Solde les comptes de gestion, affecte le résultat et reporte les soldes de bilan sur l'exercice suivant.
          </p>
        </div>

        <div className={`rounded-lg p-3 ${isProfit ? 'bg-emerald-50' : 'bg-amber-50'}`}>
          <p className="text-xs text-slate-500">Résultat de l'exercice</p>
          <p className={`text-lg font-semibold tabular-nums ${isProfit ? 'text-emerald-700' : 'text-amber-700'}`}>
            {plan ? resultLabel(plan.result) : '…'}
          </p>
        </div>

        {isProfit && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="closing-reserve">Réserve légale (111)</label>
              <input id="closing-reserve" type="number" min={0} className={inputClass} value={legalReserve} onChange={(e) => setLegalReserve(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600" htmlFor="closing-dividends">Dividendes à verser (465)</label>
              <input id="closing-dividends" type="number" min={0} className={inputClass} value={dividends} onChange={(e) => setDividends(e.target.value)} />
            </div>
            <p className="text-xs text-slate-500 sm:col-span-2">Le reste va en report à nouveau (110).</p>
          </div>
        )}

        {error && <p className="text-sm text-red-600">{errorMessage(error)}</p>}

        {plan && (
          <div className="space-y-2">
            <LinesTable title="Détermination du résultat" lines={plan.resultLines} />
            <LinesTable title="Affectation du résultat" lines={plan.appropriationLines} />
            <LinesTable title="À-nouveaux de l'exercice suivant" lines={plan.openingLines} />
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button variant="destructive" onClick={() => closeMutation.mutate()} disabled={!plan || Boolean(error) || isFetching || closeMutation.isPending}>
            {closeMutation.isPending ? 'Clôture…' : 'Clôturer définitivement'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default YearEndClosingDialog;
