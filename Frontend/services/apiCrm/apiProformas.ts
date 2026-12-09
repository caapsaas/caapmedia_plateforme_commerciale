import type { DocumentWithholdings } from '../../types';
import { api } from '../api';
import { DiscountType, ProformaStatus } from '../../types';
import { PaginatedResponse, PaginationParams } from '../../types/pagination.types';

export interface ProformaItem {
  productId: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  discountType?: DiscountType;
  assemblyPrice?: number;
  specValues?: Record<string, unknown>;
  specSnapshot?: Record<string, unknown>;
  productionStepsJson?: unknown;
  marginPercent?: number;
  description?: string;
}

export const INSTALLMENT_TRIGGERS = ['ON_ORDER', 'ON_DELIVERY', 'DAYS_AFTER_DELIVERY', 'ON_DATE'] as const;
export type InstallmentTrigger = (typeof INSTALLMENT_TRIGGERS)[number];

/** Échéance saisie : le serveur calcule le montant TTC à partir du pourcentage. */
export interface ProformaInstallmentInput {
  label: string;
  trigger: InstallmentTrigger;
  days?: number;
  dueDate?: string;
  percent: number;
}

export interface ProformaInstallment extends Omit<ProformaInstallmentInput, 'percent' | 'days' | 'dueDate'> {
  id: string;
  order: number;
  days: number | null;
  dueDate: string | null;
  percent: string;
  amountTtc: string;
}

/** Conditions commerciales imprimées et échéancier, communs à toutes les proformas. */
export interface ProformaTerms {
  deliveryTerms?: string;
  paymentTerms?: string;
  installments?: ProformaInstallmentInput[];
}

export interface CreateProformaData extends ProformaTerms {
  leadId?: string;
  opportunityId?: string;
  contactId?: string;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  clientCompany?: string;
  items: ProformaItem[];
  applyTax?: boolean;
  applyAir?: boolean;
  applyVatWithholding?: boolean;
  globalDiscount?: number;
  globalDiscountType?: DiscountType;
  validityDays?: number;
  validityDate?: string;
  notes?: string;
}

export interface Proforma extends DocumentWithholdings {
  id: string;
  proformaNumber: string;
  versionNumber?: number;
  rootProformaId?: string | null;
  parentProformaId?: string | null;
  supersededById?: string | null;
  isLatest?: boolean;
  orderId?: string | null;
  order?: { salesRepId: string | null } | null;
  subsidiary?: {
    subsidiaryName: string;
    address: string;
    phone: string;
    email: string;
    niu: string;
    rccm: string;
    bankName: string;
    accountNumber: string;
  };
  leadId?: string | null;
  opportunityId?: string | null;
  contactId?: string | null;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  clientCompany?: string;
  items: any[];
  applyTax?: boolean;
  globalDiscount?: number | string;
  globalDiscountType?: DiscountType;
  subtotal: number | string;
  taxRate: number | string;
  taxAmount: number | string;
  totalAmount: number | string;
  status: ProformaStatus;
  validityDate: string;
  notes?: string;
  deliveryTerms?: string | null;
  paymentTerms?: string | null;
  installments?: ProformaInstallment[];
  rejectedAt?: string;
  rejectionReason?: string;
  createdBy: string;
  createdAt: string;
  sentAt?: string;
  viewedAt?: string;
  acceptedAt?: string;
}

// Créer une proforma
export const createProforma = async (data: CreateProformaData): Promise<Proforma> => {
  const { data: response } = await api.post('/crm/proformas', data);
  return response;
};

export interface ProformaFromQuotesData extends ProformaTerms {
  quoteIds: string[];
  validityDays?: number;
  notes?: string;
}

// Regrouper des devis validés d'un même client dans une proforma
export const createProformaFromQuotes = async (data: ProformaFromQuotesData): Promise<Proforma> => {
  const { data: response } = await api.post<Proforma>('/crm/proformas/from-quotes', data);
  return response;
};

// Récupérer les proformas, paginées, filtrées par statut le cas échéant
export const getProformasPaginated = async (
  params: PaginationParams & { status?: ProformaStatus; contactId?: string },
): Promise<PaginatedResponse<Proforma>> => {
  const { data } = await api.get('/crm/proformas', { params });
  return data;
};

export interface ProformaStatusCounts {
  all: number;
  draft: number;
  sent: number;
  viewed: number;
  expired: number;
  converted: number;
  accepted: number;
  rejected: number;
  superseded?: number;
}

// Compte des proformas par statut, pour les badges d'onglets
export const getProformaStatusCounts = async (): Promise<ProformaStatusCounts> => {
  const { data } = await api.get('/crm/proformas/status-counts');
  return data;
};

// Récupérer une proforma spécifique
export const getProforma = async (id: string): Promise<Proforma> => {
  const { data } = await api.get(`/crm/proformas/${id}`);
  return data;
};

export const getProformaPdf = async (id: string, signal?: AbortSignal): Promise<Blob> => {
  const { data } = await api.get<Blob>(`/crm/proformas/${id}/pdf`, { responseType: 'blob', signal });
  return data;
};

// Mettre à jour une proforma
export const updateProforma = async (id: string, data: Partial<CreateProformaData>): Promise<Proforma> => {
  const { data: response } = await api.patch(`/crm/proformas/${id}`, data);
  return response;
};

// Envoyer une proforma
export const sendProforma = async (id: string): Promise<Proforma> => {
  const { data } = await api.post(`/crm/proformas/${id}/send`);
  return data;
};

// Marquer comme vue
export const markProformaAsViewed = async (id: string): Promise<Proforma> => {
  const { data } = await api.post(`/crm/proformas/${id}/mark-viewed`);
  return data;
};

// Accepter une proforma
export const acceptProforma = async (id: string): Promise<Proforma> => {
  const { data } = await api.post(`/crm/proformas/${id}/accept`);
  return data;
};

export interface ProformaConversionInput {
  paymentDueDate: string;
  items: { id: string; specValues?: Record<string, unknown>; designFile?: File }[];
}

export const convertProforma = async ({
  id,
  paymentDueDate,
  items,
}: ProformaConversionInput & { id: string }): Promise<Proforma & { orderId: string }> => {
  const url = `/crm/proformas/${id}/convert`;
  const files: File[] = [];
  const lineInputs = items.map(({ designFile, ...item }) => ({
    ...item,
    designFileIndex: designFile ? files.push(designFile) - 1 : undefined,
  }));

  if (!files.length) {
    const { data } = await api.post(url, { paymentDueDate, items: lineInputs });
    return data;
  }

  const form = new FormData();
  form.append('paymentDueDate', paymentDueDate);
  form.append('items', JSON.stringify(lineInputs));
  for (const file of files) form.append('designFiles', file);
  const { data } = await api.post(url, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  return data;
};

// Refuser une proforma
export const rejectProforma = async (id: string, reason?: string): Promise<Proforma> => {
  const { data } = await api.post(`/crm/proformas/${id}/reject`, reason ? { reason } : {});
  return data;
};

// Réviser une proforma en V(n+1)
export const reviseProforma = async (id: string): Promise<Proforma> => {
  const { data } = await api.post(`/crm/proformas/${id}/revise`);
  return data;
};

export interface ProformaVersionSummary {
  id: string;
  proformaNumber: string;
  versionNumber: number;
  status: ProformaStatus;
  isLatest: boolean;
  totalAmount: number | string;
  validityDate: string;
  createdAt: string;
  sentAt?: string;
  acceptedAt?: string;
  rejectedAt?: string;
  supersededById?: string | null;
}

export const getProformaVersions = async (id: string): Promise<ProformaVersionSummary[]> => {
  const { data } = await api.get(`/crm/proformas/${id}/versions`);
  return data;
};

// Supprimer une proforma
export const deleteProforma = async (id: string): Promise<any> => {
  const { data } = await api.delete(`/crm/proformas/${id}`);
  return data;
};

export interface WhatsAppProformaShare {
  phone: string;
  caption: string;
  whatsappUrl: string;
}

export const sendProformaEmail = async (
  id: string,
  expectedRecipient: string,
): Promise<{ success: boolean; recipient: string }> => {
  return (await api.post(`/crm/proformas/${id}/email`, { expectedRecipient })).data;
};

export const prepareProformaWhatsApp = async (id: string): Promise<WhatsAppProformaShare> => {
  return (await api.post(`/crm/proformas/${id}/whatsapp`)).data;
};

export const sendProformaWhatsApp = async (id: string, expectedRecipient: string): Promise<{ success: boolean; messageId: string }> => {
  const { data } = await api.post(`/crm/proformas/${id}/whatsapp/send`, { expectedRecipient });
  return data;
};
