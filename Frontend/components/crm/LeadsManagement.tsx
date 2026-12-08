import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lead, LeadStatus, Contact } from '../../types';
import { useI18n } from '../../i18n';
import {
    getLeadsPaginated,
    getQuoteRequests,
    updateQuoteRequestStatus,
    QuoteRequest,
    QuoteRequestItemPayload,
} from '../../services/apiCrm/apiCrm';
import { ProformaItem } from '../../services/apiCrm/apiProformas';
import { getImageUrl } from '../../utils/imageUtils';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import LeadFormModal from './LeadFormModal';
import ConfirmationModal from '../common/ConfirmationModal';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import ExcelImportButton from './ExcelImportButton';
import CreateProformaModal, { ProformaOriginType } from './CreateProformaModal';
import QuoteSheet, { QuotePrefill } from './QuoteSheet';
import { Calculator, ExternalLink, FileText, Inbox } from 'lucide-react';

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
    const queryClient = useQueryClient();
    const [activeSection, setActiveSection] = useState<'leads' | 'quoteRequests'>('leads');
    const [isFormModalOpen, setIsFormModalOpen] = useState(false);
    const [editingLead, setEditingLead] = useState<Lead | null>(null);
    const [deletingLead, setDeletingLead] = useState<Lead | null>(null);
    const [convertingLead, setConvertingLead] = useState<Lead | null>(null);
    const [proformaLead, setProformaLead] = useState<Lead | null>(null);
    const [quotePrefill, setQuotePrefill] = useState<{
        originType: ProformaOriginType;
        lead?: Lead | null;
        contact?: Contact | null;
        items: ProformaItem[];
        itemLabels: Record<string, string>;
        quoteRequestId: string;
    } | null>(null);
    const [page, setPage] = useState(1);
    const [quotePage, setQuotePage] = useState(1);

    useEffect(() => {
        setPage(1);
        setQuotePage(1);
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

    const { data: paginatedQuotes, isLoading: isLoadingQuotes } = useQuery({
        queryKey: ['quote-requests', subsidiaryId, quotePage],
        queryFn: () => getQuoteRequests({ page: quotePage, limit: LEADS_PAGE_SIZE }),
    });

    const quoteRequests = paginatedQuotes?.data ?? [];
    const quoteMeta = paginatedQuotes?.meta;
    const newQuotesCount = quoteRequests.filter((q) => q.status === 'NEW').length;

    const { mutate: updateQuoteStatus } = useMutation({
        mutationFn: ({ id, status }: { id: string; status: 'NEW' | 'IN_PROGRESS' | 'QUOTED' | 'ARCHIVED' }) =>
            updateQuoteRequestStatus(id, status),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quote-requests'] }),
    });

    const [quoteFromRequest, setQuoteFromRequest] = useState<QuotePrefill | null>(null);

    // Un devis chiffre un seul service : un par article demandé.
    const openQuoteFromRequest = (req: QuoteRequest, item: QuoteRequestItemPayload) =>
        setQuoteFromRequest({
            input: {
                quoteRequestId: req.id,
                contactId: req.contactId ?? undefined,
                leadId: req.contact ? undefined : req.leadId ?? undefined,
                clientName: req.contact?.contactName ?? req.requesterName,
                clientCompany: req.contact?.company || req.requesterCompany || undefined,
                clientEmail: req.contact?.email ?? req.requesterEmail,
                clientPhone: req.contact?.phone ?? req.requesterPhone ?? undefined,
                serviceItemId: item.productId,
                specValues: item.specValues ?? undefined,
                quantity: item.quantity,
                notes: [req.notes, item.notes].filter(Boolean).join('\n') || undefined,
            },
            service: item.product ? { id: item.product.id, name: item.product.name } : undefined,
        });

    const openProformaFromQuote = (req: QuoteRequest) => {
        const items: ProformaItem[] = req.items.map((item) => {
            const specSummary = item.specValues
                ? Object.entries(item.specValues)
                      .filter(([, v]) => v !== '' && v != null)
                      .map(([k, v]) => `${k}: ${String(v)}`)
                      .join(', ')
                : '';
            return {
                productId: item.productId,
                quantity: item.quantity,
                unitPrice: 0,
                discount: 0,
                discountType: 'AMOUNT',
                description: [specSummary, item.designFileName ? `Maquette: ${item.designFileName}` : '']
                    .filter(Boolean)
                    .join(' · '),
            };
        });
        const itemLabels: Record<string, string> = {};
        for (const item of req.items) {
            if (item.product) {
                itemLabels[item.productId] = `${item.product.name} (${item.product.category})`;
            }
        }

        if (req.contact) {
            setQuotePrefill({
                originType: 'contact',
                contact: {
                    ...req.contact,
                    subsidiaryId: req.subsidiaryId,
                } as Contact,
                items,
                itemLabels,
                quoteRequestId: req.id,
            });
            return;
        }
        if (req.lead) {
            setQuotePrefill({
                originType: 'lead',
                lead: {
                    ...req.lead,
                    subsidiaryId: req.subsidiaryId,
                } as Lead,
                items,
                itemLabels,
                quoteRequestId: req.id,
            });
        }
    };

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
            <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setActiveSection('leads')}
                        className={`px-3 py-1.5 text-sm font-semibold rounded-[var(--radius-sm)] transition-colors ${
                            activeSection === 'leads'
                                ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                        {t('crm.leads.title')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSection('quoteRequests')}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 text-sm font-semibold rounded-[var(--radius-sm)] transition-colors ${
                            activeSection === 'quoteRequests'
                                ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                    >
                        <Inbox className="h-4 w-4" />
                        <span>{t('crm.quoteRequests.title')}</span>
                        {(newQuotesCount > 0 || quoteRequests.length > 0) && (
                            <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-slate-900/10 text-slate-900 font-bold">
                                {newQuotesCount > 0 ? newQuotesCount : quoteMeta?.total ?? quoteRequests.length}
                            </span>
                        )}
                    </button>
                </div>
                {activeSection === 'leads' && <div className="flex items-center gap-2">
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
                </div>}
            </div>
            {activeSection === 'quoteRequests' ? (
                <>
                    <div className="space-y-3">
                        {isLoadingQuotes ? (
                            <TableSkeleton rows={4} columns={4} />
                        ) : quoteRequests.length === 0 ? (
                            <EmptyState icon="inbox" title={t('crm.quoteRequests.empty')} />
                        ) : (
                            quoteRequests.map((req) => (
                                <div key={req.id} className="rounded-[var(--radius-sm)] border border-[var(--border)] p-4 bg-slate-50/50 space-y-3">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-semibold text-slate-900">{req.requesterName}</span>
                                                {req.requesterCompany && (
                                                    <span className="text-xs px-2 py-0.5 rounded bg-slate-200 text-slate-700 font-medium">
                                                        {req.requesterCompany}
                                                    </span>
                                                )}
                                                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                                                    req.status === 'QUOTED'
                                                        ? 'bg-emerald-100 text-emerald-800'
                                                        : req.status === 'IN_PROGRESS'
                                                            ? 'bg-amber-100 text-amber-800'
                                                            : 'bg-blue-100 text-blue-800'
                                                }`}>
                                                    {req.status}
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-500 mt-1">
                                                {req.requesterEmail} · {req.requesterPhone || '—'} · {new Date(req.createdAt).toLocaleString()}
                                            </p>
                                            {req.notes && <p className="text-xs text-slate-700 mt-2 whitespace-pre-line">{req.notes}</p>}
                                        </div>
                                        {!readOnly && (
                                            <div className="flex items-center gap-2">
                                                {(req.contact || req.lead) && (
                                                    <button
                                                        type="button"
                                                        onClick={() => openProformaFromQuote(req)}
                                                        className="inline-flex items-center gap-1.5 h-8 px-3 bg-[var(--brand)] text-[var(--brand-foreground)] text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)]"
                                                    >
                                                        <FileText className="h-3.5 w-3.5" />
                                                        <span>{t('crm.quoteRequests.createProforma')}</span>
                                                    </button>
                                                )}
                                                {req.status === 'NEW' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => updateQuoteStatus({ id: req.id, status: 'IN_PROGRESS' })}
                                                        className="h-8 px-2.5 border border-[var(--border)] bg-white text-xs font-medium text-slate-700 rounded-[var(--radius-sm)] hover:bg-slate-100"
                                                    >
                                                        {t('crm.quoteRequests.markInProgress')}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    {req.items.length > 0 && (
                                        <div className="border-t border-[var(--border)] pt-2.5 space-y-1.5">
                                            {req.items.map((item) => (
                                                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white border border-[var(--border)] rounded px-3 py-2">
                                                    <div>
                                                        <span className="font-semibold text-slate-800">
                                                            {item.quantity} × {item.product?.name || item.productId}
                                                        </span>
                                                        {item.specValues && Object.keys(item.specValues).length > 0 && (
                                                            <span className="text-slate-500 ml-2">
                                                                ({Object.entries(item.specValues).map(([k, v]) => `${k}: ${String(v)}`).join(' · ')})
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-3">
                                                    {!readOnly && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openQuoteFromRequest(req, item)}
                                                            className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline"
                                                        >
                                                            <Calculator className="h-3 w-3" />
                                                            <span>{t('crm.quoteRequests.createQuote')}</span>
                                                        </button>
                                                    )}
                                                    {item.designFileUrl && (
                                                        <a
                                                            href={getImageUrl(item.designFileUrl)}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                                                        >
                                                            <ExternalLink className="h-3 w-3" />
                                                            <span>{item.designFileName || t('crm.quoteRequests.viewFile')}</span>
                                                        </a>
                                                    )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                    {quoteMeta && <Pagination meta={quoteMeta} onPageChange={setQuotePage} />}
                </>
            ) : (
            <>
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
                                    <EmptyState icon="document" title={t('crm.leads.title')} />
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
            </>
            )}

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
            {quoteFromRequest && (
                <QuoteSheet
                    quoteId={null}
                    prefill={quoteFromRequest}
                    onClose={() => {
                        setQuoteFromRequest(null);
                        void queryClient.invalidateQueries({ queryKey: ['quote-requests'] });
                    }}
                />
            )}
            {quotePrefill && (
                <CreateProformaModal
                    isOpen={!!quotePrefill}
                    onClose={() => setQuotePrefill(null)}
                    initialOriginType={quotePrefill.originType}
                    initialLead={quotePrefill.lead ?? null}
                    initialContact={quotePrefill.contact ?? null}
                    initialItems={quotePrefill.items}
                    initialItemLabels={quotePrefill.itemLabels}
                    initialQuoteRequestId={quotePrefill.quoteRequestId}
                />
            )}
        </div>
    );
};

export default LeadsManagement;
