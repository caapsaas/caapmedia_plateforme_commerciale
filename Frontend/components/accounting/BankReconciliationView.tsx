import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Link2, Plus, Trash2, Unlink } from 'lucide-react';
import {
  addStatementLines,
  BankReconciliation,
  BookLine,
  completeReconciliation,
  createReconciliation,
  getReconciliations,
  getReconciliationWorkspace,
  matchStatementLine,
  ReconciliationWorkspace,
  removeStatementLine,
  StatementLine,
  unmatchStatementLine,
} from '../../services/apiAccounting/apiBankReconciliation';
import { getTreasuryAccounts } from '../../services/apiFinance/apiTreasury';
import { useToast } from '../../context/ToastContext';
import { Badge, Button, DataTable, ErpSelect } from '../ui';
import TableSkeleton from '../ui/TableSkeleton';
import type { DataTableColumn } from '../ui';

const BANK_ACCOUNT_TYPE = 'BANQUE';
const AMOUNT_TOLERANCE = 0.01;

// `|| 0` évite l'affichage « -0 » quand un total négatif s'annule.
const fmt = (value: string | number) =>
  (Number(value) || 0).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fmtDate = (value: string) => new Date(value).toLocaleDateString('fr-FR');
const errorMessage = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Opération impossible.';
/** Montant vu de la banque : un débit 521 est une entrée d'argent, comme un montant positif du relevé. */
const bookAmount = (line: BookLine) => Number(line.debitAmount) - Number(line.creditAmount);

const inputClass =
  'h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-3 text-sm text-slate-800 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600';

const BankReconciliationView: React.FC = () => {
  const [openId, setOpenId] = useState<string | null>(null);
  return openId ? (
    <Workspace reconciliationId={openId} onBack={() => setOpenId(null)} />
  ) : (
    <ReconciliationList onOpen={setOpenId} />
  );
};

const ReconciliationList: React.FC<{ onOpen: (id: string) => void }> = ({ onOpen }) => {
  const [isCreating, setIsCreating] = useState(false);
  const { data: reconciliations = [], isLoading } = useQuery({
    queryKey: ['bank-reconciliations'],
    queryFn: getReconciliations,
  });

  const columns: DataTableColumn<BankReconciliation>[] = [
    { key: 'account', header: 'Compte bancaire', render: (r) => r.treasuryAccount.accountName },
    { key: 'period', header: 'Période', render: (r) => `${fmtDate(r.periodStart)} → ${fmtDate(r.periodEnd)}` },
    { key: 'closing', header: 'Solde relevé', numeric: true, align: 'right', render: (r) => fmt(r.statementClosingBalance) },
    {
      key: 'status',
      header: 'Statut',
      render: (r) => (
        <Badge variant={r.status === 'COMPLETED' ? 'success' : 'warning'} size="sm">
          {r.status === 'COMPLETED' ? 'Terminé' : 'En cours'}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h3 className="text-xl font-bold text-slate-800">Rapprochement bancaire</h3>
          <p className="text-sm text-slate-500">Pointez chaque ligne du relevé avec l'écriture du compte 52 correspondante.</p>
        </div>
        <Button variant="brand" onClick={() => setIsCreating((v) => !v)}>
          <Plus className="mr-1.5 h-4 w-4" />
          Nouveau rapprochement
        </Button>
      </div>
      <div className="erp-expandable" data-open={isCreating ? 'true' : 'false'}>
        <div className="erp-expandable-inner">
          <CreateForm onCancel={() => setIsCreating(false)} onCreated={onOpen} />
        </div>
      </div>
      <DataTable
        data={reconciliations}
        columns={columns}
        keyExtractor={(r) => r.id}
        isLoading={isLoading}
        onRowClick={(r) => onOpen(r.id)}
        emptyTitle="Aucun rapprochement"
        emptyDescription="Créez-en un à partir du relevé bancaire du mois."
      />
    </div>
  );
};

const CreateForm: React.FC<{ onCancel: () => void; onCreated: (id: string) => void }> = ({ onCancel, onCreated }) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    treasuryAccountId: '',
    periodStart: '',
    periodEnd: '',
    statementOpeningBalance: '',
    statementClosingBalance: '',
  });
  const { data: accounts = [] } = useQuery({ queryKey: ['treasury-accounts'], queryFn: () => getTreasuryAccounts() });
  const bankAccounts = accounts.filter((a) => a.accountType === BANK_ACCOUNT_TYPE);

  const mutation = useMutation({
    mutationFn: () =>
      createReconciliation({
        ...form,
        statementOpeningBalance: Number(form.statementOpeningBalance),
        statementClosingBalance: Number(form.statementClosingBalance),
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['bank-reconciliations'] });
      onCreated(created.id);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: e.target.value }));
  const isValid =
    form.treasuryAccountId && form.periodStart && form.periodEnd && form.statementOpeningBalance !== '' && form.statementClosingBalance !== '';

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <ErpSelect
          label="Compte bancaire"
          required
          value={form.treasuryAccountId}
          onChange={(value) => setForm((current) => ({ ...current, treasuryAccountId: value }))}
          options={bankAccounts.map((a) => ({ value: a.id, label: a.accountName }))}
        />
        <div>
          <label className={labelClass} htmlFor="rec-start">Début du relevé</label>
          <input id="rec-start" type="date" className={inputClass} value={form.periodStart} onChange={set('periodStart')} />
        </div>
        <div>
          <label className={labelClass} htmlFor="rec-end">Fin du relevé</label>
          <input id="rec-end" type="date" className={inputClass} value={form.periodEnd} onChange={set('periodEnd')} />
        </div>
        <div>
          <label className={labelClass} htmlFor="rec-open">Solde initial du relevé</label>
          <input id="rec-open" type="number" className={inputClass} value={form.statementOpeningBalance} onChange={set('statementOpeningBalance')} />
        </div>
        <div>
          <label className={labelClass} htmlFor="rec-close">Solde final du relevé</label>
          <input id="rec-close" type="number" className={inputClass} value={form.statementClosingBalance} onChange={set('statementClosingBalance')} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Annuler</Button>
        <Button variant="brand" onClick={() => mutation.mutate()} disabled={!isValid || mutation.isPending}>Créer</Button>
      </div>
    </div>
  );
};

const Workspace: React.FC<{ reconciliationId: string; onBack: () => void }> = ({ reconciliationId, onBack }) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const queryKey = ['bank-reconciliation', reconciliationId];
  const [statementLineId, setStatementLineId] = useState<string | null>(null);
  const [bookLineIds, setBookLineIds] = useState<Set<string>>(new Set());

  const { data: workspace, isLoading } = useQuery({
    queryKey,
    queryFn: () => getReconciliationWorkspace(reconciliationId),
  });

  const applyWorkspace = (next: ReconciliationWorkspace) => {
    queryClient.setQueryData(queryKey, next);
    setStatementLineId(null);
    setBookLineIds(new Set());
  };
  const onError = (e: unknown) => toast.error(errorMessage(e));

  const matchMutation = useMutation({
    mutationFn: () => matchStatementLine(reconciliationId, statementLineId ?? '', [...bookLineIds]),
    onSuccess: applyWorkspace,
    onError,
  });
  const unmatchMutation = useMutation({
    mutationFn: (lineId: string) => unmatchStatementLine(reconciliationId, lineId),
    onSuccess: applyWorkspace,
    onError,
  });
  const removeMutation = useMutation({
    mutationFn: (lineId: string) => removeStatementLine(reconciliationId, lineId),
    onSuccess: applyWorkspace,
    onError,
  });
  const completeMutation = useMutation({
    mutationFn: () => completeReconciliation(reconciliationId),
    onSuccess: () => {
      toast.success('Rapprochement terminé.');
      queryClient.invalidateQueries({ queryKey: ['bank-reconciliations'] });
      queryClient.invalidateQueries({ queryKey });
    },
    onError,
  });

  if (isLoading || !workspace) {
    return (
      <div className="bg-white border border-[var(--border)] rounded-[var(--radius-md)] overflow-hidden">
        <table className="w-full">
          <tbody>
            <TableSkeleton rows={6} columns={4} />
          </tbody>
        </table>
      </div>
    );
  }

  const { reconciliation, statementLines, unmatchedBookLines, summary } = workspace;
  const isDraft = reconciliation.status === 'DRAFT';
  const selectedStatement = statementLines.find((l) => l.id === statementLineId);
  const selectedBookTotal = unmatchedBookLines.filter((l) => bookLineIds.has(l.id)).reduce((sum, l) => sum + bookAmount(l), 0);
  const canMatch =
    Boolean(selectedStatement) && bookLineIds.size > 0 && Math.abs(selectedBookTotal - Number(selectedStatement?.amount)) <= AMOUNT_TOLERANCE;

  const toggleBookLine = (id: string) =>
    setBookLineIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBack} aria-label="Retour à la liste">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h3 className="text-lg font-bold text-slate-800">{reconciliation.treasuryAccount.accountName}</h3>
            <p className="text-sm text-slate-500">
              Relevé du {fmtDate(reconciliation.periodStart)} au {fmtDate(reconciliation.periodEnd)}
            </p>
          </div>
        </div>
        {isDraft ? (
          <Button variant="brand" onClick={() => completeMutation.mutate()} disabled={!summary.isBalanced || completeMutation.isPending}>
            <CheckCircle2 className="mr-1.5 h-4 w-4" />
            Terminer le rapprochement
          </Button>
        ) : (
          <Badge variant="success">Terminé</Badge>
        )}
      </div>

      <SummaryPanel workspace={workspace} />

      {isDraft && <StatementLineForm reconciliationId={reconciliationId} onSaved={applyWorkspace} />}

      {isDraft && (
        <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="text-slate-600">
            {selectedStatement
              ? `Relevé : ${fmt(selectedStatement.amount)} — écritures sélectionnées : ${fmt(selectedBookTotal)}`
              : 'Choisissez une ligne du relevé, puis les écritures qui lui correspondent.'}
          </span>
          <Button variant="brand" size="sm" onClick={() => matchMutation.mutate()} disabled={!canMatch || matchMutation.isPending}>
            <Link2 className="mr-1.5 h-4 w-4" />
            Pointer
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section aria-label="Lignes du relevé" className="space-y-2">
          <h4 className="text-sm font-semibold text-slate-700">Relevé bancaire</h4>
          <StatementTable
            lines={statementLines}
            isDraft={isDraft}
            selectedId={statementLineId}
            onSelect={setStatementLineId}
            onUnmatch={(id) => unmatchMutation.mutate(id)}
            onRemove={(id) => removeMutation.mutate(id)}
          />
        </section>
        <section aria-label="Écritures non pointées" className="space-y-2">
          <h4 className="text-sm font-semibold text-slate-700">Écritures comptables non pointées</h4>
          <BookTable lines={unmatchedBookLines} isDraft={isDraft} selectedIds={bookLineIds} onToggle={toggleBookLine} />
        </section>
      </div>
    </div>
  );
};

const SummaryPanel: React.FC<{ workspace: ReconciliationWorkspace }> = ({ workspace: { summary } }) => {
  const items = [
    { label: 'Solde comptable', value: summary.bookBalance },
    { label: 'Écritures non pointées', value: -summary.outstandingBookTotal },
    { label: 'Relevé non pointé', value: summary.outstandingStatementTotal },
    { label: 'Solde comptable ajusté', value: summary.adjustedBookBalance },
    { label: 'Solde du relevé', value: summary.statementClosingBalance },
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <div key={item.label} className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-xs text-slate-500">{item.label}</p>
            <p className="text-sm font-semibold tabular-nums text-slate-800">{fmt(item.value)}</p>
          </div>
        ))}
        <div className={`rounded-lg border p-3 ${summary.isBalanced ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
          <p className="text-xs text-slate-500">Écart</p>
          <p className={`text-sm font-semibold tabular-nums ${summary.isBalanced ? 'text-emerald-700' : 'text-red-700'}`}>
            {fmt(summary.difference)}
          </p>
        </div>
      </div>
      {Math.abs(summary.statementMovementsGap) > AMOUNT_TOLERANCE && (
        <p className="text-sm text-red-600">
          Les lignes saisies ne correspondent pas aux soldes du relevé (écart de {fmt(summary.statementMovementsGap)}) : une ligne manque ou est erronée.
        </p>
      )}
    </div>
  );
};

const StatementLineForm: React.FC<{ reconciliationId: string; onSaved: (w: ReconciliationWorkspace) => void }> = ({
  reconciliationId,
  onSaved,
}) => {
  const toast = useToast();
  const empty = { operationDate: '', label: '', reference: '', amount: '' };
  const [line, setLine] = useState(empty);
  const mutation = useMutation({
    mutationFn: () =>
      addStatementLines(reconciliationId, [
        { operationDate: line.operationDate, label: line.label.trim(), reference: line.reference.trim() || undefined, amount: Number(line.amount) },
      ]),
    onSuccess: (workspace) => {
      onSaved(workspace);
      setLine(empty);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const set = (key: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setLine((current) => ({ ...current, [key]: e.target.value }));
  const isValid = line.operationDate && line.label.trim() && line.amount !== '' && Number(line.amount) !== 0;

  return (
    <form
      className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[150px_1fr_160px_160px_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (isValid) mutation.mutate();
      }}
    >
      <div>
        <label className={labelClass} htmlFor="sl-date">Date</label>
        <input id="sl-date" type="date" className={inputClass} value={line.operationDate} onChange={set('operationDate')} />
      </div>
      <div>
        <label className={labelClass} htmlFor="sl-label">Libellé du relevé</label>
        <input id="sl-label" className={inputClass} value={line.label} onChange={set('label')} />
      </div>
      <div>
        <label className={labelClass} htmlFor="sl-ref">Référence</label>
        <input id="sl-ref" className={inputClass} value={line.reference} onChange={set('reference')} />
      </div>
      <div>
        <label className={labelClass} htmlFor="sl-amount">Montant (+ entrée / − sortie)</label>
        <input id="sl-amount" type="number" className={inputClass} value={line.amount} onChange={set('amount')} />
      </div>
      <Button type="submit" variant="outline" disabled={!isValid || mutation.isPending}>
        <Plus className="mr-1.5 h-4 w-4" />
        Ajouter
      </Button>
    </form>
  );
};

const StatementTable: React.FC<{
  lines: StatementLine[];
  isDraft: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUnmatch: (id: string) => void;
  onRemove: (id: string) => void;
}> = ({ lines, isDraft, selectedId, onSelect, onUnmatch, onRemove }) => {
  const columns: DataTableColumn<StatementLine>[] = [
    {
      key: 'select',
      header: '',
      width: '44px',
      render: (l) =>
        isDraft && !l.matchedLines.length ? (
          <input
            type="radio"
            name="statement-line"
            aria-label={`Choisir ${l.label}`}
            checked={selectedId === l.id}
            onClick={(e) => e.stopPropagation()}
            onChange={() => onSelect(l.id)}
            className="h-4 w-4 accent-[#65A30D] cursor-pointer"
          />
        ) : null,
    },
    { key: 'date', header: 'Date', render: (l) => <span className="tabular-nums">{fmtDate(l.operationDate)}</span> },
    { key: 'label', header: 'Libellé', render: (l) => l.label },
    { key: 'amount', header: 'Montant', numeric: true, align: 'right', render: (l) => fmt(l.amount) },
    {
      key: 'state',
      header: '',
      align: 'right',
      render: (l) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {l.matchedLines.length > 0 && <Badge variant="success" size="sm">Pointée</Badge>}
          {isDraft && l.matchedLines.length > 0 && (
            <Button variant="ghost" size="sm" aria-label="Dépointer" onClick={() => onUnmatch(l.id)}>
              <Unlink className="h-4 w-4" />
            </Button>
          )}
          {isDraft && !l.matchedLines.length && (
            <Button variant="ghost" size="sm" aria-label="Supprimer la ligne" onClick={() => onRemove(l.id)}>
              <Trash2 className="h-4 w-4 text-red-600" />
            </Button>
          )}
        </div>
      ),
    },
  ];
  return (
    <DataTable
      data={lines}
      columns={columns}
      keyExtractor={(l) => l.id}
      onRowClick={isDraft ? (l) => { if (!l.matchedLines.length) onSelect(l.id); } : undefined}
      emptyTitle="Relevé vide"
      emptyDescription="Saisissez les lignes du relevé ci-dessus."
    />
  );
};

const BookTable: React.FC<{
  lines: BookLine[];
  isDraft: boolean;
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
}> = ({ lines, isDraft, selectedIds, onToggle }) => {
  const columns: DataTableColumn<BookLine>[] = [
    {
      key: 'select',
      header: '',
      width: '44px',
      render: (l) =>
        isDraft ? (
          <input
            type="checkbox"
            aria-label={`Sélectionner ${l.description}`}
            checked={selectedIds.has(l.id)}
            onClick={(e) => e.stopPropagation()}
            onChange={() => onToggle(l.id)}
            className="h-4 w-4 rounded border-slate-300 accent-[#65A30D] cursor-pointer"
          />
        ) : null,
    },
    { key: 'date', header: 'Date', render: (l) => <span className="tabular-nums">{fmtDate(l.journalEntry.entryDate)}</span> },
    { key: 'label', header: 'Libellé', render: (l) => l.description || l.journalEntry.description },
    { key: 'amount', header: 'Montant', numeric: true, align: 'right', render: (l) => fmt(bookAmount(l)) },
  ];
  return (
    <DataTable
      data={lines}
      columns={columns}
      keyExtractor={(l) => l.id}
      onRowClick={isDraft ? (l) => onToggle(l.id) : undefined}
      emptyTitle="Tout est pointé"
      emptyDescription="Aucune écriture du compte bancaire n'attend de rapprochement."
    />
  );
};

export default BankReconciliationView;
