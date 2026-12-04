import { api } from '../api';

export type LettrageAccountPrefix = '401' | '411';

export interface OpenItemLine {
  id: string;
  accountId: string;
  description: string;
  debitAmount: string;
  creditAmount: string;
  thirdPartyName: string | null;
  account: { accountNumber: string; accountName: string };
  journalEntry: {
    entryDate: string;
    sequentialNumber: string | null;
    description: string;
  };
}

export interface OpenItemsResponse {
  data: OpenItemLine[];
  meta: { total: number; page: number; limit: number };
}

export interface AgedBalanceRow {
  thirdPartyKey: string;
  thirdPartyName: string;
  buckets: { notDue: number; days31to60: number; days61to90: number; over90: number };
  total: number;
}

export const getOpenItems = async (params: {
  accountPrefix: LettrageAccountPrefix;
  page: number;
  limit: number;
  subsidiaryId?: string;
}): Promise<OpenItemsResponse> => {
  const { data } = await api.get<OpenItemsResponse>('/accounting/lettrage/open-items', { params });
  return data;
};

export const getAgedBalance = async (params: {
  accountPrefix: LettrageAccountPrefix;
  asOf?: string;
  subsidiaryId?: string;
}): Promise<{ asOf: string; rows: AgedBalanceRow[] }> => {
  const { data } = await api.get<{ asOf: string; rows: AgedBalanceRow[] }>(
    '/accounting/lettrage/aged-balance',
    { params },
  );
  return data;
};

export const letterLines = async (lineIds: string[]) => {
  const { data } = await api.post<{ lettrageCode: string; lineCount: number }>(
    '/accounting/lettrage',
    { lineIds },
  );
  return data;
};
