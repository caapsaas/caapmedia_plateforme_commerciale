import { api } from '../api';

export type TaxDeclarationType = 'CNPS' | 'IRPP_CAC' | 'CFC' | 'FNE' | 'TVA_NETTE';
export type TaxDeclarationStatus = 'CALCULATED' | 'TELEDECLARED' | 'APPROVED' | 'PAID' | 'OVERDUE';

export interface TaxDeclaration {
  id: string;
  subsidiaryId: string;
  type: TaxDeclarationType;
  year: number;
  month: number;
  status: TaxDeclarationStatus;
  taxableBase: string;
  vatCollected: string;
  vatDeductible: string;
  vatCreditBroughtForward: string;
  vatCreditCarriedForward: string;
  calculatedAmount: string;
  penaltyAmount: string;
  totalDue: string;
  dueDate: string;
  declarationNumber: string | null;
  declaredAt: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  subsidiary?: { subsidiaryName: string };
}

export interface PayDeclarationInput {
  treasuryAccountId?: string;
  transactionDate: string;
  reference?: string;
  penaltyAmount?: number;
}

const BASE = '/finance/tax-declarations';

export const getTaxDeclarations = async (year: number): Promise<TaxDeclaration[]> => {
  const { data } = await api.get<TaxDeclaration[]>(BASE, { params: { year } });
  return data;
};

export const computeTaxDeclarations = async (year: number, month: number) => {
  const { data } = await api.post<TaxDeclaration[]>(`${BASE}/compute`, { year, month });
  return data;
};

export const teledeclare = async (id: string, declarationNumber: string) => {
  const { data } = await api.patch<TaxDeclaration>(`${BASE}/${id}/teledeclare`, { declarationNumber });
  return data;
};

export const approveDeclaration = async (id: string) => {
  const { data } = await api.patch<TaxDeclaration>(`${BASE}/${id}/approve`);
  return data;
};

export const payDeclaration = async (id: string, dto: PayDeclarationInput) => {
  const { data } = await api.post<TaxDeclaration>(`${BASE}/${id}/pay`, dto);
  return data;
};
