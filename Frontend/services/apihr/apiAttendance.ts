import { api } from '../api';
import { AttendanceRecord } from '../../types';
import { PaginatedResponse, PaginationParams } from '../../types/pagination.types';

interface QrPointageResponse {
  success?: boolean;
  type?: 'arrival' | 'departure';
  message: string;
  employeeName: string;
  status: string;
  duration?: string;
  isGeolocationValid?: boolean;
  distanceMeters?: number | null;
}

export async function submitQrPointage(payload: {
  token: string;
  matricule: string;
  action: 'arrival' | 'departure';
  pin?: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
}): Promise<QrPointageResponse> {
  const { data } = await api.post<QrPointageResponse>('/pointage', payload);
  return data;
}

/**
 * Données pour la création manuelle d'un enregistrement de présence.
 * employeeId est obligatoire en création manuelle.
 */
export type AttendanceRecordCreationData = Omit<
  AttendanceRecord,
  'id' | 'subsidiaryId' | 'createdAt' | 'updatedAt'
> & {
  employeeId: string;
};

/**
 * Données pour la mise à jour d'un enregistrement de présence.
 */
export type AttendanceRecordUpdateData = Partial<AttendanceRecordCreationData>;

// ============================================================
// CRUD manuel (HR / Admin)
// ============================================================

/**
 * Récupère tous les enregistrements de présence de la filiale.
 */
export const getAttendanceRecords = async (): Promise<AttendanceRecord[]> => {
  const { data } = await api.get<AttendanceRecord[]>('/hr/attendance-records');
  return data;
};

/**
 * Version paginée/recherchable (page/limit/search).
 */
export const getAttendanceRecordsPaginated = async (
  params: PaginationParams,
): Promise<PaginatedResponse<AttendanceRecord>> => {
  const { data } = await api.get<PaginatedResponse<AttendanceRecord>>(
    '/hr/attendance-records',
    { params },
  );
  return data;
};

/**
 * Crée ou met à jour un enregistrement de présence (manuel).
 */
export const saveAttendanceRecord = async (
  attendanceData: Partial<AttendanceRecord> & { employeeId?: string },
): Promise<AttendanceRecord> => {
  if (attendanceData.id) {
    const { data } = await api.patch<AttendanceRecord>(
      `/hr/attendance-records/${attendanceData.id}`,
      attendanceData,
    );
    return data;
  }

  // Création manuelle → employeeId obligatoire
  if (!attendanceData.employeeId) {
    throw new Error('employeeId is required for manual creation');
  }

  const { data } = await api.post<AttendanceRecord>(
    '/hr/attendance-records',
    attendanceData,
  );
  return data;
};

/**
 * Supprime un enregistrement de présence.
 */
export const deleteAttendanceRecord = async (
  id: string,
): Promise<AttendanceRecord> => {
  const { data } = await api.delete<AttendanceRecord>(
    `/hr/attendance-records/${id}`,
  );
  return data;
};

// ============================================================
// QR de pointage permanent par filiale.
// ============================================================

/**
 * Récupère le QR permanent de la filiale.
 */
export const getAttendanceQr = async (subsidiaryId?: string) => {
  const { data } = await api.get<{ token: string; qrUrl: string; expiresAt: null }>('/hr/dynamic-token/current', { params: { subsidiaryId } });
  return data;
};

/**
 * Remplace le QR permanent de la filiale, ce qui révoque l’ancien.
 */
export const replaceAttendanceQr = async (subsidiaryId?: string) => {
  const { data } = await api.post<{ token: string; qrUrl: string; expiresAt: null }>('/hr/dynamic-token/generate', {}, { params: { subsidiaryId } });
  return data;
};

/**
 * Effectue un pointage via le système QR, matricule et géolocalisation.
 */
export const pointage = async (payload: {
  token: string;
  matricule: string;
  action: 'arrival' | 'departure';
}) => {
  const { data } = await api.post('/pointage', payload);
  return data;
}

// ============================================================
// Pointage assisté par le secrétariat
// ============================================================

export interface AssistBoardEmployee {
  id: string;
  firstName: string;
  lastName: string;
  positions?: string | null;
  department?: string | null;
  todayRecord: {
    id: string;
    employeeId: string;
    attendanceDate: string;
    arrivalTime: string | null;
    departureTime: string | null;
    status: string;
    source?: string | null;
    recordedByName?: string | null;
    assistReason?: string | null;
  } | null;
}

export interface AssistBoardResponse {
  subsidiary: {
    id: string;
    subsidiaryName: string;
    attendanceStartTime: string;
    lateToleranceMinutes: number;
  };
  employees: AssistBoardEmployee[];
}

export const getAttendanceAssistBoard = async (
  subsidiaryId?: string,
): Promise<AssistBoardResponse> => {
  const { data } = await api.get<AssistBoardResponse>(
    '/hr/attendance-records/assist-board',
    { params: subsidiaryId ? { subsidiaryId } : undefined },
  );
  return data;
};

export const submitAssistedAttendance = async (payload: {
  employeeId: string;
  action: 'arrival' | 'departure';
  reason: string;
  subsidiaryId?: string;
}): Promise<AttendanceRecord> => {
  const { data } = await api.post<AttendanceRecord>(
    '/hr/attendance-records/assist',
    payload,
  );
  return data;
};
