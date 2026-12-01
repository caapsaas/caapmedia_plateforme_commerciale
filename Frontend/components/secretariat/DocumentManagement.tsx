import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Subsidiary, CompanyDocument, DocumentStatus } from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import IconDownload from '../icons/IconDownload';
import DocumentFormModal from './DocumentFormModal';
import ConfirmationModal from '../common/ConfirmationModal';
import { exportToCsv } from '../../utils/csvExporter';
import { exportToPdf } from '../../utils/pdfExporter';
import IconPrint from '../icons/IconPrint';
import IconExport from '../icons/IconExport';
import IconPdf from '../icons/IconPdf';
import EmptyState from '../ui/EmptyState';
import TableSkeleton from '../ui/TableSkeleton';
import Pagination from '../common/Pagination';
import { downloadPrivateDocument } from '../../services/privateDocuments';
import { getCompanyDocuments, getCompanyDocumentsPaginated } from '../../services/apisecretariat/apiSecretariat';

const DOCUMENTS_PAGE_SIZE = 10;

interface DocumentManagementProps {
    subsidiary: Subsidiary;
    canEdit: boolean;
    onSave: (data: FormData) => void;
    onDelete: (id: string) => void;
}

const DocumentManagement: React.FC<DocumentManagementProps> = ({ subsidiary, canEdit, onSave, onDelete }) => {
    const { t } = useI18n();
    const toast = useToast();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingDocument, setEditingDocument] = useState<CompanyDocument | null>(null);
    const [deletingDocument, setDeletingDocument] = useState<CompanyDocument | null>(null);
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [isExporting, setIsExporting] = useState(false);

    useEffect(() => {
        setPage(1);
    }, [search]);

    const { data: paginatedDocuments, isLoading } = useQuery({
        queryKey: ['companyDocuments', subsidiary.id, 'paginated', page, search],
        queryFn: () => getCompanyDocumentsPaginated({ page, limit: DOCUMENTS_PAGE_SIZE, search: search || undefined }),
    });

    const documents = paginatedDocuments?.data || [];
    const meta = paginatedDocuments?.meta;

    const handleOpenAddModal = () => {
        setEditingDocument(null);
        setIsModalOpen(true);
    };

    const handleOpenEditModal = (doc: CompanyDocument) => {
        setEditingDocument(doc);
        setIsModalOpen(true);
    };

    const handleOpenDeleteModal = (doc: CompanyDocument) => {
        setDeletingDocument(doc);
    };

    const handleCloseModals = () => {
        setIsModalOpen(false);
        setDeletingDocument(null);
    };

    const handleSaveDocument = (data: FormData) => {
        try {
            onSave(data);
            const action = editingDocument ? 'modifié' : 'ajouté';
            toast.success('Document enregistré!', `Le document a été ${action} avec succès.`);
            handleCloseModals();
        } catch (error) {
            toast.error('Erreur de sauvegarde', 'Une erreur est survenue lors de la sauvegarde du document.');
        }
    };

    const handleDeleteDocument = () => {
        try {
            if (deletingDocument) {
                onDelete(deletingDocument.id);
                toast.success('Document supprimé!', 'Le document a été supprimé avec succès.');
                handleCloseModals();
            }
        } catch (error) {
            toast.error('Erreur de suppression', 'Une erreur est survenue lors de la suppression du document.');
        }
    };

    const getStatusClass = (status: DocumentStatus) => {
        switch (status) {
            case DocumentStatus.DRAFT: return 'bg-yellow-100 text-yellow-800';
            case DocumentStatus.FINAL: return 'bg-green-100 text-green-800';
            case DocumentStatus.ARCHIVED: return 'bg-slate-100 text-slate-800';
            default: return 'bg-gray-100 text-gray-800';
        }
    };
    
    const handlePrint = () => {
        window.print();
        toast.info('Impression lancée', 'La page est en cours d\'impression.');
    };

    const formatDate = (dateStr?: string | Date) => {
        if (!dateStr) return '';
        const date = new Date(dateStr);
        return date.toLocaleDateString();
    };

    const buildExportHeaders = () => [
        { key: 'documentName', label: t('secretariat.documents.table.name') },
        { key: 'category', label: t('secretariat.documents.table.category') },
        { key: 'createdAt', label: t('secretariat.documents.table.uploadDate') },
        { key: 'status', label: t('secretariat.documents.table.status') },
    ];

    // L'export porte sur l'ensemble des documents (pas seulement la page
    // affichée) — on va chercher la liste complète à la demande.
    const fetchAllForExport = async () => {
        const all = await getCompanyDocuments();
        return all.map(d => ({
            ...d,
            category: t(`secretariat.documents.categories.${d.category}`),
            status: t(`secretariat.documents.statuses.${d.status}`),
        }));
    };

    const handleExportCsv = async () => {
        setIsExporting(true);
        try {
            const data = await fetchAllForExport();
            exportToCsv('liste_documents', buildExportHeaders(), data);
            toast.success('Export CSV réussi!', 'Les données ont été exportées au format CSV.');
        } catch (error) {
            toast.error('Erreur d\'export', 'Une erreur est survenue lors de l\'export CSV.');
        } finally {
            setIsExporting(false);
        }
    };

    const handleExportPdf = async () => {
        setIsExporting(true);
        try {
            const data = await fetchAllForExport();
            exportToPdf(t('secretariat.documents.title'), buildExportHeaders(), data, 'documents');
            toast.success('Export PDF réussi!', 'Les données ont été exportées au format PDF.');
        } catch (error) {
            toast.error('Erreur d\'export', 'Une erreur est survenue lors de l\'export PDF.');
        } finally {
            setIsExporting(false);
        }
    };

    const handleDownloadDocument = async (doc: CompanyDocument) => {
        try {
            const extension = doc.fileUrl.split('.').pop();
            const name = extension && !doc.documentName.endsWith(`.${extension}`)
                ? `${doc.documentName}.${extension}` : doc.documentName;
            await downloadPrivateDocument(doc.fileUrl, name);
        } catch {
            toast.error(t('common.error'), t('secretariat.documents.downloadError'));
        }
    };

    return (
        <div className="bg-white p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-base font-semibold text-slate-900">{t('secretariat.documents.title')}</h3>
                <div className="flex items-center space-x-2 no-print">
                    {canEdit && (<button onClick={handleOpenAddModal} className="inline-flex items-center gap-2 h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors">
                        <IconPlus className="h-4 w-4" />
                        <span>{t('secretariat.documents.add')}</span>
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
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.table.name')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.table.category')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.table.uploadDate')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.table.status')}</th>
                            <th scope="col" className="px-4 py-2.5 text-center no-print">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <TableSkeleton rows={DOCUMENTS_PAGE_SIZE} columns={5} />
                        ) : documents.length === 0 ? (
                            <tr>
                                <td colSpan={5}>
                                    <EmptyState icon="document" title={t('secretariat.documents.title')} description={t('common.notAvailable')} />
                                </td>
                            </tr>
                        ) : documents.map((doc) => (
                            <tr key={doc.id} className="border-b border-[var(--border)] last:border-b-0 hover:bg-slate-50">
                                <td className="px-4 py-3 font-semibold">{doc.documentName}</td>
                                <td className="px-4 py-3">{t(`secretariat.documents.categories.${doc.category}`)}</td>
                                <td className="px-4 py-3">{formatDate(doc.createdAt)}</td>
                                <td className="px-4 py-3">
                                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getStatusClass(doc.status)}`}>
                                        {t(`secretariat.documents.statuses.${doc.status}`)}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-center space-x-1 no-print">
                                    <button onClick={() => handleDownloadDocument(doc)} className="p-2 text-slate-500 hover:text-sky-600 hover:bg-sky-100 rounded-full transition-colors" aria-label={t('hr.absences.table.download')}>
                                        <IconDownload className="h-5 w-5" />
                                    </button>
                                    {canEdit && (<button onClick={() => handleOpenEditModal(doc)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-100 rounded-full transition-colors" aria-label={t('common.edit')}>
                                        <IconEdit className="h-5 w-5" />
                                    </button>)}
                                    {canEdit && (<button onClick={() => handleOpenDeleteModal(doc)} className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-100 rounded-full transition-colors" aria-label={t('common.delete')}>
                                        <IconDelete className="h-5 w-5" />
                                    </button>)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {meta && <Pagination meta={meta} onPageChange={setPage} />}

            {canEdit && isModalOpen && (
                <DocumentFormModal
                    isOpen={isModalOpen}
                    onClose={handleCloseModals}
                    onSave={handleSaveDocument}
                    document={editingDocument}
                />
            )}

            {canEdit && deletingDocument && (
                <ConfirmationModal
                    isOpen={!!deletingDocument}
                    onClose={handleCloseModals}
                    onConfirm={handleDeleteDocument}
                    title={t('secretariat.documents.modal.deleteTitle')}
                    message={t('configuration.modal.deleteConfirmMessage', { itemName: deletingDocument.documentName })}
                />
            )}
        </div>
    );
};

export default DocumentManagement;