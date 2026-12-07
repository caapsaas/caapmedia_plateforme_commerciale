import React, { useEffect, useMemo, useState } from 'react';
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
import { Button, DataTable, TabBar } from '../ui';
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
        <div className="flex flex-wrap items-center gap-2.5">
          <TabBar<LettrageAccountPrefix>
            active={prefix}
            onChange={setPrefix}
            tabs={PREFIXES}
          />
          <TabBar<View>
            variant="underline"
            active={view}
            onChange={setView}
            tabs={[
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
  const [justLettered, setJustLettered] = useState(false);

  useEffect(() => {
    if (!justLettered) return;
    const id = window.setTimeout(() => setJustLettered(false), 900);
    return () => window.clearTimeout(id);
  }, [justLettered]);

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
      setJustLettered(true);
      setSelected(new Map());
      void queryClient.invalidateQueries({ queryKey: ['lettrage-open-items'] });
      void queryClient.invalidateQueries({ queryKey: ['lettrage-aged-balance'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const toggle = (line: OpenItemLine) => {
    const otherAccount = Boolean(selectedAccountId) && line.accountId !== selectedAccountId && !selected.has(line.id);
    if (otherAccount) return;
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(line.id)) next.delete(line.id);
      else next.set(line.id, line);
      return next;
    });
  };

  const columns: DataTableColumn<OpenItemLine>[] = [
    {
      key: 'select',
      header: '',
      width: '44px',
      render: (line) => {
        const otherAccount = Boolean(selectedAccountId) && line.accountId !== selectedAccountId;
        return (
          <input
            type="checkbox"
            aria-label={`Sélectionner ${line.description}`}
            checked={selected.has(line.id)}
            disabled={otherAccount}
            onClick={(e) => e.stopPropagation()}
            onChange={() => toggle(line)}
            className="h-4 w-4 rounded border-slate-300 accent-[#65A30D] cursor-pointer"
          />
        );
      },
    },
    { key: 'date', header: 'Date', render: (l) => <span className="tabular-nums">{new Date(l.journalEntry.entryDate).toLocaleDateString('fr-FR')}</span> },
    { key: 'piece', header: 'Pièce', render: (l) => <span className="font-mono text-xs">{l.journalEntry.sequentialNumber ?? '—'}</span> },
    { key: 'account', header: 'Compte', render: (l) => `${l.account.accountNumber} ${l.account.accountName}` },
    { key: 'label', header: 'Libellé', render: (l) => l.description || l.journalEntry.description },
    { key: 'debit', header: 'Débit', numeric: true, align: 'right', render: (l) => (Number(l.debitAmount) ? fmt(l.debitAmount) : '') },
    { key: 'credit', header: 'Crédit', numeric: true, align: 'right', render: (l) => (Number(l.creditAmount) ? fmt(l.creditAmount) : '') },
  ];

  const total = data?.meta.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-3">
      <div
        className={`flex flex-col gap-2 rounded-[var(--radius-md)] border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between transition-colors ${
          justLettered
            ? 'border-emerald-300 bg-emerald-50 animate-confirm-pulse'
            : canLetter
              ? 'border-[#D9F19C] bg-[#F4FCE3]/60'
              : 'border-[var(--border)] bg-slate-50'
        }`}
      >
        <span className="text-slate-600 tabular-nums">
          {selection.length} ligne(s) sélectionnée(s) — écart{' '}
          <span className={`font-semibold ${canLetter || !selection.length ? 'text-slate-900' : 'text-red-600'}`}>
            {fmt(selectionBalance)} FCFA
          </span>
        </span>
        <div className="flex items-center gap-2">
          {selection.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Map())}>
              Vider la sélection
            </Button>
          )}
          <Button
            variant="brand"
            size="sm"
            confirmed={justLettered}
            isLoading={letterMutation.isPending}
            leftIcon={<Link2 className="h-4 w-4" />}
            onClick={() => letterMutation.mutate()}
            disabled={!canLetter || letterMutation.isPending}
          >
            Lettrer
          </Button>
        </div>
      </div>
      <DataTable
        data={data?.data ?? []}
        columns={columns}
        keyExtractor={(l) => l.id}
        isLoading={isLoading}
        onRowClick={toggle}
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
        <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-white p-4 text-sm tabular-nums sm:grid-cols-5">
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
