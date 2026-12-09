import { api } from '../api';

const BASE_URL = '/purchasing/material-needs';

export interface OrderMaterialNeed {
    id: string;
    itemId: string;
    itemName: string;
    unit: string | null;
    plannedQty: number;
    reservedQty: number;
    consumedQty: number;
    missingQty: number;
    plannedCost: number;
    consumedCost: number;
}

export interface MaterialShortageLine {
    itemId: string;
    itemName: string;
    quantity: number;
    purchasePrice: number;
    orderCount: number;
}

export interface MaterialShortageGroup {
    supplierId: string | null;
    supplierName: string | null;
    lines: MaterialShortageLine[];
}

export const getOrderMaterialNeeds = async (orderId: string) =>
    (await api.get<OrderMaterialNeed[]>(`${BASE_URL}/orders/${orderId}`)).data;

export const getMaterialShortages = async () =>
    (await api.get<MaterialShortageGroup[]>(`${BASE_URL}/shortages`)).data;
