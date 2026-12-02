import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, History, Lock, Upload } from 'lucide-react';
import { Subsidiary, CompanyDocument, CompanyDocumentVersion, DocumentConfidentiality, DocumentStatus } from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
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
import {
    addDocumentVersion,
    archiveCompanyDocument,
    getCompanyDocuments,
    getCompanyDocumentsPaginated,
    getDocumentVersions,
    getVaultDocuments,
} from '../../services/apisecretariat/apiSecretariat';
import { Badge, BadgeVariant, Button } from '../ui';
import { getApiErrorMessage } from '../../utils/apiError';

const DOCUMENTS_PAGE_SIZE = 10;

const CONFIDENTIALITY_VARIANT: Record<DocumentConfidentiality, BadgeVariant> = {
    [DocumentConfidentiality.SUBSIDIARY]: 'neutral',
    [DocumentConfidentiality.DIRECTION]: 'warning',
    [DocumentConfidentiality.HR]: 'danger',
};

interface DocumentManagementProps {
    subsidiary: Subsidiary;
    canEdit: boolean;
    onSave: (data: FormData) => void;
}

const isArchived = (doc: CompanyDocument) =>
    doc.status === DocumentStatus.ARCHIVED || doc.isActive === false;

const DocumentManagement: React.FC<DocumentManagementProps> = ({ subsidiary, canEdit, onSave }) => {
    const { t } = useI18n();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [viewMode, setViewMode] = useState<'all' | 'vault'>('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingDocument, setEditingDocument] = useState<CompanyDocument | null>(null);
    const [deletingDocument, setDeletingDocument] = useState<CompanyDocument | null>(null);
    const [versionsDoc, setVersionsDoc] = useState<CompanyDocument | null>(null);
    const [versionFile, setVersionFile] = useState<File | null>(null);
    const [versionNote, setVersionNote] = useState('');
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState('');
    const [isExporting, setIsExporting] = useState(false);

    useEffect(() => {
        setPage(1);
    }, [search, viewMode]);

    const { data: paginatedDocuments, isLoading: isLoadingAll } = useQuery({
        queryKey: ['companyDocuments', subsidiary.id, 'paginated', page, search],
        queryFn: () => getCompanyDocumentsPaginated({ page, limit: DOCUMENTS_PAGE_SIZE, search: search || undefined }),
        enabled: viewMode === 'all',
    });

    const { data: vaultDocuments, isLoading: isLoadingVault } = useQuery({
        queryKey: ['companyDocuments', subsidiary.id, 'vault', page, search],
        queryFn: () => getVaultDocuments({ page, limit: DOCUMENTS_PAGE_SIZE, documentName: search || undefined }),
        enabled: viewMode === 'vault',
    });

    const { data: versions = [], isLoading: isLoadingVersions } = useQuery<CompanyDocumentVersion[]>({
        queryKey: ['documentVersions', versionsDoc?.id],
        queryFn: () => getDocumentVersions(versionsDoc!.id),
        enabled: !!versionsDoc,
    });

    const { mutate: uploadNewVersion, isPending: isUploadingVersion } = useMutation({
        mutationFn: () => addDocumentVersion(versionsDoc!.id, versionFile!, versionNote),
        onSuccess: () => {
            setVersionFile(null);
            setVersionNote('');
            void queryClient.invalidateQueries({ queryKey: ['documentVersions', versionsDoc?.id] });
            void queryClient.invalidateQueries({ queryKey: ['companyDocuments'] });
            toast.success(t('workshop.saved'));
        },
        onError: (err) => toast.error(getApiErrorMessage(err, t('workshop.error'))),
    });

    const { mutate: archiveDoc } = useMutation({
        mutationFn: archiveCompanyDocument,
        onSuccess: () => {
            setDeletingDocument(null);
            void queryClient.invalidateQueries({ queryKey: ['companyDocuments'] });
            toast.success(t('secretariat.documents.archived'));
        },
        onError: (err) => toast.error(getApiErrorMessage(err, t('workshop.error'))),
    });

    const isLoading = viewMode === 'all' ? isLoadingAll : isLoadingVault;
    const current = viewMode === 'all' ? paginatedDocuments : vaultDocuments;
    const documents = current?.data ?? [];
    const meta = current?.meta;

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
        onSave(data);
        handleCloseModals();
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
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 no-print">
                <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('common.search')}
                    className="w-full sm:w-72 px-3 py-2 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#c6e911]"
                />
                <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
                    <button
                        type="button"
                        onClick={() => setViewMode('all')}
                        className={`rounded px-3 py-1.5 transition-colors ${viewMode === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}
                    >
                        {t('secretariat.documents.default')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setViewMode('vault')}
                        className={`inline-flex items-center gap-1 rounded px-3 py-1.5 transition-colors ${viewMode === 'vault' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'}`}
                    >
                        <Lock className="h-3 w-3" />
                        {t('secretariat.documents.vaultTab')}
                    </button>
                </div>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left text-slate-700">
                    <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.table.name')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.table.category')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.confidentiality')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.table.uploadDate')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('secretariat.documents.table.status')}</th>
                            <th scope="col" className="px-4 py-2.5 text-center no-print">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <TableSkeleton rows={DOCUMENTS_PAGE_SIZE} columns={6} />
                        ) : documents.length === 0 ? (
                            <tr>
                                <td colSpan={6}>
                                    <EmptyState icon="document" title={t('secretariat.documents.title')} description={t(viewMode === 'vault' ? 'secretariat.empty.vault' : 'secretariat.empty.documents')} />
                                </td>
                            </tr>
                        ) : documents.map((doc) => {
                            const conf = doc.confidentiality ?? DocumentConfidentiality.SUBSIDIARY;
                            const readOnly = !canEdit || isArchived(doc);
                            return (
                            <tr key={doc.id} className="border-b border-[var(--border)] last:border-b-0 hover:bg-slate-50">
                                <td className="px-4 py-3 font-semibold">
                                    <span>{doc.documentName}</span>
                                    <span className="ml-2 inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-600">
                                        v{doc.currentVersion ?? 1}
                                    </span>
                                </td>
                                <td className="px-4 py-3">{t(`secretariat.documents.categories.${doc.category}`)}</td>
                                <td className="px-4 py-3">
                                    <Badge variant={CONFIDENTIALITY_VARIANT[conf]} size="sm">
                                        {t(`secretariat.documents.confidentialities.${conf}`)}
                                    </Badge>
                                </td>
                                <td className="px-4 py-3">{formatDate(doc.createdAt)}</td>
                                <td className="px-4 py-3">
                                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getStatusClass(doc.status)}`}>
                                        {t(`secretariat.documents.statuses.${doc.status}`)}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-center space-x-1 no-print whitespace-nowrap">
                                    <button onClick={() => handleDownloadDocument(doc)} className="p-2 text-slate-500 hover:text-sky-600 hover:bg-sky-100 rounded-full transition-colors" aria-label={t('hr.absences.table.download')}>
                                        <IconDownload className="h-5 w-5" />
                                    </button>
                                    <button onClick={() => setVersionsDoc(doc)} className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-full transition-colors" title={t('secretariat.documents.versions')} aria-label={t('secretariat.documents.versions')}>
                                        <History className="h-4 w-4" />
                                    </button>
                                    {!readOnly && (<button onClick={() => handleOpenEditModal(doc)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-100 rounded-full transition-colors" aria-label={t('common.edit')}>
                                        <IconEdit className="h-5 w-5" />
                                    </button>)}
                                    {!readOnly && (
                                        <button onClick={() => handleOpenDeleteModal(doc)} className="p-2 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-full transition-colors" title={t('secretariat.documents.archive')} aria-label={t('secretariat.documents.archive')}>
                                            <Archive className="h-4 w-4" />
                                        </button>
                                    )}
                                    {isArchived(doc) && (
                                        <span className="text-[11px] text-slate-500">{t('secretariat.documents.archivedHint')}</span>
                                    )}
                                </td>
                            </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {meta && <Pagination meta={meta} onPageChange={setPage} />}

            {versionsDoc && (
                <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={() => setVersionsDoc(null)}>
                    <div className="bg-white rounded-lg shadow-xl w-full max-w-xl max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
                        <div className="p-5 border-b flex items-center justify-between">
                            <div>
                                <h4 className="text-base font-bold text-slate-900">{t('secretariat.documents.versions')}</h4>
                                <p className="text-xs text-slate-500">{versionsDoc.documentName}</p>
                            </div>
                            <button type="button" onClick={() => setVersionsDoc(null)} className="text-sm text-slate-500 hover:text-slate-800">{t('common.close')}</button>
                        </div>
                        <div className="p-5 space-y-4 overflow-y-auto">
                            {canEdit && !isArchived(versionsDoc) && (
                                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                                    <p className="text-xs font-semibold text-slate-700">{t('secretariat.documents.addVersion')}</p>
                                    <input
                                        type="file"
                                        accept=".pdf,.doc,.docx,.xlsx,.xls,.jpg,.png,.txt"
                                        onChange={(e) => setVersionFile(e.target.files?.[0] ?? null)}
                                        className="block w-full text-xs"
                                    />
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            value={versionNote}
                                            onChange={(e) => setVersionNote(e.target.value)}
                                            placeholder={t('secretariat.documents.changeNote')}
                                            className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                        />
                                        <Button
                                            size="sm"
                                            disabled={!versionFile || isUploadingVersion}
                                            onClick={() => uploadNewVersion()}
                                        >
                                            <Upload className="h-3.5 w-3.5" />
                                            {t('secretariat.documents.addVersion')}
                                        </Button>
                                    </div>
                                </div>
                            )}

                            {isLoadingVersions ? (
                                <div className="h-20 rounded bg-slate-100 animate-pulse" />
                            ) : versions.length === 0 ? (
                                <p className="text-xs text-slate-400">{t('secretariat.empty.versions')}</p>
                            ) : (
                                <ul className="divide-y divide-slate-100">
                                    {versions.map((v) => (
                                        <li key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                                            <div>
                                                <div className="font-semibold text-slate-800">
                                                    v{v.versionNumber} · {v.fileName}
                                                </div>
                                                <div className="text-slate-500">
                                                    {formatDate(v.createdAt)}
                                                    {v.uploader ? ` · ${v.uploader.userName}` : ''}
                                                    {v.changeNote ? ` — ${v.changeNote}` : ''}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => void downloadPrivateDocument(v.fileUrl, v.fileName)}
                                                className="text-indigo-600 hover:underline font-medium shrink-0"
                                            >
                                                {t('hr.absences.table.download')}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </div>
            )}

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
                    onConfirm={() => archiveDoc(deletingDocument.id)}
                    title={t('secretariat.documents.archive')}
                    message={t('secretariat.documents.archiveConfirm', { name: deletingDocument.documentName })}
                />
            )}
        </div>
    );
};

export default DocumentManagement;