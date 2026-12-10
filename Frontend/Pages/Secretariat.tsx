import React, { useState } from 'react';
import { UserRole } from '../types';
import { useI18n } from '../i18n';
import { isSuperAdmin } from '../utils/isSuperAdmin';
import DocumentManagement from '../components/secretariat/DocumentManagement';
import MeetingManagement from '../components/secretariat/MeetingManagement';
import TaskManagement from '../components/secretariat/TaskManagement';
import AssistedAttendancePanel from '../components/secretariat/AssistedAttendancePanel';
import {
    SaveMeetingDto,
    createCompanyDocument,
    updateCompanyDocument,
    saveMeeting,
    deleteMeeting,
    saveSecretariatTask,
    deleteSecretariatTask,
    SaveSecretariatTaskDto,
} from '../services/apisecretariat/apiSecretariat';
import { getStaffDirectory, StaffDirectoryEntry } from '../services/apisecretariat/apiStaffDirectory';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getApiErrorMessage } from '../utils/apiError';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';
import { PageHeader, TabBar } from '../components/ui';

type SecretariatView = 'documents' | 'meetings' | 'tasks' | 'assistedAttendance';

const Secretariat: React.FC = () => {
    const { t } = useI18n();
    const queryClient = useQueryClient();
    const toast = useToast();
    const onError = (error: unknown) => toast.error(getApiErrorMessage(error, t('secretariat.saveError')));
    const { subsidiary, user } = useAuth();
    const role = user?.activeRole ?? user?.userRole;
    const canEdit = !isSuperAdmin(user) && (role === UserRole.ADMIN || role === UserRole.SECRETARY);
    const [activeTab, setActiveTab] = useState<SecretariatView>('documents');

    const queryKey = (key: string) => [key, subsidiary?.id];

    // --- Data Fetching ---
    // documents/meetings/tasks sont désormais chargés (et paginés) directement
    // par chaque composant enfant — seul `employees` reste ici, nécessaire
    // pour les selects participant/assigné dans MeetingManagement/TaskManagement.
    const { data: employees = [], isLoading: isLoadingEmployees } = useQuery<StaffDirectoryEntry[]>({
        queryKey: queryKey('staffDirectory'),
        queryFn: getStaffDirectory,
        enabled: !!subsidiary,
    });

    // --- Mutations ---
    const { mutate: onSaveDocument } = useMutation({
        mutationFn: (data: FormData) => data.get('id') ? updateCompanyDocument(data.get('id') as string, data) : createCompanyDocument(data),
        onSuccess: () => {
            toast.success(t('secretariat.documents.saved'));
            void queryClient.invalidateQueries({ queryKey: queryKey('companyDocuments') });
        },
        onError,
    });
    const { mutate: onSaveMeeting } = useMutation({
        mutationFn: (data: SaveMeetingDto) => saveMeeting(data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('meetings') }),
        onError,
    });
    const { mutate: onDeleteMeeting } = useMutation({
        mutationFn: deleteMeeting,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('meetings') })
    });
    const { mutate: onSaveTask } = useMutation({
        mutationFn: (data: SaveSecretariatTaskDto) => saveSecretariatTask(data),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('secretariatTasks') }),
        onError,
    });
    const { mutate: onDeleteTask } = useMutation({
        mutationFn: deleteSecretariatTask,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('secretariatTasks') })
    });

    if (!subsidiary) return <CrmListSkeleton columns={5} />;

    const renderActiveView = () => {
        if (activeTab === 'assistedAttendance') {
            return (
                <AssistedAttendancePanel
                    subsidiaryId={subsidiary.id}
                    canEdit={canEdit || role === UserRole.HR_MANAGER}
                />
            );
        }

        if (isLoadingEmployees) {
            return <CrmListSkeleton columns={5} />;
        }

        switch (activeTab) {
            case 'documents':
                return <DocumentManagement
                            subsidiary={subsidiary}
                            canEdit={canEdit}
                            onSave={onSaveDocument}
                        />;
            case 'meetings':
                return <MeetingManagement
                            subsidiary={subsidiary}
                            canEdit={canEdit}
                            employees={employees}
                            onSave={onSaveMeeting}
                            onDelete={onDeleteMeeting}
                        />;
            case 'tasks':
                return <TaskManagement
                            subsidiary={subsidiary}
                            canEdit={canEdit}
                            employees={employees}
                            onSave={onSaveTask}
                            onDelete={onDeleteTask}
                        />;
            default:
                return <DocumentManagement
                            subsidiary={subsidiary}
                            canEdit={canEdit}
                            onSave={onSaveDocument}
                        />;
        }
    };

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[
                    { label: 'RH, Projets & Secrétariat' },
                    { label: t('secretariat.title') },
                ]}
                title={t('secretariat.title')}
            >
                <TabBar<SecretariatView>
                    active={activeTab}
                    onChange={setActiveTab}
                    tabs={[
                        { value: 'documents', label: t('secretariat.tabs.documents') },
                        { value: 'meetings', label: t('secretariat.tabs.meetings') },
                        { value: 'tasks', label: t('secretariat.tabs.tasks') },
                        { value: 'assistedAttendance', label: t('secretariat.tabs.assistedAttendance') },
                    ]}
                />
            </PageHeader>

            <div>
                {renderActiveView()}
            </div>
        </div>
    );
};

export default Secretariat;
