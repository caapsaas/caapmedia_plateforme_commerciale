import { api } from '../api';

const BASE_URL = '/production/cost-posts';

export const COST_POST_KINDS = ['MATERIAL', 'PER_PIECE', 'PER_UNIT', 'FLAT', 'MACHINE'] as const;
export type CostPostKind = (typeof COST_POST_KINDS)[number];

/** Postes dont le tarif se saisit par filiale ; les autres le lisent dans le stock ou la machine. */
export const RATED_COST_POST_KINDS: readonly CostPostKind[] = ['PER_PIECE', 'PER_UNIT', 'FLAT'];

export interface CostPost {
    id: string;
    code: string | null;
    label: string;
    kind: CostPostKind;
    unitLabel: string | null;
    displayOrder: number;
    isActive: boolean;
    materialItem: { id: string; name: string } | null;
    equipment: { id: string; equipmentName: string } | null;
    /** Tarif de la filiale active. */
    rate: number | null;
    /** Coût moyen de la matière ou taux horaire machine, pour la filiale active. */
    referenceCost: number | null;
}

export interface CostPostInput {
    code?: string | null;
    label: string;
    kind: CostPostKind;
    unitLabel?: string | null;
    materialItemId?: string | null;
    equipmentId?: string | null;
    isActive?: boolean;
}

export const getCostPosts = async (includeInactive = false): Promise<CostPost[]> => {
    const { data } = await api.get<CostPost[]>(BASE_URL, { params: { includeInactive } });
    return data;
};

export const createCostPost = async (input: CostPostInput): Promise<void> => {
    await api.post(BASE_URL, input);
};

export const updateCostPost = async (id: string, input: Partial<CostPostInput>): Promise<void> => {
    await api.patch(`${BASE_URL}/${id}`, input);
};

export const deleteCostPost = async (id: string): Promise<void> => {
    await api.delete(`${BASE_URL}/${id}`);
};

export const reorderCostPosts = async (ids: string[]): Promise<void> => {
    await api.put(`${BASE_URL}/order`, { ids });
};

export const setCostPostRate = async (id: string, rate: number): Promise<void> => {
    await api.put(`${BASE_URL}/${id}/rate`, { rate });
};
