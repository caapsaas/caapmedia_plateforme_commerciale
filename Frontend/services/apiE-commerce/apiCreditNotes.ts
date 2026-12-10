import { PaginatedResponse, PaginationParams } from '../../types/pagination.types';
import { api } from '../api';
import { triggerBlobDownload } from '../../utils/pdfExporter';

export type CreditNoteType = 'FULL_CANCELLATION' | 'PARTIAL_RETURN' | 'COMMERCIAL_DISCOUNT';
export type CreditNoteSettlementMode = 'REDUCE_RECEIVABLE' | 'CUSTOMER_CREDIT' | 'REFUND';
export type CreditNoteStatus = 'DRAFT' | 'APPROVED' | 'ISSUED';

export interface CustomerCreditNoteItem {
  id: string;
  invoiceItemId?: string | null;
  productId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number | string;
  total: number | string;
}

export interface CustomerCreditNote {
  id: string;
  creditNoteNumber: string;
  invoiceId: string;
  orderId: string;
  customerId: string;
  type: CreditNoteType;
  reason: string;
  settlementMode: CreditNoteSettlementMode;
  status: CreditNoteStatus;
  subtotal: number | string;
  taxAmount: number | string;
  airAmount: number | string;
  tvaRetainedAmount: number | string;
  totalCredit: number | string;
  isLocked: boolean;
  createdAt: string;
  approvedAt?: string | null;
  items?: CustomerCreditNoteItem[];
  invoice?: {
    id: string;
    invoiceNumber: string;
    orderId: string;
    customerName: string;
    customerCompany?: string | null;
    totalTtc?: number | string;
    netToPay?: number | string;
  };
}

export interface CreateCreditNotePayload {
  invoiceId: string;
  type: CreditNoteType;
  reason: string;
  settlementMode: CreditNoteSettlementMode;
  amount?: number;
  items?: Array<{
    invoiceItemId?: string;
    description?: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export const getCreditNotes = async (
  params: PaginationParams & { invoiceId?: string; orderId?: string } = {},
): Promise<PaginatedResponse<CustomerCreditNote>> => {
  const { data } = await api.get<PaginatedResponse<CustomerCreditNote>>('/ecommerce/credit-notes', {
    params,
  });
  return data;
};

export const createCreditNote = async (
  payload: CreateCreditNotePayload,
): Promise<CustomerCreditNote> => {
  const { data } = await api.post<CustomerCreditNote>('/ecommerce/credit-notes', payload);
  return data;
};

export const approveCreditNote = async (
  id: string,
  treasuryAccountId?: string,
): Promise<CustomerCreditNote> => {
  const { data } = await api.post<CustomerCreditNote>(`/ecommerce/credit-notes/${id}/approve`, {
    ...(treasuryAccountId ? { treasuryAccountId } : {}),
  });
  return data;
};

export const fetchCreditNotePdfBlob = async (id: string): Promise<Blob> => {
  const { data } = await api.get<Blob>(`/ecommerce/credit-notes/${id}/pdf`, {
    responseType: 'blob',
  });
  return new Blob([data], { type: 'application/pdf' });
};

export const downloadCreditNotePdf = async ({
  id,
  creditNoteNumber,
}: Pick<CustomerCreditNote, 'id' | 'creditNoteNumber'>): Promise<void> => {
  const blob = await fetchCreditNotePdfBlob(id);
  triggerBlobDownload(blob, `${creditNoteNumber}.pdf`);
};
