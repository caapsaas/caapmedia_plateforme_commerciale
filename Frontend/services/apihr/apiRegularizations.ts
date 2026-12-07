import { api } from '../api';
import {
  AttendanceRegularization,
  RegularizationReason,
  RegularizationStatus,
} from '../../types';

export const getMyRegularizations = async (): Promise<
  AttendanceRegularization[]
> => {
  const { data } = await api.get<AttendanceRegularization[]>(
    '/hr/attendance-regularizations/my',
  );
  return data;
};

export const getRegularizations = async (params?: {
  subsidiaryId?: string;
  status?: RegularizationStatus;
}): Promise<AttendanceRegularization[]> => {
  const { data } = await api.get<AttendanceRegularization[]>(
    '/hr/attendance-regularizations',
    { params },
  );
  return data;
};

export const createRegularization = async (payload: {
  employeeId?: string;
  targetDate: string;
  action?: 'arrival' | 'departure';
  reason: RegularizationReason;
  details: string;
  arrivalTime?: string;
  departureTime?: string;
}): Promise<AttendanceRegularization> => {
  const { data } = await api.post<AttendanceRegularization>(
    '/hr/attendance-regularizations',
    payload,
  );
  return data;
};

export const approveRegularization = async (
  id: string,
): Promise<AttendanceRegularization> => {
  const { data } = await api.patch<AttendanceRegularization>(
    `/hr/attendance-regularizations/${id}/approve`,
  );
  return data;
};

export const rejectRegularization = async (
  id: string,
  rejectionReason: string,
): Promise<AttendanceRegularization> => {
  const { data } = await api.patch<AttendanceRegularization>(
    `/hr/attendance-regularizations/${id}/reject`,
    { rejectionReason },
  );
  return data;
};
