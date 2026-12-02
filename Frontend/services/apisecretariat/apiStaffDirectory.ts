import { api } from '../api';
import { Employee } from '../../types';

/** Seuls champs RH visibles par le secrétariat. */
export type StaffDirectoryEntry = Pick<Employee, 'id' | 'firstName' | 'lastName' | 'positions'>;

export const getStaffDirectory = async (): Promise<StaffDirectoryEntry[]> => {
    const { data } = await api.get<StaffDirectoryEntry[]>('/secretariat/employees');
    return data;
};
