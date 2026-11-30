import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lead, LeadStatus, User } from '../../types';
import { useI18n } from '../../i18n';
import { getLeadsPaginated } from '../../services/apiCrm/apiCrm';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import IconCheckCircle from '../icons/IconCheckCircle';
import LeadFormModal from './LeadFormModal';
import ConfirmationModal from '../common/ConfirmationModal';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import ExcelImportButton from './ExcelImportButton';
import CreateProformaModal from './CreateProformaModal';
import { FileText } from 'lucide-react';

const LEADS_PAGE_SIZE = 10;

interface LeadsManagementProps {
    readOnly?: boolean;
    subsidiaryId: string;
    filterSubsidiaryId?: string;
    filterSalesRepId?: string;
    onSave: (data: Omit<Lead, 'id' | 'subsidiaryId'> & { id?: string }) => Promise<unknown>;
    onDelete: (id: string) => void;
    onConvertLead: (leadId: string) => void;
}

const LeadsManagement: React.FC<LeadsManagementProps> = ({
    readOnly = false,
    subsidiaryId,
    filterSubsidiaryId,
    filterSalesRepId,
    onSave,
    onDelete,
    onConvertLead,
}) => {
    const { t } = useI18n();
    const [isFormModalOpen, setIsFormModalOpen] = useState(false);
    const [editingLead, setEditingLead] = useState<Lead | null>(null);
    const [deletingLead, setDeletingLead] = useState<Lead | null>(null);
    const [convertingLead, setConvertingLead] = useState<Lead | null>(null);
    const [proformaLead, setProformaLead] = useState<Lead | null>(null);
    const [page, setPage] = useState(1);

    useEffect(() => {
        setPage(1);
    }, [filterSubsidiaryId, filterSalesRepId]);

    const { data: paginatedLeads, isLoading } = useQuery({
        // Préfixe ['leads', subsidiaryId] aligné avec queryKey('leads') dans
        // Pages/Crm.tsx pour que l'invalidation des mutations déclenche le refetch ici.
        queryKey: ['leads', subsidiaryId, 'paginated', page, filterSubsidiaryId, filterSalesRepId],
        queryFn: () =>
            getLeadsPaginated({
                page,
                limit: LEADS_PAGE_SIZE,
                subsidiaryId: filterSubsidiaryId,
                salesRepId: filterSalesRepId,
            }),
    });

    const leads = paginatedLeads?.data || [];
    const meta = paginatedLeads?.meta;

    const handleOpenAddModal = () => {
        setEditingLead(null);
        setIsFormModalOpen(true);
    };

    const handleOpenEditModal = (lead: Lead) => {
        setEditingLead(lead);
        setIsFormModalOpen(true);
    };

    const handleOpenDeleteModal = (lead: Lead) => {
        setDeletingLead(lead);
    };

    const handleCloseModals = () => {
        setIsFormModalOpen(false);
        setDeletingLead(null);
        setConvertingLead(null);
    };

    const handleSave = (data: Omit<Lead, 'id' | 'subsidiaryId'>) => {
        onSave({ id: editingLead?.id, ...data });
        handleCloseModals();
    };

    const handleDelete = () => {
        if (deletingLead) {
            onDelete(deletingLead.id);
            handleCloseModals();
        }
    };

    const handleConvert = () => {
        if (convertingLead) {
            onConvertLead(convertingLead.id);
            handleCloseModals();
        }
    };

    const getStatusClass = (status: LeadStatus) => {
        switch (status) {
            case LeadStatus.NEW: return 'bg-blue-100 text-blue-800';
            case LeadStatus.CONTACTED: return 'bg-yellow-100 text-yellow-800';
            case LeadStatus.QUALIFIED: return 'bg-green-100 text-green-800';
            case LeadStatus.LOST: return 'bg-red-100 text-red-800';
            default: return 'bg-slate-100 text-slate-800';
        }
    };

    return (
        <div className="bg-white p-6 rounded-[var(--radius-md)] border border-[var(--border)]">
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-base font-semibold text-slate-900">{t('crm.leads.title')}</h3>
                <div className="flex items-center gap-2">
                    {!readOnly && <ExcelImportButton
                        title="pistes"
                        columns={[
                            { key: 'externalReference', label: 'ID prospect', aliases: ['ID'] },
                            { key: 'leadName', label: 'Nom', aliases: ['Nom du prospect', 'Nom de la piste', 'Contact', 'Entreprise', 'Raison sociale', 'Société', 'Company', 'Lead name'], required: true },
                            { key: 'company', label: 'Entreprise', aliases: ['Raison sociale', 'Société', 'Company', 'Organisation', 'Organization', 'Nom entreprise'] },
                            { key: 'email', label: 'Email', aliases: ['Courriel', 'Adresse email', 'E-mail', 'Email public', 'Courriel public'], validate: value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) },
                            { key: 'phone', label: 'Téléphone', aliases: ['Tel', 'Mobile', 'WhatsApp', 'Téléphone public', 'Numéro de téléphone'] },
                            { key: 'zone', label: 'Zone', aliases: ['Région', 'Province', 'Localisation'] },
                            { key: 'cityArea', label: 'Ville / quartier', aliases: ['Ville', 'Quartier', 'Localité', 'Commune'] },
                            { key: 'sector', label: 'Secteur', aliases: ['Secteur activité', 'Secteur d’activité', 'Domaine', 'Activité', 'Industrie'] },
                            { key: 'caapOffer', label: 'Offre CaapMedia', aliases: ['Offre', 'Offre proposée', 'Solution CaapMedia'] },
                            { key: 'yearEndNeed', label: 'Besoin fin d’année (hypothèse)', aliases: ['Besoin', 'Besoin identifié', 'Besoin potentiel'] },
                            { key: 'requestedService', label: 'Service à demander', aliases: ['Service demandé', 'Service', 'Prestation'] },
                            { key: 'score', label: 'Score /100', aliases: ['Score', 'Note', 'Score prospect'] },
                            { key: 'commercialPriority', label: 'Priorité', aliases: ['Priorité commerciale', 'Niveau de priorité'] },
                            { key: 'verification', label: 'Vérification', aliases: ['Statut vérification', 'Vérifié'] },
                            { key: 'nextAction', label: 'Prochaine action', aliases: ['Action suivante', 'Action à mener', 'Étape suivante'] },
                            { key: 'commercialStatus', label: 'Statut commercial', aliases: ['Avancement commercial', 'Étape commerciale'] },
                            { key: 'responsibleName', label: 'Responsable', aliases: ['Commercial', 'Chargé de compte', 'Assigné à'] },
                            { key: 'contactDate', label: 'Date contact', aliases: ['Date de contact', 'Premier contact'] },
                            { key: 'followUpDate', label: 'Date relance', aliases: ['Date de relance', 'Prochaine relance', 'Date suivi'] },
                            { key: 'followUpNotes', label: 'Notes de suivi', aliases: ['Commentaire', 'Commentaires', 'Suivi', 'Notes'] },
                            { key: 'whatsappConfirmed', label: 'WhatsApp confirmé', aliases: ['WhatsApp', 'WhatsApp valide'] },
                            { key: 'observedFact', label: 'Fait public observé', aliases: ['Fait observé', 'Observation', 'Signal observé'] },
                            { key: 'locationSource', label: 'Source implantation', aliases: ['Source localisation'] },
                            { key: 'contactSource', label: 'Source contact', aliases: ['Origine contact'] },
                            { key: 'signalDate', label: 'Date événement / signal', aliases: ['Date signal', 'Date événement'] },
                            { key: 'signalSource', label: 'Source signal', aliases: ['Origine signal'] },
                            { key: 'documentaryConfidence', label: 'Confiance documentaire', aliases: ['Niveau de confiance', 'Fiabilité'] },
                            { key: 'fitScore', label: 'Adéquation /30', aliases: ['Adéquation', 'Score adéquation'] },
                            { key: 'recentSignalScore', label: 'Signal récent /20', aliases: ['Signal récent', 'Score signal récent'] },
                            { key: 'recurrenceScore', label: 'Récurrence /20', aliases: ['Récurrence', 'Score récurrence'] },
                            { key: 'accessibilityScore', label: 'Accessibilité /20', aliases: ['Accessibilité', 'Score accessibilité'] },
                            { key: 'feasibilityScore', label: 'Faisabilité /10', aliases: ['Faisabilité', 'Score faisabilité'] },
                            { key: 'caapOfferSource', label: 'Source offre CaapMedia', aliases: ['Source offre', 'Source de l’offre'] },
                            { key: 'consultationDate', label: 'Consultation', aliases: ['Date consultation', 'Consulté le'] },
                            { key: 'country', label: 'Pays', aliases: ['Country'] },
                            { key: 'prospectType', label: 'Type de prospect', aliases: ['Type prospect', 'Catégorie prospect'] },
                            { key: 'officialWebsite', label: 'Site officiel', aliases: ['Site web', 'Site internet', 'Website', 'URL'] },
                            { key: 'reservesLogistics', label: 'Réserves et logistique', aliases: ['Réserves', 'Logistique', 'Contraintes'] },
                            { key: 'linkedinPublic', label: 'LinkedIn public', aliases: ['LinkedIn', 'Profil LinkedIn'] },
                            { key: 'preparedMessage', label: 'Message préparé', aliases: ['Message', 'Message de prospection'] },
                            { key: 'status', label: 'Statut', aliases: ['Statut CRM'], defaultValue: LeadStatus.NEW, exactHeaderOnly: true },
                        ]}
                        onImport={async rows => {
                            let imported = 0;
                            let failed = 0;
                            for (const row of rows) {
                                try {
                                    await onSave({
                                        ...row,
                                        email: String(row.email ?? '').trim() || null,
                                        phone: String(row.phone ?? '').trim() || null,
                                    } as Omit<Lead, 'id' | 'subsidiaryId'>);
                                    imported++;
                                } catch {
                                    // Continuer l'import, par exemple quand une piste a déjà été créée lors d'une tentative précédente.
                                    failed++;
                                }
                            }
                            return { imported, failed };
                        }}
                    />}
                    {!readOnly && (
                        <button onClick={handleOpenAddModal} className="inline-flex items-center gap-2 h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors">
                            <IconPlus className="h-4 w-4" />
                            <span>{t('crm.leads.add')}</span>
                        </button>
                    )}
                </div>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left text-slate-700">
                    <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
                        <tr>
                            <th scope="col" className="px-4 py-2.5">{t('crm.leads.name')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('crm.leads.company')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('crm.leads.email')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('crm.leads.phone')}</th>
                            <th scope="col" className="px-4 py-2.5">{t('crm.leads.status')}</th>
                            <th scope="col" className="px-4 py-2.5 text-center">{t('common.actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <TableSkeleton rows={LEADS_PAGE_SIZE} columns={6} />
                        ) : leads.length === 0 ? (
                            <tr>
                                <td colSpan={6}>
                                    <EmptyState icon="document" title={t('crm.leads.title')} description={t('common.notAvailable')} />
                                </td>
                            </tr>
                        ) : leads.map((lead) => (
                            <tr key={lead.id} className="border-b border-[var(--border)] last:border-b-0 hover:bg-slate-50">
                                <td className="px-4 py-3 font-semibold">{lead.leadName}</td>
                                <td className="px-4 py-3">{lead.company}</td>
                                <td className="px-4 py-3">{lead.email || '—'}</td>
                                <td className="px-4 py-3">{lead.phone || '—'}</td>
                                <td className="px-4 py-3">
                                    <span className={`px-2 py-1 rounded-full text-xs font-semibold ${getStatusClass(lead.status)}`}>
                                        {t(`crm.leads.status_${lead.status}`)}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-center space-x-2">
                                    {!readOnly && lead.status === LeadStatus.QUALIFIED && (
                                        <button
                                            onClick={() => setConvertingLead(lead)}
                                            className="inline-flex items-center gap-1 px-3 py-1 text-sm font-semibold text-white bg-green-600 hover:bg-green-700 rounded-md transition-colors"
                                            title="Convertir en client"
                                        >
                                            <span>✓</span>
                                            <span>Convertir</span>
                                        </button>
                                    )}

                                    {!readOnly && (
                                        <button
                                            type="button"
                                            onClick={() => setProformaLead(lead)}
                                            className="p-2 text-slate-500 hover:text-lime-700 hover:bg-lime-100 rounded-full transition-colors"
                                            aria-label={t('proforma.create')}
                                            title={t('proforma.create')}
                                        >
                                            <FileText className="h-5 w-5" />
                                        </button>
                                    )}

                                    {!readOnly && (
                                        <button onClick={() => handleOpenEditModal(lead)} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-100 rounded-full transition-colors" aria-label={t('common.edit')}>
                                            <IconEdit className="h-5 w-5" />
                                        </button>
                                    )}
                                    {!readOnly && (
                                        <button onClick={() => handleOpenDeleteModal(lead)} className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-100 rounded-full transition-colors" aria-label={t('common.delete')}>
                                            <IconDelete className="h-5 w-5" />
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {meta && <Pagination meta={meta} onPageChange={setPage} />}

            {isFormModalOpen && (
                <LeadFormModal 
                    isOpen={isFormModalOpen}
                    onClose={handleCloseModals}
                    onSave={handleSave}
                    lead={editingLead}
                />
            )}
             {deletingLead && (
                <ConfirmationModal
                    isOpen={!!deletingLead}
                    onClose={handleCloseModals}
                    onConfirm={handleDelete}
                    title={t('crm.leads.modal.deleteTitle')}
                    message={t('configuration.modal.deleteConfirmMessage', { itemName: deletingLead.leadName })}
                />
            )}

            {convertingLead && (
                <ConfirmationModal
                    isOpen={!!convertingLead}
                    onClose={handleCloseModals}
                    onConfirm={handleConvert}
                    title={t('crmJourney.convertTitle')}
                    message={t('crmJourney.convertConfirm', { contact: convertingLead.leadName, account: convertingLead.company.trim() || convertingLead.leadName })}
                />
            )}
            {proformaLead && (
                <CreateProformaModal
                    isOpen={!!proformaLead}
                    onClose={() => setProformaLead(null)}
                    initialOriginType="lead"
                    initialLead={proformaLead}
                />
            )}
        </div>
    );
};

export default LeadsManagement;
