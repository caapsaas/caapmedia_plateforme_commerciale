import { api } from '../api';
import {
  PaymentStatus,
  PurchaseOrderStatus,
  PaymentTerms,
  PurchaseNonConformityIssue,
  PurchaseNonConformityAction,
} from '../../types';
import { PaginatedResponse, PaginationParams } from '../../types/pagination.types';
import type { PurchaseOrder } from '../../types';

/**
 * DTO pour la création d'un bon de commande.
 * Correspond à CreatePurchaseOrderDto du backend.
 */
export interface CreatePurchaseOrderDto {
    supplierId: string;
    expectedDeliveryDate: string;
    paymentTerms: PaymentTerms;
    /** TVA sur la facture fournisseur ; absent = réglage de la filiale. */
    applyTax?: boolean;
    items: {
        productId: string;
        quantity: number;
        purchasePrice: number;
        // Unité dans laquelle "quantity" est exprimée (Chantier 2) — absente =
        // unité de base du produit.
        purchaseUnitId?: string;
    }[];
}

/**
 * Périodes de filtrage pour les commandes.
 */
// Valeurs (pas les cles) de l'enum OrderPeriod backend - IsEnum() les valide
// telles quelles, en minuscules (pas de LAST_90_DAYS ici, absent cote backend).
export type OrderPeriod = 'all_time' | 'this_month' | 'last_month' | 'last_7_days' | 'last_30_days' | 'last_90_days' | 'this_year' | 'custom';

/**
 * DTO pour le filtrage des bons de commande.
 * Correspond à FindAllPurchaseOrdersDto du backend.
 */
export interface FindAllPurchaseOrdersDto {
    // Filiale (SUPER_ADMIN uniquement — ignoré côté backend pour les autres rôles).
    subsidiaryId?: string;
    supplierId?: string;
    status?: PurchaseOrderStatus;
    paymentStatus?: PaymentStatus;
    period?: OrderPeriod;
    startDate?: string;
    endDate?: string;
}

/**
 * DTO pour la mise à jour du statut d'un bon de commande.
 */
export interface UpdatePurchaseOrderStatusDto {
    status: PurchaseOrderStatus;
}

/**
 * DTO pour la réception d'articles d'un bon de commande.
 */
export interface ReceiveNonConformityDto {
    purchaseOrderItemId: string;
    quantityRejected: number;
    issueType: PurchaseNonConformityIssue;
    reason: string;
    actionTaken: PurchaseNonConformityAction;
    createCreditNote?: boolean;
}

export interface ReceiveItemsDto {
    items?: {
        purchaseOrderItemId: string;
        quantityReceived: number;
    }[];
    nonConformities?: ReceiveNonConformityDto[];
}

// Pas de DTO/fonction de paiement ici : le paiement d'un bon de commande
// passe exclusivement par paySupplierDebt (apiFinance/apiDebts.ts) —
// prélèvement Coffre-fort/Banque réservé au SUPER_ADMIN, voir Purchasing.tsx.

/**
 * Crée un nouveau bon de commande.
 * @param data - Les données du bon de commande à créer.
 */
export const createPurchaseOrder = async (data: CreatePurchaseOrderDto) => {
    const response = await api.post('/purchasing/purchase-orders', data);
    return response.data;
};

/**
 * Récupère tous les bons de commande avec des options de filtrage (compat —
 * limite haute, pour Purchasing.tsx qui a besoin du jeu de données filtré
 * complet pour le tri/export côté client).
 */
export const getPurchaseOrders = async (query?: FindAllPurchaseOrdersDto): Promise<PurchaseOrder[]> => {
    const response = await api.get<PaginatedResponse<PurchaseOrder>>('/purchasing/purchase-orders', {
        params: { ...query, limit: 500 },
    });
    return response.data.data;
};

/**
 * Version paginée/recherchable (page/limit/search) pour un futur usage en
 * pagination cliquable réelle.
 */
export const getPurchaseOrdersPaginated = async (
    query: FindAllPurchaseOrdersDto & PaginationParams,
): Promise<PaginatedResponse<PurchaseOrder>> => {
    const response = await api.get<PaginatedResponse<PurchaseOrder>>('/purchasing/purchase-orders', { params: query });
    return response.data;
};

/**
 * Récupère un bon de commande par son ID.
 * @param id - L'ID du bon de commande.
 */
export const getPurchaseOrderById = async (id: string) => {
    const response = await api.get(`/purchasing/purchase-orders/${id}`);
    return response.data;
};

/**
 * Met à jour le statut d'un bon de commande.
 * @param id - L'ID du bon de commande.
 * @param data - Le nouveau statut.
 */
export const updatePurchaseOrderStatus = async (id: string, data: UpdatePurchaseOrderStatusDto) => {
    const response = await api.patch(`/purchasing/purchase-orders/${id}/status`, data);
    return response.data;
};

/**
 * Enregistre la réception d'articles pour un bon de commande.
 * @param id - L'ID du bon de commande.
 * @param data - Les informations sur les articles reçus.
 */
export const receivePurchaseOrderItems = async (id: string, data: ReceiveItemsDto) => {
    const response = await api.post(`/purchasing/purchase-orders/${id}/receive`, data);
    return response.data;
};

export const closePurchaseOrderRemainder = async (id: string, reason: string): Promise<PurchaseOrder> => {
    const response = await api.post<PurchaseOrder>(`/purchasing/purchase-orders/${id}/close-remainder`, { reason });
    return response.data;
};
