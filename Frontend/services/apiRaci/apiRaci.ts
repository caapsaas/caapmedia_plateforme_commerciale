import { api } from '../api';
import {
  RaciAdviceChoice,
  RaciMatrix,
  RaciProject,
  RaciProjectStatus,
  RaciRole,
  RaciStep,
  RaciTemplate,
  RaciUserSummary,
} from '../../types';

export interface RaciCockpitResponse {
  counts: {
    R: number;
    A: number;
    C: number;
    I: number;
    overdue: number;
    leaveConflicts: number;
  };
  items: Array<
    RaciStep & {
      matrix: {
        id: string;
        title: string;
        subsidiaryId: string;
        project?: { id: string; code: string; title: string } | null;
        order?: { id: string; customerName: string } | null;
        meeting?: { id: string; title: string } | null;
      };
      myRoles: RaciRole[];
      isOverdue: boolean;
      hasLeaveConflict: boolean;
    }
  >;
}

export interface RaciStepInputPayload {
  stepOrder: number;
  title: string;
  description?: string;
  isFinancialControl?: boolean;
  blockingConsultation?: boolean;
  dueDate?: string;
  assignments: Array<{ userId: string; role: RaciRole }>;
}

export const listRaciAssignableUsers = async (
  subsidiaryId?: string,
): Promise<RaciUserSummary[]> => {
  const { data } = await api.get<RaciUserSummary[]>('/raci/users', {
    params: subsidiaryId ? { subsidiaryId } : undefined,
  });
  return data;
};

export const getMyRaciCockpit = async (params?: {
  role?: 'ALL' | RaciRole;
  subsidiaryId?: string;
}): Promise<RaciCockpitResponse> => {
  const { data } = await api.get<RaciCockpitResponse>('/raci/my-cockpit', {
    params,
  });
  return data;
};

export const getRaciTemplates = async (
  subsidiaryId?: string,
): Promise<RaciTemplate[]> => {
  const { data } = await api.get<RaciTemplate[]>('/raci/templates', {
    params: subsidiaryId ? { subsidiaryId } : undefined,
  });
  return data;
};

export const createRaciTemplate = async (payload: {
  name: string;
  category?: string;
  description?: string;
  subsidiaryId?: string | null;
  steps: Array<{
    stepOrder: number;
    title: string;
    description?: string;
    isFinancialControl?: boolean;
    blockingConsultation?: boolean;
    defaultDurationDays?: number;
    suggestedRolesJson?: Record<string, string[]>;
  }>;
}): Promise<RaciTemplate> => {
  const { data } = await api.post<RaciTemplate>('/raci/templates', payload);
  return data;
};

export const deleteRaciTemplate = async (id: string): Promise<void> => {
  await api.delete(`/raci/templates/${id}`);
};

export const getRaciProjects = async (params?: {
  subsidiaryId?: string;
  status?: RaciProjectStatus;
}): Promise<RaciProject[]> => {
  const { data } = await api.get<RaciProject[]>('/raci/projects', { params });
  return data;
};

export const createRaciProject = async (payload: {
  title: string;
  description?: string;
  category?: string;
  startDate?: string;
  dueDate?: string;
  subsidiaryId?: string;
  templateId?: string;
  steps?: RaciStepInputPayload[];
}): Promise<RaciProject> => {
  const { data } = await api.post<RaciProject>('/raci/projects', payload);
  return data;
};

export const updateRaciProject = async (
  id: string,
  payload: Partial<{
    title: string;
    description: string;
    category: string;
    status: RaciProjectStatus;
    startDate: string;
    dueDate: string;
  }>,
): Promise<RaciProject> => {
  const { data } = await api.patch<RaciProject>(`/raci/projects/${id}`, payload);
  return data;
};

export const getRaciMatrices = async (
  subsidiaryId?: string,
): Promise<RaciMatrix[]> => {
  const { data } = await api.get<RaciMatrix[]>('/raci/matrices', {
    params: subsidiaryId ? { subsidiaryId } : undefined,
  });
  return data;
};

export const getRaciMatrixByTarget = async (
  targetType: 'PROJECT' | 'ORDER' | 'MEETING',
  targetId: string,
): Promise<RaciMatrix | null> => {
  const { data } = await api.get<RaciMatrix | null>(
    `/raci/matrices/by-target/${targetType}/${targetId}`,
  );
  return data;
};

export const createRaciMatrix = async (payload: {
  title: string;
  targetType: 'PROJECT' | 'ORDER' | 'MEETING';
  targetId: string;
  templateId?: string;
  steps?: RaciStepInputPayload[];
}): Promise<RaciMatrix> => {
  const { data } = await api.post<RaciMatrix>('/raci/matrices', payload);
  return data;
};

export const replaceRaciMatrixSteps = async (
  matrixId: string,
  steps: RaciStepInputPayload[],
): Promise<RaciMatrix> => {
  const { data } = await api.put<RaciMatrix>(
    `/raci/matrices/${matrixId}/steps`,
    { steps },
  );
  return data;
};

export const submitRaciStep = async (
  stepId: string,
  deliverableNotes?: string,
): Promise<RaciStep> => {
  const { data } = await api.post<RaciStep>(`/raci/steps/${stepId}/submit`, {
    deliverableNotes,
  });
  return data;
};

export const respondRaciConsultation = async (
  stepId: string,
  payload: { advice: RaciAdviceChoice; comment?: string },
): Promise<RaciStep> => {
  const { data } = await api.post<RaciStep>(
    `/raci/steps/${stepId}/consult`,
    payload,
  );
  return data;
};

export const decideRaciStep = async (
  stepId: string,
  payload: { approved: boolean; reworkReason?: string },
): Promise<RaciStep> => {
  const { data } = await api.post<RaciStep>(
    `/raci/steps/${stepId}/decide`,
    payload,
  );
  return data;
};

export const delegateRaciAssignment = async (
  assignmentId: string,
  payload: {
    delegatedToUserId: string;
    delegationReason: string;
    delegatedFrom: string;
    delegatedUntil: string;
  },
) => {
  const { data } = await api.patch(
    `/raci/assignments/${assignmentId}/delegate`,
    payload,
  );
  return data;
};

export const bulkReassignRaciUser = async (payload: {
  fromUserId: string;
  toUserId: string;
  subsidiaryId?: string;
  reason: string;
}): Promise<{ reassignedCount: number; toUserId: string }> => {
  const { data } = await api.post('/raci/reassign-user', payload);
  return data;
};

export const downloadRaciMatrixPdf = async (matrixId: string): Promise<void> => {
  const response = await api.get(`/raci/matrices/${matrixId}/pdf`, {
    responseType: 'blob',
  });
  const blobUrl = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = `matrice-raci-${matrixId}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(blobUrl);
};

export const downloadRaciMatricesCsv = async (
  subsidiaryId?: string,
): Promise<void> => {
  const response = await api.get('/raci/matrices/export/csv', {
    params: subsidiaryId ? { subsidiaryId } : undefined,
    responseType: 'blob',
  });
  const blobUrl = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = `raci-matrices-${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(blobUrl);
};
