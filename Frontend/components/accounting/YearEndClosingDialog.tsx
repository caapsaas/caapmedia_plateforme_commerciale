import React, { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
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

const PREVIEW_DEBOUNCE_MS = 400;

const fmt = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const errorMessage = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Opération impossible.';

const inputClass =
  'h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-3 text-sm text-slate-800 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40';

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
  const [appropriation, setAppropriation] = useState<AppropriationInput>({ legalReserve: 0, dividends: 0 });

  // L'aperçu n'est recalculé qu'après une pause de saisie, pas à chaque chiffre tapé.
  useEffect(() => {
    const handle = setTimeout(
      () => setAppropriation({ legalReserve: Number(legalReserve) || 0, dividends: Number(dividends) || 0 }),
      PREVIEW_DEBOUNCE_MS,
    );
    return () => clearTimeout(handle);
  }, [legalReserve, dividends]);
  const isTyping =
    appropriation.legalReserve !== (Number(legalReserve) || 0) || appropriation.dividends !== (Number(dividends) || 0);

  // keepPreviousData : sans lui, `plan` repasse à undefined pendant le chargement et
  // les champs d'affectation disparaissent en pleine saisie.
  const { data: plan, isFetching, error } = useQuery({
    queryKey: ['closing-preview', fiscalYear.id, appropriation.legalReserve, appropriation.dividends],
    queryFn: () => previewClosing(fiscalYear.id, appropriation),
    placeholderData: keepPreviousData,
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

  // Le résultat ne dépend pas de l'affectation : on garde le dernier connu pour que
  // les champs restent affichés (et corrigeables) quand une affectation est refusée.
  const [result, setResult] = useState<number | null>(null);
  useEffect(() => {
    if (plan) setResult(plan.result);
  }, [plan]);

  useEscapeKey(onClose);
  const isProfit = (result ?? 0) > 0;
  const resultLabel = (value: number) =>
    value === 0 ? 'Résultat nul' : `${value > 0 ? 'Bénéfice' : 'Perte'} de ${fmt(Math.abs(value))} FCFA`;

  return (
    <div className="fixed inset-0 z-50 modal-backdrop flex items-end justify-center sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Clôture — ${fiscalYear.name}`}
        className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-t-[var(--radius-lg)] border border-[var(--border)] bg-white p-5 shadow-2xl sm:rounded-[var(--radius-lg)] animate-modal-in"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h4 className="text-base font-semibold text-slate-900">Clôture — {fiscalYear.name}</h4>
            <p className="text-sm text-slate-500 mt-0.5">
              Solde les comptes de gestion, affecte le résultat et reporte les soldes de bilan sur l'exercice suivant.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className={`rounded-lg p-3 ${isProfit ? 'bg-emerald-50' : 'bg-amber-50'}`}>
          <p className="text-xs text-slate-500">Résultat de l'exercice</p>
          <p className={`text-lg font-semibold tabular-nums ${isProfit ? 'text-emerald-700' : 'text-amber-700'}`}>
            {result === null ? '…' : resultLabel(result)}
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

        {plan && !error && (
          <div className="space-y-2">
            <LinesTable title="Détermination du résultat" lines={plan.resultLines} />
            <LinesTable title="Affectation du résultat" lines={plan.appropriationLines} />
            <LinesTable title="À-nouveaux de l'exercice suivant" lines={plan.openingLines} />
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button variant="destructive" isLoading={closeMutation.isPending} onClick={() => closeMutation.mutate()} disabled={!plan || Boolean(error) || isFetching || isTyping || closeMutation.isPending}>
            {closeMutation.isPending ? 'Clôture…' : 'Clôturer définitivement'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default YearEndClosingDialog;
