import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { CompanyDocument, DocumentCategory, DocumentConfidentiality, DocumentStatus } from '../../types';
import { useI18n } from '../../i18n';
import ErpSelect from '../ui/ErpSelect';

interface DocumentFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: FormData) => void;
    document: CompanyDocument | null;
}

const DocumentFormModal: React.FC<DocumentFormModalProps> = ({ isOpen, onClose, onSave, document }) => {
    const { t } = useI18n();
    const initialFormState = {
        documentName: '',
        category: DocumentCategory.OTHER,
        status: DocumentStatus.DRAFT,
        confidentiality: DocumentConfidentiality.SUBSIDIARY,
        changeNote: '',
    };
    
    const [formData, setFormData] = useState(initialFormState);
    const [file, setFile] = useState<File | null>(null);

    useEffect(() => {
        if (document) {
            setFormData({
                documentName: document.documentName,
                category: document.category,
                status: document.status,
                confidentiality: document.confidentiality ?? DocumentConfidentiality.SUBSIDIARY,
                changeNote: '',
            });
        } else {
            setFormData(initialFormState);
        }
        setFile(null);
    }, [document, isOpen]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement> | { target: { value: string; name?: string } }) => {
        const { name, value } = e.target;
        if (!name) return;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0]);
        }
    };
    
    const { subsidiary } = useAuth();

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.category || !formData.status) return;
        const data = new FormData();
        if (document?.id) {
            data.append('id', document.id);
        }
        data.append('documentName', formData.documentName);
        data.append('category', formData.category);
        data.append('status', formData.status);
        data.append('confidentiality', formData.confidentiality);
        if (formData.changeNote.trim()) data.append('changeNote', formData.changeNote.trim());
        if (file) data.append('file', file);
        if (subsidiary?.id) {
            data.append('subsidiaryId', subsidiary.id);
        } else {
            console.warn("⚠️ Aucun subsidiary trouvé dans le contexte Auth !");
        }
        onSave(data);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4" onClick={onClose}>
            <div className="bg-white rounded-lg shadow-xl w-full max-w-lg" onClick={e => e.stopPropagation()}>
                <form onSubmit={handleSubmit}>
                    <div className="p-6">
                        <h3 className="text-lg font-bold text-slate-900">
                            {document ? t('secretariat.documents.modal.editTitle') : t('secretariat.documents.modal.addTitle')}
                        </h3>
                        <div className="mt-4 space-y-4">
                            <div>
                                <label htmlFor="documentName" className="block text-sm font-medium text-slate-700">{t('secretariat.documents.table.name')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                <input type="text" name="documentName" id="documentName" value={formData.documentName} onChange={handleChange} required className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm" />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-slate-700">{t('secretariat.documents.table.category')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                    <ErpSelect<DocumentCategory>
                                        value={formData.category}
                                        onChange={(val) => setFormData(prev => ({ ...prev, category: val }))}
                                        ariaLabel={t('secretariat.documents.table.category')}
                                        required
                                        className="mt-1 w-full"
                                        options={Object.values(DocumentCategory).map(cat => ({
                                            value: cat,
                                            label: t(`secretariat.documents.categories.${cat}`),
                                        }))}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700">{t('secretariat.documents.table.status')} <span className="text-red-600 ml-1" aria-hidden="true">*</span></label>
                                    <ErpSelect<DocumentStatus>
                                        value={formData.status}
                                        onChange={(val) => setFormData(prev => ({ ...prev, status: val }))}
                                        ariaLabel={t('secretariat.documents.table.status')}
                                        required
                                        className="mt-1 w-full"
                                        options={Object.values(DocumentStatus).map(s => ({
                                            value: s,
                                            label: t(`secretariat.documents.statuses.${s}`),
                                        }))}
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-slate-700">{t('secretariat.documents.confidentiality')}</label>
                                    <ErpSelect<DocumentConfidentiality>
                                        value={formData.confidentiality}
                                        onChange={(val) => setFormData(prev => ({ ...prev, confidentiality: val }))}
                                        ariaLabel={t('secretariat.documents.confidentiality')}
                                        className="mt-1 w-full"
                                        options={Object.values(DocumentConfidentiality).map(c => ({
                                            value: c,
                                            label: t(`secretariat.documents.confidentialities.${c}`),
                                        }))}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="changeNote" className="block text-sm font-medium text-slate-700">{t('secretariat.documents.changeNote')}</label>
                                    <input
                                        type="text"
                                        name="changeNote"
                                        id="changeNote"
                                        value={formData.changeNote}
                                        onChange={handleChange}
                                        placeholder="v1 / révision..."
                                        className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm"
                                    />
                                </div>
                            </div>
                             <div>
                                <label className="block text-sm font-medium text-slate-700">{t('configuration.form.document')}</label>
                                <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-slate-300 border-dashed rounded-md">
                                    <div className="space-y-1 text-center">
                                        <svg className="mx-auto h-12 w-12 text-slate-400" stroke="currentColor" fill="none" viewBox="0 0 48 48" aria-hidden="true">
                                            <path d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                        <div className="flex text-sm text-slate-600">
                                            <label htmlFor="file-upload" className="relative cursor-pointer bg-white rounded-md font-medium text-[#c6e911] hover:text-[#adc40f] focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-[#c6e911]">
                                                <span>{t('configuration.form.uploadFile')}</span>
                                                <input id="file-upload" name="file-upload" type="file" className="sr-only" onChange={handleFileChange} />
                                            </label>
                                        </div>
                                        {file ? <p className="text-xs text-slate-500">{file.name}</p> : (document?.fileUrl && <p className="text-xs text-slate-500">{document.fileUrl.split('/').pop()}</p>)}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="px-6 py-4 bg-slate-50 flex justify-end space-x-3 rounded-b-lg">
                        <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition-colors">{t('common.cancel')}</button>
                        <button type="submit" className="h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors">{t('common.save')}</button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default DocumentFormModal;