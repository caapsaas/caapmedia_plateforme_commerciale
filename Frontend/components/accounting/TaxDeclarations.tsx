import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, X } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  approveDeclaration,
  computeTaxDeclarations,
  getTaxDeclarations,
  payDeclaration,
  teledeclare,
  TaxDeclaration,
  TaxDeclarationStatus,
  TaxDeclarationType,
} from '../../services/apiFinance/apiTaxDeclarations';
import { getTreasuryAccounts } from '../../services/apiFinance/apiTreasury';
import { useToast } from '../../context/ToastContext';
import { useEscapeKey } from '../../hooks/useEscapeKey';
import { Badge, Button, DataTable, ErpSelect, RowActionMenu } from '../ui';
import type { BadgeVariant, DataTableColumn, RowActionItem } from '../ui';

const TYPE_LABELS: Record<TaxDeclarationType, string> = {
  CNPS: 'CNPS',
  IRPP_CAC: 'IRPP + CAC',
  CFC: 'CFC',
  FNE: 'FNE',
  TVA_NETTE: 'TVA nette',
};

const STATUS: Record<TaxDeclarationStatus, { label: string; variant: BadgeVariant }> = {
  CALCULATED: { label: 'Calculée', variant: 'neutral' },
  TELEDECLARED: { label: 'Télédéclarée', variant: 'info' },
  APPROVED: { label: 'Approuvée', variant: 'primary' },
  PAID: { label: 'Payée', variant: 'success' },
  OVERDUE: { label: 'En retard', variant: 'danger' },
};

const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  value: i + 1,
  label: new Date(2000, i, 1).toLocaleDateString('fr-FR', { month: 'long' }),
}));

const fmt = (value: string | number) => Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 0 });
const fmtDate = (value: string) => new Date(value).toLocaleDateString('fr-FR');
const period = (d: TaxDeclaration) => `${String(d.month).padStart(2, '0')}/${d.year}`;
const errorMessage = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Opération impossible.';

/** Bordereau imprimable d'une déclaration, à joindre au dossier fiscal du mois. */
function exportDeclarationPdf(d: TaxDeclaration) {
  const doc = new jsPDF('p', 'mm', 'a4');
  doc.setFontSize(15);
  doc.text(`Déclaration ${TYPE_LABELS[d.type]} — ${period(d)}`, 14, 18);
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(`${d.subsidiary?.subsidiaryName ?? ''} — Édité le ${new Date().toLocaleDateString('fr-FR')}`, 14, 24);
  const vatRows: [string, string][] =
    d.type === 'TVA_NETTE'
      ? [
          ['TVA collectée', fmt(d.vatCollected)],
          ['TVA déductible', fmt(d.vatDeductible)],
          ['Crédit reporté (mois précédent)', fmt(d.vatCreditBroughtForward)],
          ['Crédit à reporter', fmt(d.vatCreditCarriedForward)],
        ]
      : [];
  const rows: [string, string][] = [
    ['Base imposable', fmt(d.taxableBase)],
    ...vatRows,
    ['Montant calculé', fmt(d.calculatedAmount)],
    ['Pénalités', fmt(d.penaltyAmount)],
    ['Total dû', fmt(d.totalDue)],
    ['Échéance', fmtDate(d.dueDate)],
    ['N° de télédéclaration', d.declarationNumber ?? '—'],
    ['Statut', STATUS[d.status].label],
    ['Payée le', d.paidAt ? fmtDate(d.paidAt) : '—'],
  ];
  autoTable(doc, {
    startY: 30,
    head: [['Rubrique', 'Montant (FCFA)']],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: [198, 233, 17], textColor: [0, 0, 0], fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right' } },
  });
  doc.save(`Declaration_${d.type}_${d.year}_${String(d.month).padStart(2, '0')}.pdf`);
}

type Dialog = { kind: 'teledeclare' | 'pay'; declaration: TaxDeclaration } | null;

const TaxDeclarations: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth() === 0 ? 12 : today.getMonth());
  const [dialog, setDialog] = useState<Dialog>(null);

  const { data: declarations = [], isLoading } = useQuery({
    queryKey: ['tax-declarations', year],
    queryFn: () => getTaxDeclarations(year),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['tax-declarations'] });
  const onError = (e: unknown) => toast.error(errorMessage(e));

  const computeMutation = useMutation({
    mutationFn: () => computeTaxDeclarations(year, month),
    onSuccess: () => {
      toast.success('Déclarations calculées.');
      refresh();
    },
    onError,
  });

  const approveMutation = useMutation({
    mutationFn: approveDeclaration,
    onSuccess: () => {
      toast.success('Déclaration approuvée.');
      refresh();
    },
    onError,
  });

  const actionsFor = (d: TaxDeclaration): RowActionItem[] => [
    { id: 'pdf', label: 'Télécharger le PDF', onClick: () => exportDeclarationPdf(d) },
    {
      id: 'teledeclare',
      label: 'Saisir la télédéclaration',
      onClick: () => setDialog({ kind: 'teledeclare', declaration: d }),
      disabled: Boolean(d.declaredAt),
    },
    {
      id: 'approve',
      label: 'Approuver',
      onClick: () => approveMutation.mutate(d.id),
      disabled: !d.declaredAt || Boolean(d.approvedAt),
    },
    {
      id: 'pay',
      label: 'Payer',
      onClick: () => setDialog({ kind: 'pay', declaration: d }),
      disabled: !d.approvedAt || Boolean(d.paidAt),
    },
  ];

  const columns: DataTableColumn<TaxDeclaration>[] = [
    { key: 'period', header: 'Période', render: period },
    { key: 'type', header: 'Déclaration', render: (d) => TYPE_LABELS[d.type] },
    { key: 'subsidiary', header: 'Filiale', render: (d) => d.subsidiary?.subsidiaryName ?? '—' },
    { key: 'due', header: 'Échéance', render: (d) => fmtDate(d.dueDate) },
    { key: 'total', header: 'Total dû', numeric: true, align: 'right', render: (d) => fmt(d.totalDue) },
    {
      key: 'status',
      header: 'Statut',
      render: (d) => (
        <Badge variant={STATUS[d.status].variant} size="sm">
          {STATUS[d.status].label}
        </Badge>
      ),
    },
    { key: 'actions', header: '', align: 'right', render: (d) => <RowActionMenu items={actionsFor(d)} /> },
  ];

  const years = [today.getFullYear() - 1, today.getFullYear()].map((y) => ({ value: y, label: String(y) }));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h3 className="text-xl font-bold text-slate-800">Déclarations fiscales et sociales</h3>
          <p className="text-sm text-slate-500">CNPS avant le 7, DGI (IRPP, CAC, CFC, FNE, TVA) avant le 15 du mois suivant.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-28">
            <ErpSelect<number> ariaLabel="Année" value={year} onChange={setYear} options={years} />
          </div>
          <div className="w-36">
            <ErpSelect<number> ariaLabel="Mois à calculer" value={month} onChange={setMonth} options={MONTHS} />
          </div>
          <Button variant="brand" onClick={() => computeMutation.mutate()} disabled={computeMutation.isPending}>
            <Calculator className="mr-1.5 h-4 w-4" />
            Calculer le mois
          </Button>
        </div>
      </div>

      <DataTable
        data={declarations}
        columns={columns}
        keyExtractor={(d) => d.id}
        isLoading={isLoading}
        emptyTitle="Aucune déclaration"
        emptyDescription="Elles sont calculées automatiquement le 1er du mois, ou via « Calculer le mois »."
      />

      {dialog?.kind === 'teledeclare' && (
        <TeledeclareDialog declaration={dialog.declaration} onClose={() => setDialog(null)} onDone={refresh} />
      )}
      {dialog?.kind === 'pay' && (
        <PayDialog declaration={dialog.declaration} onClose={() => setDialog(null)} onDone={refresh} />
      )}
    </div>
  );
};

interface DialogProps {
  declaration: TaxDeclaration;
  onClose: () => void;
  onDone: () => void;
}

const DialogShell: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({
  title,
  onClose,
  children,
}) => {
  useEscapeKey(onClose);
  return (
    <div className="fixed inset-0 z-50 modal-backdrop flex items-end justify-center sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-t-[var(--radius-lg)] border border-[var(--border)] bg-white p-5 shadow-2xl sm:rounded-[var(--radius-lg)] animate-modal-in"
      >
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <h4 className="text-base font-semibold text-slate-900">{title}</h4>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

const inputClass =
  'h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-3 text-sm text-slate-800 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40';

const TeledeclareDialog: React.FC<DialogProps> = ({ declaration, onClose, onDone }) => {
  const toast = useToast();
  const [declarationNumber, setDeclarationNumber] = useState('');
  const mutation = useMutation({
    mutationFn: () => teledeclare(declaration.id, declarationNumber.trim()),
    onSuccess: () => {
      toast.success('Télédéclaration enregistrée.');
      onDone();
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <DialogShell title={`Télédéclaration ${TYPE_LABELS[declaration.type]} ${period(declaration)}`} onClose={onClose}>
      <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="declaration-number">
        N° de déclaration (portail DGI / CNPS)
      </label>
      <input
        id="declaration-number"
        className={inputClass}
        value={declarationNumber}
        onChange={(e) => setDeclarationNumber(e.target.value)}
      />
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Annuler</Button>
        <Button variant="brand" isLoading={mutation.isPending} onClick={() => mutation.mutate()} disabled={!declarationNumber.trim() || mutation.isPending}>
          Enregistrer
        </Button>
      </div>
    </DialogShell>
  );
};

const PayDialog: React.FC<DialogProps> = ({ declaration, onClose, onDone }) => {
  const toast = useToast();
  const [treasuryAccountId, setTreasuryAccountId] = useState('');
  const [transactionDate, setTransactionDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [penaltyAmount, setPenaltyAmount] = useState('');

  const { data: accounts = [] } = useQuery({
    queryKey: ['treasury-accounts', declaration.subsidiaryId],
    queryFn: () => getTreasuryAccounts(declaration.subsidiaryId),
  });

  const mutation = useMutation({
    mutationFn: () =>
      payDeclaration(declaration.id, {
        treasuryAccountId,
        transactionDate,
        reference: reference.trim() || undefined,
        penaltyAmount: penaltyAmount ? Number(penaltyAmount) : undefined,
      }),
    onSuccess: () => {
      toast.success('Paiement enregistré et comptabilisé.');
      onDone();
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const total = Number(declaration.calculatedAmount) + (Number(penaltyAmount) || 0);

  return (
    <DialogShell title={`Payer ${TYPE_LABELS[declaration.type]} ${period(declaration)}`} onClose={onClose}>
      <div className="space-y-3">
        <ErpSelect
          label="Compte de trésorerie"
          required
          value={treasuryAccountId}
          onChange={setTreasuryAccountId}
          options={accounts.map((a) => ({ value: a.id, label: `${a.accountName} — ${fmt(a.balance)} FCFA` }))}
        />
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="pay-date">Date du paiement</label>
          <input id="pay-date" type="date" className={inputClass} value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="pay-ref">Référence (quittance)</label>
          <input id="pay-ref" className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="pay-penalty">Pénalités de retard (FCFA)</label>
          <input id="pay-penalty" type="number" min={0} className={inputClass} value={penaltyAmount} onChange={(e) => setPenaltyAmount(e.target.value)} />
        </div>
        <p className="text-right text-sm text-slate-600">
          Total à payer : <span className="font-semibold text-slate-800">{fmt(total)} FCFA</span>
        </p>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Annuler</Button>
        <Button variant="brand" isLoading={mutation.isPending} onClick={() => mutation.mutate()} disabled={!treasuryAccountId || !transactionDate || mutation.isPending}>
          Payer
        </Button>
      </div>
    </DialogShell>
  );
};

export default TaxDeclarations;
