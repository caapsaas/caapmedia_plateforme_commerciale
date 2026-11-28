import { isSuperAdmin } from '../../utils/isSuperAdmin';
import React, { useState } from 'react';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import { Contact } from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import ClientFormModal from './ClientFormModal';
import ConfirmationModal from '../common/ConfirmationModal';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { getContacts, saveContact, deleteContact } from '../../services/apiCrm/apiCrm';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import CrmListSkeleton from '../ui/CrmListSkeleton';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import CustomerDossierPanel from '../crm/CustomerDossierPanel';
import { EntityCell } from '../ui';
import { Search } from 'lucide-react';


const ClientManagement: React.FC = () => {
    const { t } = useI18n();
    const toast = useToast();
    const { subsidiary, user } = useAuth();
    const readOnly = isSuperAdmin(user);
    const queryClient = useQueryClient();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingContact, setEditingContact] = useState<Contact | null>(null);
    const [deletingContact, setDeletingContact] = useState<Contact | null>(null);
    const [dossierContact, setDossierContact] = useState<Contact | null>(null);
    const [search, setSearch] = useState('');

    // --- Data Fetching & Mutations ---
    const { data: contacts = [], isLoading, isError } = useQuery<Contact[]>({
        queryKey: ['contacts', subsidiary?.id],
        queryFn: () => getContacts(subsidiary!.id),
        enabled: !!subsidiary,
    });
    const filteredContacts = contacts.filter((contact) =>
        [contact.contactName, contact.company, contact.email, contact.phone, contact.id]
            .some((value) => value?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())),
    );
    const { pageItems: pageContacts, meta: contactsMeta, setPage } = useClientPagination(filteredContacts);

    const { mutate: onSave } = useMutation<Contact, Error, Omit<Contact, 'id'> & { id?: string }>({ 
        mutationFn: saveContact, 
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ['contacts', subsidiary?.id] });
            const action = variables.id ? 'modifié' : 'ajouté';
            toast.success('Client sauvegardé!', `Le client a été ${action} avec succès.`);
            handleCloseModals();
        },
        onError: () => {
            toast.error('Erreur de sauvegarde', 'Une erreur est survenue lors de la sauvegarde du client.');
        }
    });
    const { mutate: onDelete } = useMutation<void, Error, string>({ 
        mutationFn: deleteContact, 
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['contacts', subsidiary?.id] });
            toast.success('Client supprimé!', 'Le client a été supprimé avec succès.');
            handleCloseModals();
        },
        onError: () => {
            toast.error('Erreur de suppression', 'Une erreur est survenue lors de la suppression du client.');
        }
    });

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
        onSave({ ...contactData, subsidiaryId: subsidiary!.id });
    };

    const handleDeleteContact = () => {
        if (deletingContact) {
            onDelete(deletingContact.id);
        }
    };

    if (!subsidiary) return <CrmListSkeleton columns={6} />;

    if (isError) {
        return <div className="p-6 text-center text-red-500">Erreur lors du chargement des clients.</div>;
    }

    return (
        <div className="space-y-5">
            {dossierContact ? (
                <CustomerDossierPanel
                    contact={dossierContact}
                    onClose={() => setDossierContact(null)}
                    onEdit={readOnly ? undefined : handleOpenEditModal}
                />
            ) : (
        <div className="bg-white p-5 sm:p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('common.search')} aria-label={t('common.search')} className="w-full h-9 pl-8 pr-3 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-slate-50/60 focus:bg-white text-xs" />
                </div>
                {!readOnly && (
                    <button onClick={handleOpenAddModal} className="h-9 flex items-center gap-1.5 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors cursor-pointer">
                        <IconPlus className="h-4 w-4" />
                        <span>{t('configuration.addClient')}</span>
                    </button>
                )}
            </div>
            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
                <table className="w-full text-xs text-left text-slate-600">
                    <thead className="text-[11px] text-slate-500 uppercase bg-slate-50/90 border-b border-[var(--border)]">
                        <tr>
                            <th scope="col" className="px-4 py-2.5 font-semibold">{t('configuration.name')}</th>
                            <th scope="col" className="px-4 py-2.5 font-semibold">{t('configuration.company')}</th>
                            <th scope="col" className="px-4 py-2.5 font-semibold">{t('configuration.email')}</th>
                            <th scope="col" className="px-4 py-2.5 font-semibold">{t('configuration.phone')}</th>
                            <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                        {isLoading ? (
                            <TableSkeleton rows={6} columns={5} />
                        ) : filteredContacts.length === 0 ? (
                            <tr>
                                <td colSpan={5}>
                                    <EmptyState icon="inbox" title={t('configuration.clientManagement')} description={t('common.notAvailable')} />
                                </td>
                            </tr>
                        ) : pageContacts.map((contact) => (
                            <tr
                                key={contact.id}
                                onClick={() => setDossierContact(contact)}
                                className="bg-white hover:bg-slate-50/70 transition-colors cursor-pointer"
                            >
                                <td className="px-4 py-3">
                                    <EntityCell name={contact.contactName} subtitle={contact.id.slice(0, 8)} size="sm" />
                                </td>
                                <td className="px-4 py-3 text-slate-700">{contact.company || 'Particulier'}</td>
                                <td className="px-4 py-3 text-slate-500">{contact.email || '—'}</td>
                                <td className="px-4 py-3 tabular-nums text-slate-600">{contact.phone || '—'}</td>
                                <td className="px-4 py-3 text-right space-x-1" onClick={(e) => e.stopPropagation()}>
                                    {!readOnly && (
                                        <button onClick={() => handleOpenEditModal(contact)} className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-[var(--radius-sm)] transition-colors cursor-pointer" aria-label={t('common.edit')}>
                                            <IconEdit className="h-4 w-4" />
                                        </button>
                                    )}
                                    {!readOnly && (
                                        <button onClick={() => handleOpenDeleteModal(contact)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-[var(--radius-sm)] transition-colors cursor-pointer" aria-label={t('common.delete')}>
                                            <IconDelete className="h-4 w-4" />
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <Pagination meta={contactsMeta} onPageChange={setPage} />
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
                    message={t('configuration.modal.deleteConfirmMessage', {itemName: deletingContact.contactName})}
                />
            )}
        </div>
    );
};

export default ClientManagement;
