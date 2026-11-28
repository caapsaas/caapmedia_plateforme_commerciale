import Pagination from '../components/common/Pagination';
import { useClientPagination } from '../hooks/useClientPagination';
import React, { useState } from 'react';
import { Contact, Subsidiary } from '../types';
import IconPlus from '../components/icons/IconPlus';
import IconEdit from '../components/icons/IconEdit';
import IconDelete from '../components/icons/IconDelete';
import { useI18n } from '../i18n';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import ClientFormModal from '../components/configuration/ClientFormModal';
import ConfirmationModal from '../components/common/ConfirmationModal';
import { exportToCsv } from '../utils/csvExporter';
import { exportToPdf } from '../utils/pdfExporter';
import IconPrint from '../components/icons/IconPrint';
import IconExport from '../components/icons/IconExport';
import IconPdf from '../components/icons/IconPdf';
import { getContacts, saveContact, deleteContact } from '../services/apiCrm/apiCrm';
import { useAuth } from '../context/AuthContext';
import TableSkeleton from '../components/ui/TableSkeleton';
import EmptyState from '../components/ui/EmptyState';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';
import { EntityCell, PageHeader } from '../components/ui';
import CustomerDossierPanel from '../components/crm/CustomerDossierPanel';

const Clients: React.FC = () => {
    const { t } = useI18n();
    const { subsidiary } = useAuth();
    const queryClient = useQueryClient();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingContact, setEditingContact] = useState<Contact | null>(null);
    const [deletingContact, setDeletingContact] = useState<Contact | null>(null);
    const [dossierContact, setDossierContact] = useState<Contact | null>(null);

    const queryKey = ['contacts', subsidiary?.id];

    // --- Data Fetching ---
    const { data: contacts = [], isLoading } = useQuery({
        queryKey: queryKey,
        queryFn: () => getContacts(subsidiary!.id) // L'appel ici est correct
    });

    // --- Mutations ---
    const { mutate: saveMutation } = useMutation<Contact, Error, Omit<Contact, 'id'> & { id?: string }>({ 
        mutationFn: saveContact, 
        onSuccess: () => queryClient.invalidateQueries({ queryKey }) 
    });
    const { mutate: deleteMutation } = useMutation({ mutationFn: deleteContact, onSuccess: () => queryClient.invalidateQueries({ queryKey }) });

    const handleOpenAddModal = () => {
        setEditingContact(null);
        setIsModalOpen(true);
    };

    const handleOpenEditModal = (contact: Contact) => {
        setEditingContact(contact);
        setIsModalOpen(true);
    };

    const handleOpenDeleteModal = (contact: Contact) => {
        setDeletingContact(contact);
    };

    const handleCloseModals = () => {
        setIsModalOpen(false);
        setDeletingContact(null);
        setEditingContact(null);
    };

    const handleSaveContact = (contactData: Omit<Contact, 'id' | 'subsidiaryId'> & { id?: string }) => {
        saveMutation({ ...contactData, subsidiaryId: subsidiary!.id });
        handleCloseModals();
    };

    const handleDeleteContact = () => {
        if (deletingContact) {
            deleteMutation(deletingContact.id);
            handleCloseModals();
        }
    };

    if (!subsidiary) {
        return <CrmListSkeleton columns={7} />;
    }

    const handlePrint = () => window.print();

    const handleExport = () => {
        const headers = [
            { key: 'id', label: t('clients.customerId') },
            { key: 'name', label: t('clients.name') },
            { key: 'company', label: t('clients.company') },
            { key: 'email', label: t('clients.email') },
            { key: 'phone', label: t('clients.phone') },
            { key: 'since', label: t('clients.customerSince') },
        ];
        exportToCsv('liste_clients', headers, contacts);
    };

    const handleExportPdf = () => {
        const headers = [
            { key: 'name', label: t('clients.name') },
            { key: 'company', label: t('clients.company') },
            { key: 'email', label: t('clients.email') },
            { key: 'phone', label: t('clients.phone') },
        ];
        exportToPdf(t('clients.listTitle'), headers, contacts, 'clients');
    };

    const { pageItems, meta, setPage } = useClientPagination(contacts);

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[
                    { label: 'Commerce & Clients', to: '/dashboard/crm' },
                    { label: t('clients.title') },
                ]}
                title={dossierContact ? dossierContact.contactName : t('clients.title')}
                subtitle={dossierContact ? (dossierContact.company || 'Dossier client 360°') : 'Répertoire des clients — cliquez sur une fiche pour consulter son dossier.'}
            />
            {dossierContact ? (
                <CustomerDossierPanel
                    contact={dossierContact}
                    onClose={() => setDossierContact(null)}
                    onEdit={(c) => handleOpenEditModal(c)}
                />
            ) : (
            <div className="bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                    <h3 className="text-[13px] font-semibold text-slate-900">{t('clients.listTitle')}</h3>
                    <div className="flex flex-wrap items-center gap-2 no-print">
                        <button onClick={handleOpenAddModal} className="h-9 flex items-center space-x-2 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#adc40f] transition-colors cursor-pointer">
                            <IconPlus className="h-4 w-4" />
                            <span>{t('clients.addCustomer')}</span>
                        </button>
                        <button onClick={handlePrint} className="h-9 flex items-center space-x-1.5 px-3 bg-slate-100 border border-[var(--border)] text-slate-700 text-xs font-medium rounded-[var(--radius-sm)] hover:bg-slate-200 transition-colors cursor-pointer">
                            <IconPrint className="h-3.5 w-3.5" />
                            <span>{t('common.print')}</span>
                        </button>
                        <button onClick={handleExport} className="h-9 flex items-center space-x-1.5 px-3 bg-slate-100 border border-[var(--border)] text-slate-700 text-xs font-medium rounded-[var(--radius-sm)] hover:bg-slate-200 transition-colors cursor-pointer">
                            <IconExport className="h-3.5 w-3.5" />
                            <span>{t('common.export')}</span>
                        </button>
                         <button onClick={handleExportPdf} className="h-9 flex items-center space-x-1.5 px-3 bg-slate-100 border border-[var(--border)] text-slate-700 text-xs font-medium rounded-[var(--radius-sm)] hover:bg-slate-200 transition-colors cursor-pointer">
                            <IconPdf className="h-3.5 w-3.5" />
                            <span>{t('common.exportPdf')}</span>
                        </button>
                    </div>
                </div>
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
                    <table className="w-full text-xs text-left text-slate-600">
                        <thead className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide bg-slate-50/90 border-b border-[var(--border)]">
                            <tr>
                                <th scope="col" className="px-4 py-2.5">{t('clients.customerId')}</th>
                                <th scope="col" className="px-4 py-2.5">{t('clients.name')}</th>
                                <th scope="col" className="px-4 py-2.5">{t('clients.email')}</th>
                                <th scope="col" className="px-4 py-2.5">{t('clients.phone')}</th>
                                <th scope="col" className="px-4 py-2.5">{t('clients.customerSince')}</th>
                                <th scope="col" className="px-4 py-2.5 text-center no-print">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                            {isLoading ? (
                                <TableSkeleton rows={7} columns={6} />
                            ) : contacts.length === 0 ? (
                                <tr>
                                    <td colSpan={6}>
                                        <EmptyState icon="inbox" title="Aucun client enregistré" />
                                    </td>
                                </tr>
                            ) : pageItems.map((contact) => (
                                <tr
                                    key={contact.id}
                                    onClick={() => setDossierContact(contact)}
                                    className="bg-white hover:bg-slate-50/70 transition-colors cursor-pointer"
                                >
                                    <th scope="row" className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">{contact.id.slice(0, 8)}</th>
                                    <td className="px-4 py-3">
                                        <EntityCell name={contact.contactName} subtitle={contact.company || 'Particulier'} size="sm" />
                                    </td>
                                    <td className="px-4 py-3">{contact.email || '—'}</td>
                                    <td className="px-4 py-3">{contact.phone || '—'}</td>
                                    <td className="px-4 py-3 tabular-nums">{contact.since ? new Date(contact.since).toLocaleDateString('fr-FR') : '—'}</td>
                                    <td className="px-4 py-3 text-center space-x-2 no-print" onClick={(e) => e.stopPropagation()}>
                                        <button onClick={() => handleOpenEditModal(contact)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-100 rounded-full transition-colors cursor-pointer" aria-label={t('common.edit')}>
                                            <IconEdit className="h-5 w-5" />
                                        </button>
                                         <button onClick={() => handleOpenDeleteModal(contact)} className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-100 rounded-full transition-colors cursor-pointer" aria-label={t('common.delete')}>
                                            <IconDelete className="h-5 w-5" />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <Pagination meta={meta} onPageChange={setPage} />
                </div>
            </div>
            )}

            {isModalOpen && (
                <ClientFormModal
                    isOpen={isModalOpen}
                    onClose={handleCloseModals}
                    onSave={handleSaveContact}
                    client={editingContact}
                />
            )}
            {deletingContact && (
                <ConfirmationModal
                    isOpen={!!deletingContact}
                    onClose={handleCloseModals}
                    onConfirm={handleDeleteContact}
                    title={t('configuration.modal.deleteClientTitle')}
                    message={t('configuration.modal.deleteConfirmMessage', { itemName: deletingContact.contactName })}
                />
            )}
        </div>
    );
};

export default Clients;