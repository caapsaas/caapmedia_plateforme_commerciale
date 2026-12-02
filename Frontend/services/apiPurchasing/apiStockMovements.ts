import { api } from '../api';
import { StockMovement, StockMovementType, StockTransfer, StockTransferStatus } from '../../types/models';
import { PaginatedResponse, PaginationParams } from '../../types/pagination.types';

const BASE_URL = '/purchase/stock-movements';

export interface FindStockMovementsQuery {
    subsidiaryId?: string;
    itemId?: string;
    type?: StockMovementType;
    startDate?: string;
    endDate?: string;
}

/**
 * Journal des mouvements de stock. Limit élevée : StockMovementsJournal.tsx
 * a besoin du jeu complet pour le tri/export côté client.
 */
export const getStockMovements = async (query?: FindStockMovementsQuery): Promise<StockMovement[]> => {
    const { data } = await api.get<PaginatedResponse<StockMovement>>(BASE_URL, { params: { ...query, limit: 500 } });
    return data.data;
};

/**
 * Version paginée/recherchable (page/limit/search) pour un futur usage en
 * pagination cliquable réelle.
 */
export const getStockMovementsPaginated = async (
    query: FindStockMovementsQuery & PaginationParams,
): Promise<PaginatedResponse<StockMovement>> => {
    const { data } = await api.get<PaginatedResponse<StockMovement>>(BASE_URL, { params: query });
    return data;
};

export interface CreateStockMovementData {
    itemId: string;
    type: StockMovementType;
    quantity: number;
    reason?: string;
}

export const createStockMovement = async (movementData: CreateStockMovementData): Promise<StockMovement> => {
    const { data } = await api.post(BASE_URL, movementData);
    return data;
};

export interface InventoryAdjustmentData {
    itemId: string;
    countedStock: number;
    reason?: string;
    subsidiaryId?: string;
}

export const adjustInventory = async (adjustmentData: InventoryAdjustmentData) => {
    const { data } = await api.post(`${BASE_URL}/inventory-adjustment`, adjustmentData);
    return data;
};

export interface WithdrawForOrderData {
    orderId: string;
    items: { itemId: string; quantity: number }[];
}

export const withdrawForOrder = async (withdrawalData: WithdrawForOrderData): Promise<StockMovement[]> => {
    const { data } = await api.post(`${BASE_URL}/withdraw-for-order`, withdrawalData);
    return data;
};

const TRANSFERS_URL = '/purchase/stock-transfers';

export interface CreateStockTransferData {
    itemId: string;
    destinationSubsidiaryId: string;
    sourceSubsidiaryId?: string;
    quantity: number;
    reason?: string;
}

export interface StockTransferDestination {
    id: string;
    subsidiaryName: string;
    code?: string | null;
}

export const getStockTransferDestinations = async (): Promise<StockTransferDestination[]> => {
    const { data } = await api.get<StockTransferDestination[]>(`${TRANSFERS_URL}/destinations`);
    return data;
};

export const getStockTransfers = async (params?: {
    subsidiaryId?: string;
    itemId?: string;
    status?: StockTransferStatus;
}): Promise<StockTransfer[]> => {
    const { data } = await api.get<StockTransfer[]>(TRANSFERS_URL, { params });
    return data;
};

export const dispatchStockTransfer = async (payload: CreateStockTransferData): Promise<StockTransfer> => {
    const { data } = await api.post<StockTransfer>(TRANSFERS_URL, payload);
    return data;
};

export const receiveStockTransfer = async (id: string): Promise<StockTransfer> => {
    const { data } = await api.post<StockTransfer>(`${TRANSFERS_URL}/${id}/receive`);
    return data;
};

export const cancelStockTransfer = async (id: string, reason?: string): Promise<StockTransfer> => {
    const { data } = await api.post<StockTransfer>(`${TRANSFERS_URL}/${id}/cancel`, { reason });
    return data;
};
