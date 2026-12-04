import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2 } from 'lucide-react';
import {
  AgedBalanceRow,
  getAgedBalance,
  getOpenItems,
  letterLines,
  LettrageAccountPrefix,
  OpenItemLine,
} from '../../services/apiAccounting/apiLettrage';
import { useToast } from '../../context/ToastContext';
import Pagination from '../common/Pagination';
import { Button, DataTable } from '../ui';
import type { DataTableColumn } from '../ui';

const PAGE_SIZE = 50;
const BALANCE_TOLERANCE = 0.01;

const PREFIXES: { value: LettrageAccountPrefix; label: string }[] = [
  { value: '411', label: 'Clients (411)' },
  { value: '401', label: 'Fournisseurs (401)' },
];

type View = 'open-items' | 'aged-balance';

const fmt = (value: string | number) =>
  Number(value).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const errorMessage = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Opération impossible.';

const lineBalance = (line: OpenItemLine) => Number(line.debitAmount) - Number(line.creditAmount);

const SegmentedControl = <T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) => (
  <div role="group" aria-label={label} className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={value === option.value}
        onClick={() => onChange(option.value)}
        className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
          value === option.value ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
        }`}
      >
        {option.label}
      </button>
    ))}
  </div>
);

const Lettrage: React.FC = () => {
  const [prefix, setPrefix] = useState<LettrageAccountPrefix>('411');
  const [view, setView] = useState<View>('open-items');

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h3 className="text-xl font-bold text-slate-800">Lettrage des tiers</h3>
          <p className="text-sm text-slate-500">
            Rapprochez factures et règlements d'un même compte ; la balance âgée montre ce qui reste dû.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SegmentedControl label="Comptes" value={prefix} options={PREFIXES} onChange={setPrefix} />
          <SegmentedControl<View>
            label="Vue"
            value={view}
            onChange={setView}
            options={[
              { value: 'open-items', label: 'À lettrer' },
              { value: 'aged-balance', label: 'Balance âgée' },
            ]}
          />
        </div>
      </div>
      {view === 'open-items' ? <OpenItems key={prefix} prefix={prefix} /> : <AgedBalance prefix={prefix} />}
    </div>
  );
};

const OpenItems: React.FC<{ prefix: LettrageAccountPrefix }> = ({ prefix }) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Map<string, OpenItemLine>>(new Map());

  const { data, isLoading } = useQuery({
    queryKey: ['lettrage-open-items', prefix, page],
    queryFn: () => getOpenItems({ accountPrefix: prefix, page, limit: PAGE_SIZE }),
  });

  const selection = [...selected.values()];
  const selectedAccountId = selection[0]?.accountId;
  const selectionBalance = selection.reduce((sum, line) => sum + lineBalance(line), 0);
  const canLetter = selection.length >= 2 && Math.abs(selectionBalance) <= BALANCE_TOLERANCE;

  const letterMutation = useMutation({
    mutationFn: () => letterLines(selection.map((line) => line.id)),
    onSuccess: (result) => {
      toast.success(`Lettrage ${result.lettrageCode} : ${result.lineCount} lignes rapprochées.`);
      setSelected(new Map());
      queryClient.invalidateQueries({ queryKey: ['lettrage-open-items'] });
      queryClient.invalidateQueries({ queryKey: ['lettrage-aged-balance'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const toggle = (line: OpenItemLine) =>
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(line.id)) next.delete(line.id);
      else next.set(line.id, line);
      return next;
    });

  const columns: DataTableColumn<OpenItemLine>[] = [
    {
      key: 'select',
      header: '',
      width: '40px',
      render: (line) => {
        // Un lettrage ne rapproche que des lignes d'un même compte.
        const otherAccount = Boolean(selectedAccountId) && line.accountId !== selectedAccountId;
        return (
          <input
            type="checkbox"
            aria-label={`Sélectionner ${line.description}`}
            checked={selected.has(line.id)}
            disabled={otherAccount}
            onChange={() => toggle(line)}
            className="h-4 w-4 rounded border-slate-300"
          />
        );
      },
    },
    { key: 'date', header: 'Date', render: (l) => new Date(l.journalEntry.entryDate).toLocaleDateString('fr-FR') },
    { key: 'piece', header: 'Pièce', render: (l) => l.journalEntry.sequentialNumber ?? '—' },
    { key: 'account', header: 'Compte', render: (l) => `${l.account.accountNumber} ${l.account.accountName}` },
    { key: 'label', header: 'Libellé', render: (l) => l.description || l.journalEntry.description },
    { key: 'debit', header: 'Débit', numeric: true, align: 'right', render: (l) => (Number(l.debitAmount) ? fmt(l.debitAmount) : '') },
    { key: 'credit', header: 'Crédit', numeric: true, align: 'right', render: (l) => (Number(l.creditAmount) ? fmt(l.creditAmount) : '') },
  ];

  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <span className="text-slate-600">
          {selection.length} ligne(s) sélectionnée(s) — écart{' '}
          <span className={`font-semibold ${canLetter || !selection.length ? 'text-slate-800' : 'text-red-600'}`}>
            {fmt(selectionBalance)} FCFA
          </span>
        </span>
        <div className="flex gap-2">
          {selection.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Map())}>
              Vider la sélection
            </Button>
          )}
          <Button variant="brand" size="sm" onClick={() => letterMutation.mutate()} disabled={!canLetter || letterMutation.isPending}>
            <Link2 className="mr-1.5 h-4 w-4" />
            Lettrer
          </Button>
        </div>
      </div>
      <DataTable
        data={data?.data ?? []}
        columns={columns}
        keyExtractor={(l) => l.id}
        isLoading={isLoading}
        emptyTitle="Rien à lettrer"
        emptyDescription="Toutes les écritures de ces comptes sont rapprochées."
      />
      <Pagination
        meta={{ page, limit: PAGE_SIZE, total, totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1 }}
        onPageChange={setPage}
      />
    </div>
  );
};

const AgedBalance: React.FC<{ prefix: LettrageAccountPrefix }> = ({ prefix }) => {
  const { data, isLoading } = useQuery({
    queryKey: ['lettrage-aged-balance', prefix],
    queryFn: () => getAgedBalance({ accountPrefix: prefix }),
  });
  const rows = useMemo(() => data?.rows ?? [], [data]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, row) => ({
          notDue: sum.notDue + row.buckets.notDue,
          days31to60: sum.days31to60 + row.buckets.days31to60,
          days61to90: sum.days61to90 + row.buckets.days61to90,
          over90: sum.over90 + row.buckets.over90,
          total: sum.total + row.total,
        }),
        { notDue: 0, days31to60: 0, days61to90: 0, over90: 0, total: 0 },
      ),
    [rows],
  );

  // Les dettes 401 sont négatives (débit − crédit) : on affiche la valeur absolue.
  const amount = (value: number) => (value ? fmt(Math.abs(value)) : '—');
  const columns: DataTableColumn<AgedBalanceRow>[] = [
    { key: 'name', header: 'Tiers / compte', render: (r) => r.thirdPartyName },
    { key: 'b1', header: '0 – 30 j', numeric: true, align: 'right', render: (r) => amount(r.buckets.notDue) },
    { key: 'b2', header: '31 – 60 j', numeric: true, align: 'right', render: (r) => amount(r.buckets.days31to60) },
    { key: 'b3', header: '61 – 90 j', numeric: true, align: 'right', render: (r) => amount(r.buckets.days61to90) },
    {
      key: 'b4',
      header: '+ 90 j',
      numeric: true,
      align: 'right',
      render: (r) => <span className={r.buckets.over90 ? 'font-semibold text-red-600' : ''}>{amount(r.buckets.over90)}</span>,
    },
    { key: 'total', header: 'Total', numeric: true, align: 'right', render: (r) => <strong>{amount(r.total)}</strong> },
  ];

  return (
    <div className="space-y-3">
      <DataTable
        data={rows}
        columns={columns}
        keyExtractor={(r) => r.thirdPartyKey}
        isLoading={isLoading}
        emptyTitle="Aucun solde ouvert"
        emptyDescription="Aucune créance ni dette non lettrée à ce jour."
      />
      {rows.length > 0 && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-4 text-sm sm:grid-cols-5">
          <span className="text-slate-500">0 – 30 j : <strong className="text-slate-800">{amount(totals.notDue)}</strong></span>
          <span className="text-slate-500">31 – 60 j : <strong className="text-slate-800">{amount(totals.days31to60)}</strong></span>
          <span className="text-slate-500">61 – 90 j : <strong className="text-slate-800">{amount(totals.days61to90)}</strong></span>
          <span className="text-slate-500">+ 90 j : <strong className="text-red-600">{amount(totals.over90)}</strong></span>
          <span className="text-slate-500">Total : <strong className="text-slate-800">{amount(totals.total)} FCFA</strong></span>
        </div>
      )}
    </div>
  );
};

export default Lettrage;
