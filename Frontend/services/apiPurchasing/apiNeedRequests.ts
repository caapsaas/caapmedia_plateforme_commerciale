import { api } from "../api";
import { PaymentTerms } from "../../types";

export type NeedStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "PAID"
  | "CONVERTED_TO_PO"
  | "CONVERTED_TO_EXPENSE";

export interface NeedRequest {
  payment: NeedRequestPayment | null;
  expenseRecordId?: string | null;
  expenseRecord?: { id: string; status: string; amount: string | number; description: string } | null;
  purchaseOrder?: { id: string; status: string; totalAmount: string | number; supplierName: string } | null;
  id: string;
  title: string;
  description: string;
  estimatedBudget: string | null;
  desiredDate: string | null;
  status: NeedStatus;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  requester: { id: string; userName: string };
  reviewer: { id: string; userName: string } | null;
  subsidiary: { id: string; subsidiaryName: string };
}
export interface CreateNeedRequest {
  title: string;
  description: string;
  estimatedBudget?: number;
  desiredDate?: string;
}
export const getNeedRequests = async (): Promise<NeedRequest[]> =>
  (await api.get("/purchasing/need-requests")).data;
export const getPayableNeedRequests = async (subsidiaryId: string): Promise<NeedRequest[]> =>
  (await api.get("/purchasing/need-requests/payable", { params: { subsidiaryId } })).data;
export const createNeedRequest = async (
  data: CreateNeedRequest,
): Promise<NeedRequest> =>
  (await api.post("/purchasing/need-requests", data)).data;
export const reviewNeedRequest = async (
  id: string,
  status: "APPROVED" | "REJECTED",
  rejectionReason?: string,
): Promise<NeedRequest> =>
  (
    await api.patch(`/purchasing/need-requests/${id}/review`, {
      status,
      rejectionReason,
    })
  ).data;

export interface NeedRequestPayment {
  id: string;
  amount: string;
  currency: string;
  beneficiary: string;
  category: NeedExpenseCategory;
  reference: string | null;
  paidAt: string;
  paidBy: { id: string; userName: string };
  financialTransaction: {
    treasuryAccount: { id: string; accountName: string };
  };
}
export type NeedExpenseCategory =
  | "RENT"
  | "SALARIES"
  | "ADVERTISING"
  | "TRANSPORT"
  | "SERVICES"
  | "INSURANCE"
  | "PURCHASE_COST"
  | "COMMISSIONS"
  | "PACKAGING"
  | "TRANSACTION_FEES"
  | "OTHER";
export interface NeedPaymentAccount {
  id: string;
  accountName: string;
  balance: string;
  currency: string;
}
export interface PayNeedRequest {
  amount: number;
  transactionDate: string;
  beneficiary: string;
  category: NeedExpenseCategory;
  reference?: string;
}
export const getNeedPaymentAccount = async (
  id: string,
): Promise<NeedPaymentAccount> =>
  (await api.get(`/purchasing/need-requests/${id}/payment-account`)).data;
export const payNeedRequest = async (
  id: string,
  data: PayNeedRequest,
): Promise<NeedRequest> =>
  (await api.post(`/purchasing/need-requests/${id}/pay`, data)).data;

export interface ConvertNeedToExpensePayload {
  category: NeedExpenseCategory;
  amount?: number;
  description?: string;
}

export const convertNeedToExpense = async (
  id: string,
  data: ConvertNeedToExpensePayload,
): Promise<NeedRequest> =>
  (await api.post(`/purchasing/need-requests/${id}/convert-expense`, data)).data;

export interface ConvertNeedToPurchaseOrderPayload {
  supplierId: string;
  expectedDeliveryDate: string;
  paymentTerms?: PaymentTerms;
  items: Array<{
    productId: string;
    quantity: number;
    purchasePrice: number;
    purchaseUnitId?: string;
  }>;
}

export const convertNeedToPurchaseOrder = async (
  id: string,
  data: ConvertNeedToPurchaseOrderPayload,
): Promise<NeedRequest> =>
  (await api.post(`/purchasing/need-requests/${id}/convert-purchase-order`, data)).data;
