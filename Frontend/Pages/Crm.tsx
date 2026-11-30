import { isSuperAdmin as hasSuperAdminRole } from '../utils/isSuperAdmin';
import { isAxiosError } from 'axios';
import React, { useState, useMemo } from 'react';
import { Contact, Opportunity, Interaction, CrmTask, User, Lead, Account, Contract, Product } from '../types';
import { UserRole } from '../types';
import { useI18n } from '../i18n';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    getContacts, saveContact, deleteContact,
    getOpportunities, saveOpportunity, updateOpportunityStage, winOpportunity,
    getLeads, saveLead, deleteLead, convertLead,
    getAccounts, saveAccount, deleteAccount,
    getContracts, saveContract, deleteContract,
    getCrmTasks, saveTask, updateTaskStatus,
    getInteractions, logInteraction
} from '../services/apiCrm/apiCrm';
import { getServicesCatalog } from '../services/apiE-commerce/apiProducts';
import { getAllUsers } from '../services/apiCommon/apiUserAuth';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import CrmDashboard from '../components/crm/CrmDashboard';
import OpportunityPipeline from '../components/crm/OpportunityPipeline';
import ContactManagement from '../components/crm/ContactManagement';
import ActivitiesView from '../components/crm/ActivitiesView';
import LeadsManagement from '../components/crm/LeadsManagement';
import AccountManagement from '../components/crm/AccountManagement';
import ContractManagement from '../components/crm/ContractManagement';
import CrmDashboardSkeleton from '../components/ui/CrmDashboardSkeleton';
import PipelineSkeleton from '../components/ui/PipelineSkeleton';
import CrmListSkeleton from '../components/ui/CrmListSkeleton';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Building2, Users } from 'lucide-react';
import { ErpSelect, PageHeader, TabBar, TabItem } from '../components/ui';

// Les Proformas ne sont plus un onglet CRM — page autonome dans le sidebar
// (Pages/ProformaPage.tsx), même découpage que gmo.
type CrmView = 'dashboard' | 'leads' | 'accounts' | 'contacts' | 'pipeline' | 'activities' | 'contracts';

const Crm: React.FC = () => {
    const { t } = useI18n();
    const { user, subsidiary } = useAuth();
    const queryClient = useQueryClient();
    const toast = useToast();
    const [activeTab, setActiveTab] = useState<CrmView>('dashboard');
    const [selectedSubsidiaryId, setSelectedSubsidiaryId] = useState('');
    const [selectedSalesRepId, setSelectedSalesRepId] = useState('');

    if (!user || !subsidiary) {
        return <CrmDashboardSkeleton />;
    }

    const effectiveRole = user.activeRole ?? user.userRole;
    const isFinancialDirector = effectiveRole === UserRole.FINANCIAL_DIRECTOR;
    const visibleTab: CrmView = isFinancialDirector ? 'dashboard' : activeTab;
    const hasGlobalScope = hasSuperAdminRole(user);
    const canFilterByCommercial =
        effectiveRole === UserRole.SUPER_ADMIN ||
        effectiveRole === UserRole.ADMIN ||
        effectiveRole === UserRole.FINANCIAL_DIRECTOR;

    // --- Data Fetching ---
    const queryKey = (key: string) => [key, subsidiary.id];

    const { data: subsidiariesList } = useQuery({
        queryKey: ['subsidiaries'],
        queryFn: getSubsidiaries,
        enabled: hasGlobalScope,
        staleTime: 5 * 60 * 1000,
    });

    const { data: contacts = [], isLoading: l1 } = useQuery<Contact[]>({ queryKey: queryKey('contacts'), queryFn: () => getContacts(subsidiary.id) });
    const { data: opportunities = [], isLoading: l2 } = useQuery<Opportunity[]>({ queryKey: queryKey('opportunities'), queryFn: () => getOpportunities(subsidiary.id) });
    const { data: leads = [], isLoading: l3 } = useQuery<Lead[]>({ queryKey: queryKey('leads'), queryFn: () => getLeads(subsidiary.id) });
    const { data: accounts = [], isLoading: l4 } = useQuery<Account[]>({ queryKey: queryKey('accounts'), queryFn: () => getAccounts(subsidiary.id) });
    const { data: contracts = [], isLoading: l5 } = useQuery<Contract[]>({ queryKey: queryKey('contracts'), queryFn: () => getContracts(subsidiary.id) });
    const { data: crmTasks = [], isLoading: l6 } = useQuery<CrmTask[]>({ queryKey: queryKey('crmTasks'), queryFn: () => getCrmTasks(subsidiary.id) });
    const { data: interactions = [], isLoading: l7 } = useQuery<Interaction[]>({ queryKey: queryKey('interactions'), queryFn: () => getInteractions(subsidiary.id) });
    const { data: users = [], isLoading: l8 } = useQuery<User[]>({ queryKey: ['users', subsidiary.id], queryFn: () => getAllUsers() });
    const { data: products = [], isLoading: l9 } = useQuery<Product[]>({ queryKey: queryKey('products'), queryFn: () => getServicesCatalog() });

    const isLoading = l1 || l2 || l3 || l4 || l5 || l6 || l7 || l8 || l9;

    // Liste des commerciaux filtrée selon le contexte
    const commercialUsers = useMemo(() => {
        return users.filter(u => {
            const isCommercial =
                u.userRole === UserRole.COMMERCIAL ||
                (u.additionalRoles ?? []).includes(UserRole.COMMERCIAL);
            if (!isCommercial) return false;
            if (hasGlobalScope && selectedSubsidiaryId) return u.subsidiaryId === selectedSubsidiaryId;
            if (!hasGlobalScope) return u.subsidiaryId === subsidiary.id;
            return true;
        });
    }, [users, hasGlobalScope, selectedSubsidiaryId, subsidiary.id]);

    // --- Mutations ---
    const invalidateCrmQueries = () => {
        queryClient.invalidateQueries({ queryKey: queryKey('contacts') });
        queryClient.invalidateQueries({ queryKey: queryKey('opportunities') });
        queryClient.invalidateQueries({ queryKey: queryKey('leads') });
        queryClient.invalidateQueries({ queryKey: queryKey('accounts') });
        queryClient.invalidateQueries({ queryKey: queryKey('contracts') });
        queryClient.invalidateQueries({ queryKey: queryKey('crmTasks') });
        queryClient.invalidateQueries({ queryKey: queryKey('interactions') });
    };

    const { mutateAsync: onSaveContact } = useMutation({
        mutationFn: saveContact,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('contacts') }),
        onError: (error: any) => {
            const existingContact = error?.response?.data?.existingContact;
            if (existingContact) {
                toast.error(
                    'Client déjà existant',
                    `${existingContact.contactName} existe déjà (filiale ${existingContact.subsidiary?.subsidiaryName}). Utilisez la recherche globale lors de la création d'une commande pour le rattacher.`,
                );
            } else {
                const message = isAxiosError<{ message?: unknown }>(error) ? error.response?.data.message : undefined;
                toast.error(t('common.error'), typeof message === 'string' ? message : t('crmJourney.saveContactError'));
            }
        },
    });
    const { mutate: onDeleteContact } = useMutation({ mutationFn: deleteContact, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('contacts') }) });
    const { mutateAsync: onSaveLead } = useMutation({ mutationFn: saveLead, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('leads') }) });
    const { mutate: onDeleteLead } = useMutation({ mutationFn: deleteLead, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('leads') }) });
    const { mutate: onConvertLead } = useMutation({
        mutationFn: convertLead,
        onSuccess: () => {
            invalidateCrmQueries();
            setActiveTab('contacts');
            toast.success(t('crmJourney.convertTitle'), t('crmJourney.convertSuccess'));
        },
        onError: (error: unknown) => {
            const message = isAxiosError<{ message?: unknown }>(error) ? error.response?.data.message : undefined;
            toast.error(t('crmJourney.convertTitle'), typeof message === 'string' ? message : t('crmJourney.convertError'));
        },
    });
    const { mutate: onSaveAccount } = useMutation({ mutationFn: saveAccount, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('accounts') }) });
    const { mutate: onDeleteAccount } = useMutation({ mutationFn: deleteAccount, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('accounts') }) });
    const { mutate: onSaveContract } = useMutation({ mutationFn: saveContract, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('contracts') }) });
    const { mutate: onDeleteContract } = useMutation({ mutationFn: deleteContract, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('contracts') }) });
    const { mutateAsync: onSaveOpportunity } = useMutation({ mutationFn: saveOpportunity, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('opportunities') }) });
    const { mutateAsync: onUpdateOpportunityStage } = useMutation({ mutationFn: updateOpportunityStage, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('opportunities') }) });
    const { mutateAsync: onWinOpportunity } = useMutation({ mutationFn: winOpportunity, onSuccess: invalidateCrmQueries });
    const { mutate: onSaveTask } = useMutation({ mutationFn: saveTask, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('crmTasks') }) });
    const { mutate: onUpdateTaskStatus } = useMutation({ mutationFn: updateTaskStatus, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('crmTasks') }) });
    const { mutate: onLogInteraction } = useMutation({ mutationFn: logInteraction, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey('interactions') }) });

    // --- Filtrage des données ---
    const userFilteredData = useMemo(() => {
        const isFullAccess =
            effectiveRole === UserRole.ADMIN ||
            effectiveRole === UserRole.FINANCIAL_DIRECTOR ||
            hasGlobalScope;

        const bySubsidiary = <T extends { subsidiaryId: string }>(items: T[]) =>
            selectedSubsidiaryId ? items.filter(i => i.subsidiaryId === selectedSubsidiaryId) : items;

        const bySalesRep = <T extends { salesRepId?: string | null }>(items: T[]) =>
            selectedSalesRepId ? items.filter(i => i.salesRepId === selectedSalesRepId) : items;

        const byUserId = <T extends { userId?: string }>(items: T[]) =>
            selectedSalesRepId ? items.filter(i => i.userId === selectedSalesRepId) : items;

        if (isFullAccess) {
            const filteredContacts = bySubsidiary(bySalesRep(contacts));
            const filteredLeads = bySubsidiary(bySalesRep(leads));
            const filteredAccounts = bySubsidiary(bySalesRep(accounts));
            const filteredOpportunities = bySubsidiary(byUserId(opportunities));
            const filteredContracts = bySubsidiary(contracts);
            const filteredCrmTasks = byUserId(crmTasks);
            const visibleContactIds = new Set(filteredContacts.map(c => c.id));
            const filteredInteractions = interactions.filter(i => visibleContactIds.has(i.contactId));

            return {
                contacts: filteredContacts,
                leads: filteredLeads,
                accounts: filteredAccounts,
                opportunities: filteredOpportunities,
                interactions: filteredInteractions,
                crmTasks: filteredCrmTasks,
                contracts: filteredContracts,
            };
        }

        // COMMERCIAL et autres rôles restreints
        const ownContacts = contacts.filter(c => c.salesRepId === user.id);
        const ownContactIds = new Set(ownContacts.map(c => c.id));
        return {
            contacts: ownContacts,
            leads,
            accounts: accounts.filter(a => a.salesRepId === user.id && a.subsidiaryId === subsidiary.id),
            opportunities: opportunities.filter(o => o.userId === user.id && o.subsidiaryId === subsidiary.id),
            interactions: interactions.filter(i => ownContactIds.has(i.contactId)),
            crmTasks: crmTasks.filter(t => t.userId === user.id),
            contracts: contracts.filter(c => c.subsidiaryId === subsidiary.id),
        };
    }, [contacts, opportunities, leads, accounts, contracts, crmTasks, interactions, user, subsidiary.id, effectiveRole, hasGlobalScope, selectedSubsidiaryId, selectedSalesRepId]);

    // --- Rendu de la vue active ---
    const renderActiveView = () => {
        const baseProps = { subsidiary, user };

        if (isLoading) {
            switch (visibleTab) {
                case 'dashboard':
                    return <CrmDashboardSkeleton />;
                case 'pipeline':
                    return <PipelineSkeleton />;
                case 'leads':
                    return <CrmListSkeleton columns={6} />;
                case 'accounts':
                    return <CrmListSkeleton columns={5} />;
                case 'contacts':
                    return <CrmListSkeleton columns={7} />;
                case 'contracts':
                    return <CrmListSkeleton columns={7} />;
                case 'activities':
                    return <CrmListSkeleton columns={5} />;
                default:
                    return <CrmDashboardSkeleton />;
            }
        }

        switch (visibleTab) {
            case 'dashboard':
                return <CrmDashboard {...baseProps} {...userFilteredData} onUpdateTaskStatus={(taskId, status) => onUpdateTaskStatus({ taskId, status })} readOnly={isFinancialDirector || hasGlobalScope} />;
            case 'leads':
                return <LeadsManagement
                    {...baseProps}
                    readOnly={hasGlobalScope}
                    subsidiaryId={subsidiary.id}
                    filterSubsidiaryId={selectedSubsidiaryId || undefined}
                    filterSalesRepId={selectedSalesRepId || undefined}
                    onSave={(data) => onSaveLead(data)}
                    onDelete={(id) => onDeleteLead(id)}
                    onConvertLead={(id) => onConvertLead(id)}
                />;
            case 'accounts':
                return <AccountManagement
                    {...baseProps}
                    readOnly={hasGlobalScope}
                    subsidiaryId={subsidiary.id}
                    filterSubsidiaryId={selectedSubsidiaryId || undefined}
                    filterSalesRepId={selectedSalesRepId || undefined}
                    onSave={(data) => onSaveAccount(data)}
                    onDelete={(id) => onDeleteAccount(id)}
                />;
            case 'contacts':
                return <ContactManagement
                    {...baseProps}
                    readOnly={hasGlobalScope}
                    subsidiaryId={subsidiary.id}
                    filterSubsidiaryId={selectedSubsidiaryId || undefined}
                    filterSalesRepId={selectedSalesRepId || undefined}
                    onSave={(data) => onSaveContact(data)}
                    onDelete={(id) => onDeleteContact(id)}
                    opportunities={userFilteredData.opportunities}
                    interactions={userFilteredData.interactions}
                    crmTasks={userFilteredData.crmTasks}
                    contracts={userFilteredData.contracts}
                    onLogInteraction={(data) => onLogInteraction(data)}
                />;
            case 'contracts':
                return <ContractManagement
                    {...baseProps}
                    readOnly={hasGlobalScope}
                    subsidiaryId={subsidiary.id}
                    filterSubsidiaryId={selectedSubsidiaryId || undefined}
                    contacts={contacts}
                    onSave={(data) => onSaveContract(data)}
                    onDelete={(id) => onDeleteContract(id)}
                />;
            case 'pipeline':
                return <OpportunityPipeline
                    {...baseProps}
                    readOnly={hasGlobalScope}
                    opportunities={userFilteredData.opportunities}
                    clients={userFilteredData.contacts}
                    allClients={contacts}
                    produits={products}
                    allProducts={products}
                    onSaveOpportunity={(data) => onSaveOpportunity(data)}
                    accounts={userFilteredData.accounts}
                    currentUser={user}
                    onUpdateOpportunityStage={(oppId, newStage) => onUpdateOpportunityStage({ oppId, newStage })}
                    onWinOpportunity={(data) => onWinOpportunity(data)}
                />;
            case 'activities':
                return <ActivitiesView
                    readOnly={hasGlobalScope}
                    contacts={userFilteredData.contacts}
                    interactions={userFilteredData.interactions}
                    crmTasks={userFilteredData.crmTasks}
                    onSaveTask={(data) => onSaveTask(data)}
                    onUpdateTaskStatus={(taskId, status) => onUpdateTaskStatus({ taskId, status })}
                />;
            default:
                return <CrmDashboard {...baseProps} {...userFilteredData} onUpdateTaskStatus={(taskId, status) => onUpdateTaskStatus({ taskId, status })} readOnly={isFinancialDirector || hasGlobalScope} />;
        }
    };

    const crmTabs: TabItem<CrmView>[] = [
        { value: 'dashboard', label: t('crm.tabs.dashboard') },
        ...(!isFinancialDirector ? [
            { value: 'leads' as CrmView, label: t('crm.tabs.leads') },
            { value: 'accounts' as CrmView, label: t('crm.tabs.accounts') },
            { value: 'contacts' as CrmView, label: t('crm.tabs.contacts') },
            { value: 'contracts' as CrmView, label: t('crm.tabs.contracts') },
            { value: 'pipeline' as CrmView, label: t('crm.tabs.pipeline') },
            { value: 'activities' as CrmView, label: t('crm.tabs.tasks') },
        ] : []),
    ];

    const selectClass = 'h-9 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white pl-3 pr-9 text-sm text-slate-700 shadow-2xs cursor-pointer hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-[#c6e911]/40 focus:border-slate-400';

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[
                    { label: 'Commerce & Clients' },
                    { label: t('crm.title') },
                ]}
                title={t('crm.title')}
                subtitle={t('crmJourney.guide')}
                actions={
                    (hasGlobalScope || canFilterByCommercial) ? (
                        <>
                            {hasGlobalScope && subsidiariesList && subsidiariesList.length > 0 && (
                                <ErpSelect
                                    ariaLabel={t('crm.allSubsidiaries')}
                                    value={selectedSubsidiaryId}
                                    onChange={(val) => {
                                        setSelectedSubsidiaryId(val);
                                        setSelectedSalesRepId('');
                                    }}
                                    leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
                                    options={[
                                        { value: '', label: t('crm.allSubsidiaries') },
                                        ...subsidiariesList.map(s => ({ value: s.id, label: s.subsidiaryName })),
                                    ]}
                                    className="min-w-[185px]"
                                />
                            )}
                            {canFilterByCommercial && commercialUsers.length > 0 && (
                                <ErpSelect
                                    ariaLabel={t('crm.allCommercials')}
                                    value={selectedSalesRepId}
                                    onChange={setSelectedSalesRepId}
                                    leadingIcon={<Users className="h-3.5 w-3.5 text-slate-400" />}
                                    options={[
                                        { value: '', label: t('crm.allCommercials') },
                                        ...commercialUsers.map(u => ({ value: u.id, label: u.userName })),
                                    ]}
                                    className="min-w-[185px]"
                                />
                            )}
                            {(selectedSubsidiaryId || selectedSalesRepId) && (
                                <button
                                    type="button"
                                    onClick={() => { setSelectedSubsidiaryId(''); setSelectedSalesRepId(''); }}
                                    className="h-9 px-3 text-sm text-slate-600 hover:text-slate-900 border border-[var(--border-strong)] rounded-[var(--radius-sm)] bg-white hover:bg-slate-50 transition-colors cursor-pointer"
                                >
                                    {t('filter.reset')}
                                </button>
                            )}
                        </>
                    ) : undefined
                }
            >
                <TabBar tabs={crmTabs} active={activeTab} onChange={setActiveTab} />
            </PageHeader>

            <div>
                {renderActiveView()}
            </div>
        </div>
    );
};

export default Crm;
