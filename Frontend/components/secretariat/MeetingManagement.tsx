import type { StaffDirectoryEntry } from '../../services/apisecretariat/apiStaffDirectory';
import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Subsidiary, Meeting } from '../../types';
import { useI18n } from '../../i18n';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import IconEye from '../icons/IconEye';
import MeetingFormModal from './MeetingFormModal';
import MeetingDetailsModal from './MeetingDetailsModal';
import ConfirmationModal from '../common/ConfirmationModal';
import { exportToCsv } from '../../utils/csvExporter';
import { exportToPdf } from '../../utils/pdfExporter';
import IconPrint from '../icons/IconPrint';
import IconExport from '../icons/IconExport';
import IconPdf from '../icons/IconPdf';
import EmptyState from '../ui/EmptyState';
import TableSkeleton from '../ui/TableSkeleton';
import Pagination from '../common/Pagination';
import { SaveMeetingDto, getMeetings, getMeetingsPaginated } from '../../services/apisecretariat/apiSecretariat';

const MEETINGS_PAGE_SIZE = 10;

interface MeetingManagementProps {
    subsidiary: Subsidiary;
    canEdit: boolean;
    employees: StaffDirectoryEntry[];
    onSave: (data: SaveMeetingDto) => void;
    onDelete: (id: string) => void;
}

const MeetingManagement: React.FC<MeetingManagementProps> = ({ subsidiary, canEdit, employees, onSave, onDelete }) => {
    const { t } = useI18n();
    const queryClient = useQueryClient();
    const [isFormModalOpen, setIsFormModalOpen] = useState(false);
    const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
    const [viewingMeeting, setViewingMeeting] = useState<Meeting | null>(null);
    const [deletingMeeting, setDeletingMeeting] = useState<Meeting | null>(null);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [isExporting, setIsExporting] = useState(false);

    useEffect(() => {
        setPage(1);
    }, [search]);

    const { data: paginatedMeetings, isLoading } = useQuery({
        queryKey: ['meetings', subsidiary.id, 'paginated', page, search],
        queryFn: () => getMeetingsPaginated({ page, limit: MEETINGS_PAGE_SIZE, search: search || undefined }),
    });

    const meetings = paginatedMeetings?.data || [];
    const meta = paginatedMeetings?.meta;

    const formatDate = (isoString?: string | Date) => {
    if (!isoString) return '';
    const date = new Date(isoString);
    return date.toLocaleDateString(); // ou date.toISOString().split('T')[0] pour YYYY-MM-DD
};

const formatTime = (isoString?: string | Date) => {
    if (!isoString) return '';
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};


    const handleOpenAddModal = () => {
        setEditingMeeting(null);
        setIsFormModalOpen(true);
    };

    const handleOpenEditModal = (meeting: Meeting) => {
        setEditingMeeting(meeting);
        setIsFormModalOpen(true);
    };
    
    const handleOpenViewModal = (meeting: Meeting) => {
        setViewingMeeting(meeting);
    }
    
    const handleOpenDeleteModal = (meeting: Meeting) => {
        setDeletingMeeting(meeting);
    };

    const handleCloseModals = () => {
        setIsFormModalOpen(false);
        setViewingMeeting(null);
        setDeletingMeeting(null);
    };

    const handleSaveMeeting = (data: SaveMeetingDto) => {
        onSave(data);
        handleCloseModals();
    };
    
    const handleSaveMinutes = (meetingId: string, minutes: string) => {
        onSave({ id: meetingId, minutes });
    };

    const handleDeleteMeeting = () => {
        if (deletingMeeting) {
            onDelete(deletingMeeting.id);
            handleCloseModals();
        }
    };
    
    const getParticipantNames = (participants: any[] | undefined) => {
        if (!participants || participants.length === 0) return 'Aucun participant';
        return participants
            .map(p => {
                const employeeId = typeof p === 'string' ? p : p.employeeId;
                const employee = employees.find(e => e.id === employeeId);
                return employee ? `${employee.firstName} ${employee.lastName}` : 'Employé inconnu';
            })
            .join(', ');
    };

    const handlePrint = () => window.print();

    // L'export porte sur l'ensemble des réunions (pas seulement la page
    // affichée) — on va chercher la liste complète à la demande.
    const fetchAllForExport = async () => {
        const all = await getMeetings();
        return all;
    };

    const handleExportCsv = async () => {
        setIsExporting(true);
        try {
            const headers = [
                { key: 'title', label: t('secretariat.meetings.table.title') },
                { key: 'meetingDateTime', label: t('secretariat.meetings.table.date') },
                { key: 'meetingLocation', label: t('secretariat.meetings.table.location') },
                { key: 'participants', label: t('secretariat.meetings.table.participants') },
            ];
            const all = await fetchAllForExport();
            const data = all.map(m => ({
                ...m,
                meetingDateTime: `${formatDate(m.meetingDateTime)} - ${formatTime(m.meetingDateTime)}`,
                participants: getParticipantNames(m.participants),
            }));
            exportToCsv('liste_reunions', headers, data);
        } finally {
            setIsExporting(false);
        }
    };

    const handleExportPdf = async () => {
        setIsExporting(true);
        try {
            const headers = [
                { key: 'title', label: t('secretariat.meetings.table.title') },
                { key: 'meetingDateTime', label: t('secretariat.meetings.table.date') },
                { key: 'meetingLocation', label: t('secretariat.meetings.table.location') },
            ];
            const all = await fetchAllForExport();
            const data = all.map(m => ({
                ...m,
                meetingDateTime: `${formatDate(m.meetingDateTime)} - ${formatTime(m.meetingDateTime)}`,
            }));
            exportToPdf(t('secretariat.meetings.title'), headers, data, 'reunions');
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <div className="bg-white p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-base font-semibold text-slate-900">{t('secretariat.meetings.title')}</h3>
                <div className="flex items-center space-x-2 no-print">
                    {canEdit && (<button onClick={handleOpenAddModal} className="inline-flex items-center gap-2 h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors">
                        <IconPlus className="h-4 w-4" />
                        <span>{t('secretariat.meetings.add')}</span>
                    </button>)}
                    <button onClick={handlePrint} className="flex items-center space-x-2 px-3 py-2 bg-slate-200 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-300 transition-colors">
                        <IconPrint className="h-4 w-4" />
                        <span>{t('common.print')}</span>
                    </button>
                    <button onClick={handleExportCsv} disabled={isExporting} className="flex items-center space-x-2 px-3 py-2 bg-slate-200 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-300 transition-colors disabled:opacity-50">
                        <IconExport className="h-4 w-4" />
                        <span>{t('common.export')}</span>
                    </button>
                    <button onClick={handleExportPdf} disabled={isExporting} className="flex items-center space-x-2 px-3 py-2 bg-slate-200 text-slate-700 text-sm font-semibold rounded-md hover:bg-slate-300 transition-colors disabled:opacity-50">
                        <IconPdf className="h-4 w-4" />
                        <span>{t('common.exportPdf')}</span>
                    </button>
                </div>
            </div>
            <div className="mb-4 no-print">
                <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('common.search')}
                    className="w-full sm:w-72 px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#c6e911]"
                />
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left text-slate-700">
                    <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.meetings.table.title')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.meetings.table.date')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.meetings.table.location')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.meetings.table.participants')}</th>
                            <th scope="col" className="px-4 py-2.5 text-center no-print">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <TableSkeleton rows={MEETINGS_PAGE_SIZE} columns={5} />
                        ) : meetings.length === 0 ? (
                            <tr>
                                <td colSpan={5}>
                                    <EmptyState icon="document" title={t('secretariat.meetings.title')} description={t('secretariat.empty.meetings')} />
                                </td>
                            </tr>
                        ) : meetings.map((meeting) => (
                            <tr key={meeting.id} className="border-b border-[var(--border)] last:border-b-0 hover:bg-slate-50">
                                <td className="px-4 py-3 font-semibold">{meeting.title}</td>
                                <td className="px-4 py-3">{`${formatDate(meeting.meetingDateTime)} - ${formatTime(meeting.meetingDateTime)}`}</td>

                                <td className="px-4 py-3">{meeting.meetingLocation || '-'}</td>
                                <td className="px-4 py-3 max-w-sm truncate">{getParticipantNames(meeting.participants)}</td>
                                <td className="px-4 py-3 text-center space-x-1 no-print">
                                    <button onClick={() => handleOpenViewModal(meeting)} className="p-2 text-slate-500 hover:text-green-600 hover:bg-green-100 rounded-full transition-colors" aria-label={t('common.view')}>
                                        <IconEye className="h-5 w-5" />
                                    </button>
                                    {canEdit && meeting.pvStatus !== 'LOCKED' && (<button onClick={() => handleOpenEditModal(meeting)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-100 rounded-full transition-colors" aria-label={t('common.edit')}>
                                        <IconEdit className="h-5 w-5" />
                                    </button>)}
                                    {canEdit && meeting.pvStatus !== 'LOCKED' && (<button onClick={() => handleOpenDeleteModal(meeting)} className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-100 rounded-full transition-colors" aria-label={t('common.delete')}>
                                        <IconDelete className="h-5 w-5" />
                                    </button>)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {meta && <Pagination meta={meta} onPageChange={setPage} />}

            {canEdit && isFormModalOpen && (
                <MeetingFormModal 
                    isOpen={isFormModalOpen}
                    onClose={handleCloseModals}
                    onSave={handleSaveMeeting}
                    meeting={editingMeeting}
                    subsidiary={subsidiary}
                    employees={employees}
                />
            )}
            
            {viewingMeeting && (
                <MeetingDetailsModal
                    canEdit={canEdit}
                    isOpen={!!viewingMeeting}
                    onClose={handleCloseModals}
                    onSaveMinutes={handleSaveMinutes}
                    onMeetingUpdated={(updated) => {
                        setViewingMeeting(current => current?.id === updated.id ? { ...current, ...updated } : current);
                        void queryClient.invalidateQueries({ queryKey: ['meetings', subsidiary.id] });
                    }}
                    meeting={viewingMeeting}
                    employees={employees}
                />
            )}

            {canEdit && deletingMeeting && (
                <ConfirmationModal
                    isOpen={!!deletingMeeting}
                    onClose={handleCloseModals}
                    onConfirm={handleDeleteMeeting}
                    title={t('secretariat.meetings.modal.deleteTitle')}
                    message={t('configuration.modal.deleteConfirmMessage', { itemName: deletingMeeting.title })}
                />
            )}
        </div>
    );
};

export default MeetingManagement;