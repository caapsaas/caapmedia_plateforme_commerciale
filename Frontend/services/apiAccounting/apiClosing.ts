import { api } from '../api';

export interface ClosingLine {
  accountNumber: string;
  debitAmount: number;
  creditAmount: number;
}

export interface ClosingPlan {
  result: number;
  resultLines: ClosingLine[];
  appropriationLines: ClosingLine[];
  openingLines: ClosingLine[];
  nextFiscalYearId?: string;
}

export interface AppropriationInput {
  legalReserve?: number;
  dividends?: number;
}

export const previewClosing = async (fiscalYearId: string, dto: AppropriationInput) => {
  const { data } = await api.post<ClosingPlan>(`/accounting/closing/${fiscalYearId}/preview`, dto);
  return data;
};

export const closeFiscalYearWithEntries = async (fiscalYearId: string, dto: AppropriationInput) => {
  const { data } = await api.post<ClosingPlan>(`/accounting/closing/${fiscalYearId}`, dto);
  return data;
};
