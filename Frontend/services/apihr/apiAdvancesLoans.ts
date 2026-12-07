import { api } from '../api';
import {
  AdvanceLoanStatus,
  AdvanceLoanType,
  SalaryAdvanceLoan,
} from '../../types';

export const getMyAdvancesLoans = async (): Promise<SalaryAdvanceLoan[]> => {
  const { data } = await api.get<SalaryAdvanceLoan[]>('/hr/advances-loans/my');
  return data;
};

export const getAdvancesLoans = async (params?: {
  subsidiaryId?: string;
  status?: AdvanceLoanStatus;
}): Promise<SalaryAdvanceLoan[]> => {
  const { data } = await api.get<SalaryAdvanceLoan[]>('/hr/advances-loans', {
    params,
  });
  return data;
};

export const createAdvanceLoan = async (payload: {
  employeeId?: string;
  type: AdvanceLoanType;
  amount: number;
  installmentsCount?: number;
  startPeriod: string;
  reason: string;
}): Promise<SalaryAdvanceLoan> => {
  const { data } = await api.post<SalaryAdvanceLoan>(
    '/hr/advances-loans',
    payload,
  );
  return data;
};

export const approveAdvanceLoan = async (
  id: string,
): Promise<SalaryAdvanceLoan> => {
  const { data } = await api.patch<SalaryAdvanceLoan>(
    `/hr/advances-loans/${id}/approve`,
  );
  return data;
};

export const rejectAdvanceLoan = async (
  id: string,
  rejectionReason: string,
): Promise<SalaryAdvanceLoan> => {
  const { data } = await api.patch<SalaryAdvanceLoan>(
    `/hr/advances-loans/${id}/reject`,
    { rejectionReason },
  );
  return data;
};

export const disburseAdvanceLoan = async (
  id: string,
  payload: { treasuryAccountId: string; reference?: string },
): Promise<SalaryAdvanceLoan> => {
  const { data } = await api.post<SalaryAdvanceLoan>(
    `/hr/advances-loans/${id}/disburse`,
    payload,
  );
  return data;
};

export const cancelAdvanceLoan = async (
  id: string,
): Promise<SalaryAdvanceLoan> => {
  const { data } = await api.patch<SalaryAdvanceLoan>(
    `/hr/advances-loans/${id}/cancel`,
  );
  return data;
};
