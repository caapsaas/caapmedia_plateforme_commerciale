import { api } from '../api';
import { PaginatedResponse } from '../../types/pagination.types';
import { CostPostKind } from '../apiProduction/apiCostPosts';

const BASE_URL = '/crm/quotes';

export type QuoteStatus = 'DRAFT' | 'VALIDATED' | 'CONVERTED' | 'CANCELLED';
export type MarginCheck = 'OK' | 'WARN' | 'BLOCK';
type DecimalString = string;

/** Saisie d'une ligne de poste : le serveur calcule quantité matière et montant. */
export interface QuoteCostLineInput {
    costPostId?: string;
    label: string;
    kind: CostPostKind;
    unitLabel?: string;
    materialItemId?: string;
    packagingUnitId?: string;
    piecesPerSheet?: number;
    wastePercent?: number;
    equipmentId?: string;
    hours?: number;
    quantity?: number;
    multiplier?: number;
    rate: number;
}

export interface QuoteInput {
    contactId?: string;
    leadId?: string;
    opportunityId?: string;
    quoteRequestId?: string;
    clientName: string;
    clientCompany?: string;
    clientEmail?: string;
    clientPhone?: string;
    serviceItemId: string;
    specValues?: Record<string, unknown>;
    quantity: number;
    marginPercent: number;
    applyTax?: boolean;
    notes?: string;
    costLines: QuoteCostLineInput[];
}

export interface QuoteTotals {
    totalCost: DecimalString;
    unitCost: DecimalString;
    unitPriceHt: DecimalString;
    unitPriceTtc: DecimalString;
    totalHt: DecimalString;
    taxAmount: DecimalString;
    totalTtc: DecimalString;
    realMarginPercent: DecimalString;
}

export interface QuotePreviewLine {
    label: string;
    kind: CostPostKind;
    quantity: DecimalString;
    amount: DecimalString;
    sheets: DecimalString | null;
}

export interface QuotePreview {
    lines: QuotePreviewLine[];
    totals: QuoteTotals;
    applyTax: boolean;
    taxRate: DecimalString;
    marginCheck: MarginCheck;
}

export interface QuoteCostLine {
    id: string;
    costPostId: string | null;
    label: string;
    kind: CostPostKind;
    order: number;
    unitLabel: string | null;
    materialItemId: string | null;
    packagingUnitId: string | null;
    piecesPerSheet: DecimalString | null;
    wastePercent: DecimalString | null;
    equipmentId: string | null;
    hours: DecimalString | null;
    quantity: DecimalString;
    multiplier: DecimalString;
    rate: DecimalString;
    amount: DecimalString;
}

export interface Quote extends QuoteTotals {
    id: string;
    quoteNumber: string;
    status: QuoteStatus;
    contactId: string | null;
    leadId: string | null;
    opportunityId: string | null;
    quoteRequestId: string | null;
    clientName: string;
    clientCompany: string | null;
    clientEmail: string | null;
    clientPhone: string | null;
    serviceItemId: string;
    serviceItem: { id: string; name: string };
    specValues: Record<string, unknown> | null;
    quantity: number;
    marginPercent: DecimalString;
    applyTax: boolean;
    taxRate: DecimalString;
    notes: string | null;
    copiedFromId: string | null;
    createdAt: string;
    costLines?: QuoteCostLine[];
    marginCheck?: MarginCheck;
}

export const getQuotes = async (params: {
    page: number;
    limit: number;
    search?: string;
    status?: QuoteStatus;
}): Promise<PaginatedResponse<Quote>> => {
    const { data } = await api.get<PaginatedResponse<Quote>>(BASE_URL, { params });
    return data;
};

export const getQuote = async (id: string): Promise<Quote> => {
    const { data } = await api.get<Quote>(`${BASE_URL}/${id}`);
    return data;
};

export const previewQuote = async (input: QuoteInput, signal?: AbortSignal): Promise<QuotePreview> => {
    const { data } = await api.post<QuotePreview>(`${BASE_URL}/preview`, input, { signal });
    return data;
};

export const createQuote = async (input: QuoteInput): Promise<Quote> => {
    const { data } = await api.post<Quote>(BASE_URL, input);
    return data;
};

export const updateQuote = async (id: string, input: QuoteInput): Promise<Quote> => {
    const { data } = await api.put<Quote>(`${BASE_URL}/${id}`, input);
    return data;
};

const quoteAction = (action: 'validate' | 'cancel' | 'copy') => async (id: string): Promise<Quote> => {
    const { data } = await api.post<Quote>(`${BASE_URL}/${id}/${action}`);
    return data;
};

export const validateQuote = quoteAction('validate');
export const cancelQuote = quoteAction('cancel');
export const copyQuote = quoteAction('copy');

/** Télécharge l'export (PDF interne ou CSV) du devis. */
export const downloadQuoteFile = async (quote: Pick<Quote, 'id' | 'quoteNumber'>, format: 'pdf' | 'csv') => {
    const { data } = await api.get<Blob>(`${BASE_URL}/${quote.id}/${format}`, { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `devis_${quote.quoteNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.${format}`;
    link.click();
    URL.revokeObjectURL(url);
};
