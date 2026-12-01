import { api } from '../api';
import {
  AfterSalesTicket,
  ProductionStatus,
  SavIssueType,
  SavResolutionType,
  SavTicketStatus,
} from '../../types';

export interface CreateSavTicketPayload {
  orderId: string;
  orderItemId?: string;
  issueType?: SavIssueType;
  resolutionType?: SavResolutionType;
  reason: string;
  notes?: string;
  isFreeReprint?: boolean;
  estimatedCost?: number;
}

export interface AdvanceSavTicketPayload {
  status: SavTicketStatus;
  reprintProductionStatus?: ProductionStatus;
  notes?: string;
}

export const getSavTickets = async (params?: {
  subsidiaryId?: string;
  status?: SavTicketStatus;
}): Promise<AfterSalesTicket[]> => {
  const { data } = await api.get<AfterSalesTicket[]>('/ecommerce/sav', {
    params,
  });
  return data;
};

export const createSavTicket = async (
  payload: CreateSavTicketPayload,
): Promise<AfterSalesTicket> => {
  const { data } = await api.post<AfterSalesTicket>('/ecommerce/sav', payload);
  return data;
};

export const advanceSavTicket = async (
  id: string,
  payload: AdvanceSavTicketPayload,
): Promise<AfterSalesTicket> => {
  const { data } = await api.patch<AfterSalesTicket>(
    `/ecommerce/sav/${id}/advance`,
    payload,
  );
  return data;
};

export const rejectSavTicket = async (
  id: string,
  reason: string,
): Promise<AfterSalesTicket> => {
  const { data } = await api.patch<AfterSalesTicket>(
    `/ecommerce/sav/${id}/reject`,
    { reason },
  );
  return data;
};
