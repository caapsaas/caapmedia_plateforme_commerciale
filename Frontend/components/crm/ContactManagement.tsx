import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Contact, Opportunity, Interaction, CrmTask, User, ContactStatus, Contract, ContractStatus } from '../../types';
import { useI18n } from '../../i18n';
import { getContactsPaginated } from '../../services/apiCrm/apiCrm';
import IconPlus from '../icons/IconPlus';
import IconEye from '../icons/IconEye';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import ContactDetailsModal from './ContactDetailsModal';
import ContactFormModal from './ContactFormModal';
import ContactAccountActions from './ContactAccountActions';
import ConfirmationModal from '../common/ConfirmationModal';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { LockIcon, MailIcon } from 'lucide-react';
import ExcelImportButton from './ExcelImportButton';
import CustomerDossierPanel from './CustomerDossierPanel';
import { EntityCell } from '../ui';

const CONTACTS_PAGE_SIZE = 10;

interface ContactManagementProps {
    readOnly?: boolean;
    subsidiaryId: string;
    filterSubsidiaryId?: string;
    filterSalesRepId?: string;
    opportunities: Opportunity[];
    interactions: Interaction[];
    crmTasks: CrmTask[];
    contracts: Contract[];
    onLogInteraction: (data: Omit<Interaction, 'id' | 'date' | 'userId'>) => void;
    onSave: (data: Omit<Contact, 'id' | 'subsidiaryId'> & { id?: string }) => Promise<{ tempPassword?: string; message?: string } | void>;
    onDelete: (id: string) => void;
    onResetPassword?: (contactId: string) => Promise<{ tempPassword: string; message: string }>;
    onEnablePortal?: (contactId: string) => Promise<{ tempPassword: string; message: string }>;
}

const ContactManagement: React.FC<ContactManagementProps> = ({
    readOnly = false,
    subsidiaryId,
    filterSubsidiaryId,
    filterSalesRepId,
    opportunities = [],
    interactions = [],
    crmTasks = [],
    contracts = [],
    onLogInteraction,
    onSave,
    onDelete,
    onResetPassword,
    onEnablePortal
}) => {
    const { t } = useI18n();
    const [selectedClient, setSelectedClient] = useState<Contact | null>(null);
    const [dossierClient, setDossierClient] = useState<Contact | null>(null);
    const [isFormModalOpen, setIsFormModalOpen] = useState(false);
    const [editingContact, setEditingContact] = useState<Contact | null>(null);
    const [deletingContact, setDeletingContact] = useState<Contact | null>(null);
    const [accountActionsContact, setAccountActionsContact] = useState<Contact | null>(null);
    const [page, setPage] = useState(1);

    useEffect(() => {
        setPage(1);
    }, [filterSubsidiaryId, filterSalesRepId]);

    const { data: paginatedContacts, isLoading } = useQuery({
        // Le préfixe ['contacts', subsidiaryId] doit rester aligné avec
        // queryKey('contacts') dans Pages/Crm.tsx pour que l'invalidation des
        // mutations (create/update/delete) déclenche aussi le refetch ici.
        queryKey: ['contacts', subsidiaryId, 'paginated', page, filterSubsidiaryId, filterSalesRepId],
        queryFn: () =>
            getContactsPaginated({
                page,
                limit: CONTACTS_PAGE_SIZE,
                subsidiaryId: filterSubsidiaryId,
                salesRepId: filterSalesRepId,
            }),
    });

    const clients = paginatedContacts?.data || [];
    const meta = paginatedContacts?.meta;


    const handleOpenAddModal = () => {
        setEditingContact(null);
        setIsFormModalOpen(true);
    };

    const handleOpenEditModal = (contact: Contact) => {
        setEditingContact(contact);
        setIsFormModalOpen(true);
    };
    
    const handleOpenDeleteModal = (contact: Contact) => {
        setDeletingContact(contact);
    };

    const handleCloseModals = () => {
        setIsFormModalOpen(false);
        setDeletingContact(null);
        setSelectedClient(null);
        setAccountActionsContact(null);
    };

    const handleSaveContact = async (data: Omit<Contact, 'id' | 'subsidiaryId'> & { id?: string }) => {
        const result = await onSave({ id: editingContact?.id, ...data});
        handleCloseModals();
        return result;
    };

    const handleDeleteContact = () => {
        if(deletingContact) {
            onDelete(deletingContact.id);
            handleCloseModals();
        }
    }

    const handleOpenAccountActions = (contact: Contact) => {
        setAccountActionsContact(contact);
    };


    const getStatusClass = (status?: ContactStatus) => {
        switch (status) {
            case ContactStatus.ACTIVE: return 'bg-green-100 text-green-800';
            case ContactStatus.INACTIVE: return 'bg-gray-100 text-gray-800';
            case ContactStatus.PROSPECT: return 'bg-blue-100 text-blue-800';
            default: return 'bg-slate-100 text-slate-800';
        }
    };
    
    return (
        <div className="space-y-5">
            {dossierClient ? (
                <CustomerDossierPanel
                    contact={dossierClient}
                    onClose={() => setDossierClient(null)}
                    onEdit={readOnly ? undefined : handleOpenEditModal}
                />
            ) : (
        <div className="bg-white p-5 sm:p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                    <h3 className="text-sm font-semibold text-slate-900">{t('crm.contacts.title')}</h3>
                    <p className="text-xs text-slate-500">Cliquez sur un client pour ouvrir son dossier commandes & factures 360°.</p>
                </div>
                <div className="flex items-center gap-2">
                    {!readOnly && <ExcelImportButton
                        title="contacts"
                        columns={[
                            { key: 'contactName', label: 'Nom', required: true },
                            { key: 'company', label: 'Entreprise' },
                            { key: 'email', label: 'Email', required: true },
                            { key: 'phone', label: 'Téléphone' },
                            { key: 'address', label: 'Adresse', required: true },
                            { key: 'status', label: 'Statut', defaultValue: ContactStatus.PROSPECT },
                        ]}
                        onImport={async rows => {
                            for (const row of rows) await onSave({
                                contactName: String(row.contactName), company: String(row.company || ''),
                                email: String(row.email), phone: String(row.phone || ''), address: String(row.address),
                                since: new Date().toISOString().slice(0, 10), isVerified: true,
                                status: (String(row.status) as ContactStatus) || ContactStatus.PROSPECT, salesRepId: '',
                            });
                        }}
                    />}
                    {!readOnly && (
                        <button onClick={handleOpenAddModal} className="inline-flex items-center gap-2 h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors">
                            <IconPlus className="h-4 w-4" />
                            <span>{t('crm.contacts.add')}</span>
                        </button>
                    )}
                </div>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left text-slate-700">
                    <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">{t('crm.contacts.contact')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('crm.contacts.company')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('crm.contacts.email')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('crm.contacts.status')}</th>
                            <th scope="col" className="px-4 py-2.5 text-center">Compte</th>
                            <th scope="col" className="px-4 py-2.5 text-center">{t('crm.contacts.contracts')}</th>
                            <th scope="col" className="px-4 py-2.5 text-center">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <TableSkeleton rows={CONTACTS_PAGE_SIZE} columns={7} />
                        ) : clients.length === 0 ? (
                            <tr>
                                <td colSpan={7}>
                                    <EmptyState icon="document" title={t('crm.contacts.title')} description={t('common.notAvailable')} />
                                </td>
                            </tr>
                        ) : clients.map((client) => {
                            const contractCount = contracts.filter(c => c.clientId === client.id && c.status === ContractStatus.ACTIVE).length;
                            const hasAccount = !!client.password;
                            return (
                                <tr
                                    key={client.id}
                                    onClick={() => setDossierClient(client)}
                                    className="bg-white border-b border-[var(--border)] hover:bg-slate-50/70 transition-colors cursor-pointer"
                                >
                                    <td className="px-4 py-3">
                                        <EntityCell name={client.contactName} subtitle={client.company || 'Particulier'} size="sm" />
                                    </td>
                                    <td className="px-4 py-3">
                                        <div className="text-slate-700">{client.company || '—'}</div>
                                        <div className="text-[11px] text-slate-400">
                                            {client.account
                                                ? t('crmJourney.accountName', { name: client.account.accountName })
                                                : t('crmJourney.noAccount')}
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 text-slate-600">{client.email}</td>
                                    <td className="px-4 py-3">
                                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${getStatusClass(client.status)}`}>
                                            {client.status ? t(`crm.contacts.statuses.${client.status}`) : t('common.notAvailable')}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                        {hasAccount ? (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700">
                                                <LockIcon className="w-3 h-3 mr-1" />
                                                Activé
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
                                                <LockIcon className="w-3 h-3 mr-1" />
                                                Non activé
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-center tabular-nums">
                                        {contractCount}
                                    </td>
                                    <td className="px-4 py-3 text-center space-x-1" onClick={(e) => e.stopPropagation()}>
                                        <button onClick={() => setSelectedClient(client)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-100 rounded-full transition-colors" aria-label={t('common.view')}>
                                            <IconEye className="h-5 w-5" />
                                        </button>
                                        {!readOnly && (onResetPassword || onEnablePortal) && (
                                            <button 
                                                onClick={() => handleOpenAccountActions(client)} 
                                                className="p-2 text-slate-500 hover:text-green-600 hover:bg-green-100 rounded-full transition-colors" 
                                                aria-label="Gérer le compte"
                                            >
                                                <LockIcon className="h-5 w-5" />
                                            </button>
                                        )}
                                        {!readOnly && (
                                            <button onClick={() => handleOpenEditModal(client)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-100 rounded-full transition-colors" aria-label={t('common.edit')}>
                                                <IconEdit className="h-5 w-5" />
                                            </button>
                                        )}
                                        {!readOnly && (
                                            <button onClick={() => handleOpenDeleteModal(client)} className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-100 rounded-full transition-colors" aria-label={t('common.delete')}>
                                                <IconDelete className="h-5 w-5" />
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
            {meta && <Pagination meta={meta} onPageChange={setPage} />}
        </div>
            )}
            {selectedClient && (
                <ContactDetailsModal 
                    isOpen={!!selectedClient}
                    onClose={() => setSelectedClient(null)}
                    client={selectedClient}
                    opportunities={opportunities.filter(o => o.contactId === selectedClient.id)}
                    interactions={interactions.filter(i => i.contactId === selectedClient.id)}
                    tasks={crmTasks.filter(t => t.contactId === selectedClient.id)}
                    contracts={contracts.filter(c => c.clientId === selectedClient.id)}
                    onLogInteraction={readOnly ? undefined : onLogInteraction}
                />
            )}
            {isFormModalOpen && (
                <ContactFormModal 
                    isOpen={isFormModalOpen}
                    onClose={handleCloseModals}
                    onSave={handleSaveContact}
                    contact={editingContact}
                    isCreating={!editingContact}
                />
            )}
            {accountActionsContact && (
                <ContactAccountActions
                    contact={accountActionsContact}
                    onResetPassword={onResetPassword || (() => Promise.reject('Non implémenté'))}
                    onEnablePortal={onEnablePortal || (() => Promise.reject('Non implémenté'))}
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

export default ContactManagement;
