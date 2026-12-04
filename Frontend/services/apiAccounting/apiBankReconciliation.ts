import { api } from '../api';

export interface BankReconciliation {
  id: string;
  treasuryAccountId: string;
  periodStart: string;
  periodEnd: string;
  statementOpeningBalance: string;
  statementClosingBalance: string;
  status: 'DRAFT' | 'COMPLETED';
  treasuryAccount: { accountName: string };
}

export interface StatementLine {
  id: string;
  operationDate: string;
  label: string;
  reference: string | null;
  amount: string;
  matchedLines: { id: string }[];
}

export interface BookLine {
  id: string;
  description: string;
  debitAmount: string;
  creditAmount: string;
  journalEntry: { entryDate: string; sequentialNumber: string | null; description: string };
}

export interface ReconciliationSummary {
  bookBalance: number;
  outstandingBookTotal: number;
  outstandingStatementTotal: number;
  adjustedBookBalance: number;
  statementClosingBalance: number;
  difference: number;
  statementMovementsGap: number;
  isBalanced: boolean;
}

export interface ReconciliationWorkspace {
  reconciliation: BankReconciliation;
  statementLines: StatementLine[];
  unmatchedBookLines: BookLine[];
  summary: ReconciliationSummary;
}

export interface CreateReconciliationDto {
  treasuryAccountId: string;
  periodStart: string;
  periodEnd: string;
  statementOpeningBalance: number;
  statementClosingBalance: number;
}

export interface StatementLineInput {
  operationDate: string;
  label: string;
  reference?: string;
  amount: number;
}

const BASE = '/accounting/bank-reconciliations';

export const getReconciliations = async (): Promise<BankReconciliation[]> => {
  const { data } = await api.get<BankReconciliation[]>(BASE);
  return data;
};

export const createReconciliation = async (dto: CreateReconciliationDto) => {
  const { data } = await api.post<BankReconciliation>(BASE, dto);
  return data;
};

export const getReconciliationWorkspace = async (id: string) => {
  const { data } = await api.get<ReconciliationWorkspace>(`${BASE}/${id}`);
  return data;
};

export const addStatementLines = async (id: string, lines: StatementLineInput[]) => {
  const { data } = await api.post<ReconciliationWorkspace>(`${BASE}/${id}/statement-lines`, { lines });
  return data;
};

export const removeStatementLine = async (id: string, lineId: string) => {
  const { data } = await api.delete<ReconciliationWorkspace>(`${BASE}/${id}/statement-lines/${lineId}`);
  return data;
};

export const matchStatementLine = async (id: string, statementLineId: string, entryLineIds: string[]) => {
  const { data } = await api.post<ReconciliationWorkspace>(`${BASE}/${id}/match`, {
    statementLineId,
    entryLineIds,
  });
  return data;
};

export const unmatchStatementLine = async (id: string, statementLineId: string) => {
  const { data } = await api.delete<ReconciliationWorkspace>(`${BASE}/${id}/match/${statementLineId}`);
  return data;
};

export const completeReconciliation = async (id: string) => {
  const { data } = await api.post<BankReconciliation>(`${BASE}/${id}/complete`);
  return data;
};
