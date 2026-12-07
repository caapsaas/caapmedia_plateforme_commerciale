import { api } from '../api';
import { LeaveRequest, LeaveRequestStatus, LeaveType } from '../../types';

export const getMyLeaveRequests = async (): Promise<LeaveRequest[]> => {
  const { data } = await api.get<LeaveRequest[]>('/hr/leave-requests/my');
  return data;
};

export const getLeaveRequests = async (params?: {
  subsidiaryId?: string;
  status?: LeaveRequestStatus;
}): Promise<LeaveRequest[]> => {
  const { data } = await api.get<LeaveRequest[]>('/hr/leave-requests', {
    params,
  });
  return data;
};

export const createLeaveRequest = async (payload: {
  employeeId?: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  daysCount?: number;
  reason: string;
}): Promise<LeaveRequest> => {
  const { data } = await api.post<LeaveRequest>('/hr/leave-requests', payload);
  return data;
};

export const approveLeaveRequest = async (
  id: string,
): Promise<LeaveRequest> => {
  const { data } = await api.patch<LeaveRequest>(
    `/hr/leave-requests/${id}/approve`,
  );
  return data;
};

export const rejectLeaveRequest = async (
  id: string,
  rejectionReason: string,
): Promise<LeaveRequest> => {
  const { data } = await api.patch<LeaveRequest>(
    `/hr/leave-requests/${id}/reject`,
    { rejectionReason },
  );
  return data;
};

export const cancelLeaveRequest = async (id: string): Promise<LeaveRequest> => {
  const { data } = await api.patch<LeaveRequest>(
    `/hr/leave-requests/${id}/cancel`,
  );
  return data;
};
