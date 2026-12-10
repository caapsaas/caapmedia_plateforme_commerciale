import { PaginatedResponse, PaginationParams } from '../../types/pagination.types';
import { api } from '../api';
import { triggerBlobDownload } from '../../utils/pdfExporter';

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

export const fetchInvoicePdfBlob = async (id: string): Promise<Blob> => {
    const { data } = await api.get<Blob>(`/ecommerce/invoices/${id}/pdf`, { responseType: 'blob' });
    return new Blob([data], { type: 'application/pdf' });
};

export const downloadInvoicePdf = async ({
    id,
    invoiceNumber,
}: Pick<CustomerInvoice, 'id' | 'invoiceNumber'>): Promise<void> => {
    const blob = await fetchInvoicePdfBlob(id);
    triggerBlobDownload(blob, `${invoiceNumber}.pdf`);
};
