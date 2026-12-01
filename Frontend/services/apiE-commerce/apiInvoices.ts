import { PaginatedResponse, PaginationParams } from '../../types/pagination.types';
import { api } from '../api';

export type CustomerInvoiceStatus = 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'CREDITED';

export interface CustomerInvoice {
    id: string;
    invoiceNumber: string;
    orderId: string;
    issuedAt: string;
    customerName: string;
    customerCompany: string | null;
    netToPay: number | string;
    amountPaid: number | string;
    status: CustomerInvoiceStatus;
}

export const getInvoices = async (
    params: PaginationParams & { orderId?: string },
): Promise<PaginatedResponse<CustomerInvoice>> => {
    const { data } = await api.get<PaginatedResponse<CustomerInvoice>>('/ecommerce/invoices', { params });
    return data;
};

export const issueInvoice = async (orderId: string): Promise<CustomerInvoice> => {
    const { data } = await api.post<CustomerInvoice>(`/ecommerce/invoices/from-order/${orderId}`);
    return data;
};

export const downloadInvoicePdf = async ({
    id,
    invoiceNumber,
}: Pick<CustomerInvoice, 'id' | 'invoiceNumber'>): Promise<void> => {
    const { data } = await api.get<Blob>(`/ecommerce/invoices/${id}/pdf`, { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${invoiceNumber}.pdf`;
    link.click();
    URL.revokeObjectURL(url);
};
