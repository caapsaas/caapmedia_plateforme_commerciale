
import { api } from '../api';
import { Employee, DocumentType, LeaveType, EmployeeFormData } from '../../types';
import { PaginatedResponse, PaginationParams } from '../../types/pagination.types';

/**
 * Données pour la création d'un employé.
 * Les champs gérés par le backend sont omis.
 * Inclut désormais documents et leaveRecords/leaveBalance pour une sauvegarde complète.
 */
export type EmployeeCreationData = Omit<Employee, 'id' | 'subsidiaryId' | 'createdAt' | 'updatedAt' | 'positionHistory' | 'trainings' | 'performanceReviews'>;

/**
 * Données pour la mise à jour d'un employé.
 */
export type EmployeeUpdateData = Partial<EmployeeCreationData>;

/**
 * Données pour sauvegarder un employé (création ou mise à jour).
 */
export type EmployeeSaveData = EmployeeFormData & { id?: string };

/**
 * Récupère la liste de tous les employés. Limit élevée pour préserver le
 * comportement "tout charger" des appelants existants (recherche/tri
 * client-side, export CSV/PDF dans EmployeeDatabaseModern).
 * @param includeRelations - Si true, inclut les relations (documents, manager, etc.).
 */
export const getEmployees = async (includeRelations = false, subsidiaryId?: string): Promise<Employee[]> => {
    const { data } = await api.get<PaginatedResponse<Employee>>('/hr/employees', {
    params: { includeRelations, limit: 500, subsidiaryId },
  });
  return data.data;
};

/**
 * Version paginée/recherchable pour les selects (AsyncSelect).
 */
export const getEmployeesPaginated = async (
    params: PaginationParams & { includeRelations?: boolean; subsidiaryId?: string },
): Promise<PaginatedResponse<Employee>> => {
    const { data } = await api.get<PaginatedResponse<Employee>>('/hr/employees', { params });
    return data;
};

/**
 * Récupère un employé spécifique par son ID.
 * @param id - L'ID de l'employé.
 * @param includeRelations - Si true, inclut les relations (documents, congés, etc.).
 */
export const getEmployeeById = async (id: string, includeRelations = false): Promise<Employee> => {
    const { data } = await api.get<Employee>(`/hr/employees/${id}`, {
    params: { includeRelations },
  });
  return data;
};

/**
 * Récupère un employé avec TOUTES ses relations (documents, congés, etc.).
 * Utile après une modification pour avoir les données complètes.
 */
export const getEmployeeWithRelations = async (id: string): Promise<Employee> => {
  return getEmployeeById(id, true);
};

/**
 * Crée ou met à jour un employé.
 * Protégé par rôle (HR_MANAGER, ADMIN).
 *
 * Nettoit les données avant envoi:
 * - Supprime les objets File (utilisés localement)
 * - Formate correctement les dates
 * - Inclut les soldes et historique de congés
 * - Ignore les champs non-sérialisables
 *
 * @param employeeData - Les données de l'employé (création ou mise à jour).
 * @returns L'employé créé ou mis à jour
 */
export const saveEmployee = async (employeeData: EmployeeSaveData): Promise<Employee> => {
    const formatDateToString = (date: string | Date | undefined): string | undefined => {
        if (!date) return undefined;
        if (typeof date === 'string') return date;
        return new Date(date).toISOString().split('T')[0];
    };

    // Nettoyer et préparer les données pour l'envoi
    const payload: any = {
        // Informations personnelles
        firstName: employeeData.firstName,
        lastName: employeeData.lastName,
        birthDate: formatDateToString(employeeData.birthDate),
        gender: employeeData.gender,
        address: employeeData.address,
        phone: employeeData.phone,
        email: employeeData.email,
        nationality: employeeData.nationality,
        socialSecurityNumber: employeeData.socialSecurityNumber,

        // Informations professionnelles
        positions: employeeData.positions,
        department: employeeData.department,
        hireDate: formatDateToString(employeeData.hireDate),
        contractType: employeeData.contractType,
        status: employeeData.status,
        managerId: employeeData.managerId,
        workLocation: employeeData.workLocation,

        // Informations de paie
        baseSalary: employeeData.baseSalary,
        salaryInputMode: employeeData.salaryInputMode,
        targetNetSalary: employeeData.targetNetSalary,
        indemnities: employeeData.indemnities,
        bonus: employeeData.bonus,
        benefits: employeeData.benefits,
        lastSalaryAdjustmentDate: formatDateToString(employeeData.lastSalaryAdjustmentDate || undefined),
        paymentMethod: employeeData.paymentMethod,
        // Banking information only if payment method is BANK_TRANSFER
        ...(employeeData.paymentMethod === 'BANK_TRANSFER' && {
            bankName: employeeData.bankName,
            bankAccountNumber: employeeData.bankAccountNumber,
        }),

        // Informations spécifiques Cameroun
        cnpsNumber: employeeData.cnpsNumber,
        categoryCodeCNPS: employeeData.categoryCodeCNPS,
        numberDependents: employeeData.numberDependents,
        situationMatrimony: employeeData.situationMatrimony,
        taxIdNTif: employeeData.taxIdNTif,

        // Congés - SEULEMENT les URLs et données valides
        leaveBalance: employeeData.leaveBalance ? {
            annual: employeeData.leaveBalance.annual ?? 0,
            sick: employeeData.leaveBalance.sick ?? 0,
            personal: employeeData.leaveBalance.personal ?? 0,
            maternity: employeeData.leaveBalance.maternity ?? 0,
            paternity: employeeData.leaveBalance.paternity ?? 0,
            other: employeeData.leaveBalance.other ?? 0,
            unpaid: employeeData.leaveBalance.unpaid ?? 0,
        } : undefined,

        // Historique des congés - uniquement les champs valides
        leaveRecords: employeeData.leaveRecords
            ? employeeData.leaveRecords.map((record) => ({
                leaveRecordType: record.leaveRecordType,
                startDate: formatDateToString(record.startDate),
                endDate: formatDateToString(record.endDate),
                days: record.days,
            }))
            : [],

        // Documents - Envoyer les documents avec URLs valides
        // Si un nouveau fichier est présent (file), il sera uploadé séparément
        documents: employeeData.documents ? {
            contract: employeeData.documents.contract && employeeData.documents.contract.url
                ? {
                    name: employeeData.documents.contract.name,
                    url: employeeData.documents.contract.url,
                  }
                : null,
            idCard: employeeData.documents.idCard && employeeData.documents.idCard.url
                ? {
                    name: employeeData.documents.idCard.name,
                    url: employeeData.documents.idCard.url,
                  }
                : null,
            workPermit: employeeData.documents.workPermit && employeeData.documents.workPermit.url
                ? {
                    name: employeeData.documents.workPermit.name,
                    url: employeeData.documents.workPermit.url,
                  }
                : null,
            diplomas: employeeData.documents.diplomas
                ? employeeData.documents.diplomas
                    .filter((d) => d.url)
                    .map((d) => ({
                        name: d.name,
                        url: d.url,
                      }))
                : [],
        } : undefined,
    };

    return employeeData.id
        ? (await api.patch<Employee>(`/hr/employees/${employeeData.id}`, payload)).data
        : (await api.post<Employee>('/hr/employees', payload)).data;
};

/**
 * Supprime un employé par son ID.
 * Protégé par rôle (ADMIN).
 * @returns L'employé qui a été supprimé.
 */
export const deleteEmployee = async (id: string): Promise<Employee> => {
    const { data } = await api.delete<Employee>(`/hr/employees/${id}`);
  return data;
};
// --- Fonctions pour les sous-entités ---

/**
 * Upload un document pour un employé.
 * Utilise FormData pour multipart/form-data upload.
 * Retourne l'URL du fichier uploadé.
 */
export const uploadDocumentFile = async (
    employeeId: string,
    file: File,
    documentType: 'contract' | 'idCard' | 'workPermit' | 'diploma'
): Promise<{ url: string; name: string }> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('documentType', documentType);

    const { data } = await api.post<{ url: string; name: string }>(
        `/hr/employees/${employeeId}/documents/upload`,
        formData,
        {
            headers: {
                'Content-Type': 'multipart/form-data',
            },
        }
    );
    return data;
};

/**
 * Ajoute un document à un employé (legacy - pour compatibilité).
 */
export const addDocumentToEmployee = async (
    employeeId: string,
    document: { documentName: string; url: string; docType: DocumentType }
) => {
    const { data } = await api.post(`/hr/employees/${employeeId}/documents`, document);
    return data;
};

/**
 * Ajoute un enregistrement de congé pour un employé.
 */
export const addLeaveRecordToEmployee = async (
    employeeId: string,
    leave: { startDate: string; endDate: string; days: number; leaveRecordType: LeaveType }
) => {
    const { data } = await api.post(`/hr/employees/${employeeId}/leaves`, leave);
    return data;
};

/**
 * Sauvegarde complètement un employé avec tous ses documents et congés.
 * Stocke les documents et crée les enregistrements de congés.
 */
export const saveEmployeeWithDocumentsAndLeaves = async (employeeData: EmployeeSaveData): Promise<Employee> => {
    // saveEmployee already sends balances, leave records and documents in one request.
    // Recreating them through separate endpoints duplicated leave records and deductions.
    return saveEmployee(employeeData);
};
/**
 * Ajoute un historique de poste pour un employé.
 */
export const addPositionHistoryToEmployee = async (
  employeeId: string,
    position: { employeePosition: string; department?: string; startDate: string; endDate?: string }
) => {
    const { data } = await api.post(`/hr/employees/${employeeId}/position-history`, position);
    return data;
};

export const getMyEmployeeProfile = async (): Promise<(Employee & { hasPin: boolean; pinUpdatedAt?: string | null; subsidiary?: Record<string, any> }) | null> => {
    const { data } = await api.get('/hr/employees/me');
    return data;
};

export const setEmployeePin = async (
    employeeId: string,
    pin: string,
): Promise<{ success: boolean; employeeId: string; updatedAt: string }> => {
    const { data } = await api.put(`/hr/employees/${employeeId}/pin`, { pin });
    return data;
};
