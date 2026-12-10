import { getNetToPay } from '../../utils/netToPay';
import { triggerBlobDownload } from '../../utils/pdfExporter';
import { api } from '.././api';
import { CustomerPaymentMethod, ProductionPauseReason, OrderStatus, PaymentStatus, ProductionStatus, Order, OrderControls, OrderDeliveryInput } from '../../types';
import { PaginatedResponse } from '../../types/pagination.types';

export interface OccasionalOrderCustomer {
    name: string;
    phone: string;
    email?: string;
}

export const getFixedOrderPaymentMethod = (method?: CustomerPaymentMethod | null) =>
    method && method !== CustomerPaymentMethod.PAY_ON_DELIVERY && method !== CustomerPaymentMethod.CUSTOMER_CREDIT
        ? method
        : null;

export const getOrderOutstandingAmount = (order: Order) =>
    Math.max(0, Math.round((getNetToPay(order) - order.amountPaid - (order.creditedAmount ?? 0)) * 100) / 100);

export interface SettleReceivablesPayload {
    allocations: Array<{ orderId: string; amount: number }>;
    paymentMethod: CustomerPaymentMethod;
    bankAccountId?: string;
    cashRegisterId?: string;
    transactionReference?: string;
}

export type OrderReceiptKind = 'ACOMPTE' | 'PARTIEL' | 'SOLDE';

export interface OrderPaymentReceiptItem {
    transactionId: string;
    orderId: string;
    receiptNumber: string;
    receiptKind: OrderReceiptKind;
    installmentIndex: number;
    totalInstallments: number;
    transactionDate: string;
    amount: number;
    status: string;
    reference: string | null;
    accountName: string;
    accountType: string;
    cashierName: string | null;
    orderTotalAmount: number;
    orderNetToPay: number;
    previousPaid: number;
    cumulativePaid: number;
    remainingAfter: number;
}

export const getOrderReceipts = async (orderId: string): Promise<OrderPaymentReceiptItem[]> => {
    const { data } = await api.get<OrderPaymentReceiptItem[]>(`/ecommerce/orders/staff/${orderId}/receipts`);
    return data;
};

export const fetchOrderReceiptPdfBlob = async (transactionId: string): Promise<Blob> => {
    const response = await api.get<Blob>(`/ecommerce/orders/receipts/${transactionId}/pdf`, {
        responseType: 'blob',
    });
    return new Blob([response.data], { type: 'application/pdf' });
};

export const downloadOrderReceiptPdf = async (transactionId: string, receiptNumber?: string): Promise<void> => {
    const blob = await fetchOrderReceiptPdfBlob(transactionId);
    const filename = `${(receiptNumber ?? `recu_${transactionId.slice(0, 8)}`).replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`;
    triggerBlobDownload(blob, filename);
};

export const settleReceivables = async (payload: SettleReceivablesPayload) => {
    const { data } = await api.post('/ecommerce/orders/settle-receivables', payload);
    return data;
};

export interface PaymentAccount { id: string; accountName: string; accountType: string }

export const getOrderPaymentAccounts = async (): Promise<PaymentAccount[]> => {
    const { data } = await api.get('/ecommerce/orders/payment-accounts');
    return data;
};

/**
 * DTO pour le filtrage des commandes, correspondant à FindAllOrdersDto du backend.
 */
export interface FindAllOrdersDto {
    customerId?: string;
    productId?: string;
    orderStatus?: OrderStatus;
    paymentStatus?: PaymentStatus;
    period?: 'all_time' | 'this_month' | 'last_month' | 'last_7_days' | 'last_30_days' | 'last_90_days' | 'this_year' | 'custom';
    startDate?: string;
    endDate?: string;
    subsidiaryId?: string;
    salesRepId?: string;
}



/**
 * Crée une nouvelle commande (pour un commercial).
 * Utilise FormData pour gérer l'upload de fichiers.
 * @param orderData - Les données de la commande à créer, incluant les fichiers.
 */
export const createOrderBySalesRep = async (orderData: FormData) => {
    const { data } = await api.post('/ecommerce/orders/by-salesrep', orderData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    });
    return data;
};

/**
 * Crée une nouvelle commande (pour un commercial) en JSON.
 * @param orderData - Les données de la commande à créer.
 */
export const createOrderBySalesRepJson = async (orderData: any) => {
    const { data } = await api.post<Order>('/ecommerce/orders/by-salesrep/json', orderData, {
        headers: {
            'Content-Type': 'application/json',
        },
    });
    return data;
};

/**
 * Recupere la liste des creances clients
 */
export const getCredit = async () => {
    const { data } = await api.get('/ecommerce/orders/credit');
    return data;
}

/**
 * Récupère un compte de crédit client par son ID.
 * @param id L'ID du compte de crédit.
 */
export const getCreditById = async (id: string) => {
    const { data } = await api.get(`/ecommerce/orders/credit/${id}`);
    return data;
};

/**
 * Récupère toutes les commandes.
 * Le backend devrait filtrer par filiale en se basant sur le token de l'utilisateur.
 * @param query - Les paramètres de filtrage des commandes.
 */
export const getOrders = async (query?: FindAllOrdersDto) => {
    const { data } = await api.get('/ecommerce/orders', { params: query });
    return data;
};

/**
 * Récupère une commande spécifique par son ID.
 * @param id - L'ID de la commande.
 */
export const getOrderById = async (id: string) => {
    const { data } = await api.get(`/ecommerce/orders/${id}`);
    return data;
};

export interface TopSellingProduct {
    productName: string;
    quantity: number;
    totalRevenue: number;
}

/**
 * Récupère les produits les plus vendus, en respectant les filtres filiale/commercial.
 */
export const getTopSellingProducts = async (
    query?: Pick<FindAllOrdersDto, 'subsidiaryId' | 'salesRepId'>,
): Promise<TopSellingProduct[]> => {
    const { data } = await api.get<TopSellingProduct[]>(
        '/ecommerce/orders/analytics/top-selling',
        { params: query },
    );
    return data;
};

/**
 * Récupère les groupes de commandes pour un client spécifique.
 * @param customerId - L'ID du client.
 */
export const getOrdersByCustomer = async (customerId: string) => {
    const { data } = await api.get(`/ecommerce/orders/customer/${customerId}`);
    return data;
};

export interface RecordOrderPaymentPayload {
  orderId: string;
  amount: number;
  paymentMethod: CustomerPaymentMethod;
  bankAccountId?: string;
  cashRegisterId?: string;
  transactionReference?: string;
}

/**
 * Enregistre un paiement pour une commande spécifique.
 * @param payload - Contient l'ID de la commande, le montant, la méthode de paiement et optionnellement les infos bancaires.
 */
export const recordOrderPayment = async (payload: RecordOrderPaymentPayload) => {
    const { orderId, ...body } = payload;
    const { data } = await api.patch(`/ecommerce/orders/payment/${orderId}`, body);
    return data;
};

/**
 * Met à jour le statut de production d'une commande.
 * @param payload - Contient l'ID de la commande et le nouveau statut d'une commande.
 */
export const updateOrderStatus = async ({ orderId, ...payload }: { orderId: string; status: OrderStatus; delivery?: OrderDeliveryInput; cancellationReason?: string }) => {
    const { data } = await api.patch<Order>(`/ecommerce/orders/order-status/${orderId}`, payload);
    return data;
};

/**
 * Met à jour le statut de production d'une commande.
 * @param payload - Contient l'ID de la commande et le nouveau statut de production.
 */
export const updateProductionStatus = async (payload: { orderId: string; productionStatus: ProductionStatus }) => {
    const { data } = await api.patch(`/ecommerce/orders/production-status/${payload.orderId}`, { productionStatus: payload.productionStatus });
    return data;
};

/**
 * Récupère les commandes en attente de validation par le directeur de production.
 */
/**
 * File d'attente de validation production — limite haute : les directeurs
 * de production ont besoin de voir tout le backlog, pas une page à la fois.
 */
export const getPendingValidationOrders = async (subsidiaryId?: string): Promise<Order[]> => {
    const params = { ...(subsidiaryId ? { subsidiaryId } : {}), limit: 500 };
    const { data } = await api.get<PaginatedResponse<Order>>('/ecommerce/orders/pending-validation', { params });
    return data.data;
};

/**
 * Valide une commande : PENDING_VALIDATION → IN_PRODUCTION.
 */
export const validateOrderForProduction = async (orderId: string) => {
    const { data } = await api.patch(`/ecommerce/orders/validate-production/${orderId}`);
    return data;
};

/**
 * Rejette une commande : PENDING_VALIDATION → CANCELLED.
 */
export const rejectOrderByDirector = async (orderId: string, cancellationReason: string) => {
    const { data } = await api.patch(`/ecommerce/orders/reject-order/${orderId}`, { cancellationReason });
    return data;
};
    

export const waiveOrderDeposit = async (id: string, reason: string): Promise<OrderControls> => {
    const { data } = await api.patch<OrderControls>(`/ecommerce/orders/${id}/waive-deposit`, { reason });
    return data;
};

export const decideOrderMargin = async (id: string, approved: boolean, reason: string): Promise<OrderControls> => {
    const { data } = await api.patch<OrderControls>(`/ecommerce/orders/${id}/approve-margin`, { approved, reason });
    return data;
};

export const submitOrderBat = async (id: string, file: File): Promise<OrderControls> => {
    const body = new FormData();
    body.append('designFiles', file);
    const { data } = await api.post<OrderControls>(`/ecommerce/orders/${id}/bat/submit`, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
};

/** Réponse saisie par le personnel au nom du client. */
export const respondToOrderBat = async (
    id: string,
    payload: { approved: boolean; reason: string; batFileUrl: string },
): Promise<OrderControls> => {
    const { data } = await api.post<OrderControls>(`/ecommerce/orders/${id}/bat/staff-response`, payload);
    return data;
};

export type WorkshopAction =
    | { path: 'send-revision'; body: { reason: string } }
    | { path: 'resubmit-revision'; body: Record<string, never> }
    | { path: 'production-demote'; body: { productionStatus: ProductionStatus; reason: string } }
    | { path: 'pause'; body: { pauseReasonType: ProductionPauseReason; reason: string } }
    | { path: 'resume'; body: { note?: string } }
    | { path: 'reassign-machine'; body: { orderItemStepId: string; newEquipmentId: string; reason: string } };

export const runWorkshopAction = async (orderId: string, { path, body }: WorkshopAction): Promise<void> => {
    await api.patch(`/ecommerce/orders/${orderId}/${path}`, body);
};

/** Staff-only detail route: tenant and commercial ownership are checked server-side. */
export const getStaffOrderById = async (id: string): Promise<Order> => {
  const { data } = await api.get(`/ecommerce/orders/staff/${encodeURIComponent(id)}`);
  return data;
};
