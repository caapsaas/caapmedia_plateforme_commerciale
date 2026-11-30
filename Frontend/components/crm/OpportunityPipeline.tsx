import React, { useMemo, useState } from 'react';
import { Subsidiary, Contact, Opportunity, User, OpportunityStage, Product, Account} from '../../types';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import IconPlus from '../icons/IconPlus';
import OpportunityCard from './OpportunityCard';
import OpportunityFormModal from './OpportunityFormModal';
import { Button, TabBar } from '../ui';
import { getApiErrorMessage } from '../../utils/apiError';

interface OpportunityPipelineProps {
    readOnly?: boolean;
    subsidiary: Subsidiary;
    currentUser: User;
    clients: Contact[];
    allClients: Contact[]; // To select any client when creating opps
    produits : Product[];
    allProducts: Product[];
    accounts: Account[];
    opportunities: Opportunity[];
    onSaveOpportunity: (data: (Omit<Opportunity, 'id'> & { id?: string }) | (Partial<Opportunity> & { id: string })) => Promise<unknown>;
    onUpdateOpportunityStage: (oppId: string, newStage: OpportunityStage) => Promise<unknown>;
    onWinOpportunity: (opportunity: Opportunity) => Promise<unknown>;
}

const STAGES = Object.values(OpportunityStage);
const CLOSED_STAGES = [OpportunityStage.WON, OpportunityStage.LOST];

const sumValues = (opportunities: Opportunity[]) =>
    opportunities.reduce((sum, { opportunityValue }) => sum + Number(opportunityValue), 0);

interface StageColumnProps {
    stage: OpportunityStage;
    opportunities: Opportunity[];
    clientNames: Map<string, string>;
    /** Sur mobile, une seule étape est affichée à la fois. */
    isMobileActive: boolean;
    onOpen: (opportunity: Opportunity) => void;
    onMove?: (opportunityId: string, stage: OpportunityStage) => void;
}

const StageColumn: React.FC<StageColumnProps> = ({ stage, opportunities, clientNames, isMobileActive, onOpen, onMove }) => {
    const { t, formatCurrency } = useI18n();
    const [isDropTarget, setIsDropTarget] = useState(false);

    return (
        <section
            aria-label={t(`crm.opportunity.stages.${stage}`)}
            className={`${isMobileActive ? 'block' : 'hidden'} min-w-0 lg:block ${isDropTarget ? 'bg-[#F4FCE3]' : ''}`}
            onDragOver={onMove && (event => { event.preventDefault(); setIsDropTarget(true); })}
            onDragLeave={onMove && (event => {
                // Passer d'un enfant à l'autre ne fait pas quitter la colonne.
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDropTarget(false);
            })}
            onDrop={onMove && (event => {
                event.preventDefault();
                setIsDropTarget(false);
                onMove(event.dataTransfer.getData('opportunityId'), stage);
            })}
        >
            <header className="border-b border-[var(--border)] bg-slate-50 px-3 py-2.5">
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <h4 className="truncate font-semibold text-slate-900">{t(`crm.opportunity.stages.${stage}`)}</h4>
                    <span className="tabular-nums text-slate-500">{opportunities.length}</span>
                </div>
                <p className="text-xs tabular-nums text-slate-500">{formatCurrency(sumValues(opportunities))}</p>
            </header>
            {opportunities.length === 0 ? (
                <p className="px-3 py-6 text-xs text-slate-500">{t('pipelineBoard.empty')}</p>
            ) : (
                <ul className="max-h-[65vh] divide-y divide-[var(--border)] overflow-y-auto">
                    {opportunities.map(opportunity => (
                        <OpportunityCard
                            key={opportunity.id}
                            opportunity={opportunity}
                            clientName={clientNames.get(opportunity.contactId) ?? t('common.notAvailable')}
                            onOpen={() => onOpen(opportunity)}
                            onMove={onMove && (target => onMove(opportunity.id, target))}
                        />
                    ))}
                </ul>
            )}
        </section>
    );
};

const OpportunityPipeline: React.FC<OpportunityPipelineProps> = ({
    readOnly = false,
    opportunities = [],
    allProducts = [],
    allClients = [],
    accounts = [],
    ...props
}) => {
    const { t, formatCurrency } = useI18n();
    const { success, error } = useToast();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [mobileStage, setMobileStage] = useState(OpportunityStage.QUALIFICATION);

    const clientNames = useMemo(
        () => new Map(allClients.map(client => [client.id, client.contactName])),
        [allClients],
    );
    // Les échéances les plus proches en premier.
    const byStage = useMemo(() => {
        const sorted = [...opportunities].sort((a, b) => (a.closeDate ?? '').localeCompare(b.closeDate ?? ''));
        return new Map(STAGES.map(stage => [stage, sorted.filter(o => o.stage === stage)]));
    }, [opportunities]);
    const openOpportunities = opportunities.filter(o => !CLOSED_STAGES.includes(o.stage));
    const [editingOpportunity, setEditingOpportunity] = useState<Opportunity | null>(null);

    const handleOpenAddModal = () => {
        setEditingOpportunity(null);
        setIsModalOpen(true);
    };

    const handleOpenEditModal = (opportunity: Opportunity) => {
        setEditingOpportunity(opportunity);
        setIsModalOpen(true);
    };

    // ✅ Correction ici : on adapte le type du paramètre pour correspondre à la modal
    const handleSave = async (data: Omit<Opportunity, 'id' | 'subsidiaryId' | 'userId' | 'products'> & {
        opportunityName: string;
        contactId: string;
        accountId: string;
        opportunityValue: number;
        stage: OpportunityStage;
        closeDate: string;
        productIds: string[];
    }) => {
        try {
            // 1. Convertir la date 'YYYY-MM-DD' en format ISO-8601 complet que Prisma peut comprendre.
            // Ensure the date is always a valid ISO string, even if it's already one.
            const isoCloseDate = data.closeDate.includes('T')
                ? data.closeDate
                : new Date(data.closeDate).toISOString();


            // 2. Construire l'objet à sauvegarder avec la date corrigée et les productIds.
            // Le backend s'attend à recevoir `productIds`, pas `products`.
            const saveData = {
                ...data,
                closeDate: isoCloseDate,
                id: editingOpportunity?.id,
            } as (Omit<Opportunity, 'id'> & { id?: string }) | (Partial<Opportunity> & { id: string });

            // Le type `Partial<Opportunity>` est utilisé pour la mutation, même si le payload final est un DTO.
            // L'assertion de type ci-dessus garantit que nous envoyons la bonne structure.
            await props.onSaveOpportunity(saveData);
            
            // Afficher un toast de succès uniquement si la sauvegarde a réussi
            if (editingOpportunity) {
                success('Opportunité mise à jour', `${data.opportunityName} a été mise à jour avec succès`);
            } else {
                success('Opportunité créée', `${data.opportunityName} a été créée avec succès`);
            }
            
            setIsModalOpen(false);
        } catch (err) {
            error(getApiErrorMessage(err, t('pipelineBoard.error')));
        }
    };

    const handleMove = async (opportunityId: string, newStage: OpportunityStage) => {
        const opportunity = opportunities.find(o => o.id === opportunityId);
        if (!opportunity || opportunity.stage === newStage) return;
        try {
            if (newStage === OpportunityStage.WON) {
                await props.onWinOpportunity(opportunity);
            } else {
                await props.onUpdateOpportunityStage(opportunityId, newStage);
            }
            success(t('pipelineBoard.moved'), `${opportunity.opportunityName} : ${t(`crm.opportunity.stages.${newStage}`)}`);
        } catch (err) {
            error(getApiErrorMessage(err, t('pipelineBoard.error')));
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">
                    {t('pipelineBoard.open')} : <strong className="text-slate-900">{openOpportunities.length}</strong>
                    {' · '}
                    <strong className="tabular-nums text-slate-900">{formatCurrency(sumValues(openOpportunities))}</strong>
                </p>
                {!readOnly && (
                    <Button leftIcon={<IconPlus className="h-4 w-4" />} onClick={handleOpenAddModal}>
                        {t('crm.pipeline.addOpportunity')}
                    </Button>
                )}
            </div>

            <TabBar<OpportunityStage>
                className="lg:hidden"
                active={mobileStage}
                onChange={setMobileStage}
                tabs={STAGES.map(stage => ({
                    value: stage,
                    label: t(`crm.opportunity.stages.${stage}`),
                    badge: byStage.get(stage)?.length ?? 0,
                }))}
            />

            <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-white lg:grid lg:grid-cols-5 lg:divide-x lg:divide-[var(--border)]">
                {STAGES.map(stage => (
                    <StageColumn
                        key={stage}
                        stage={stage}
                        opportunities={byStage.get(stage) ?? []}
                        clientNames={clientNames}
                        isMobileActive={stage === mobileStage}
                        onOpen={handleOpenEditModal}
                        onMove={readOnly ? undefined : handleMove}
                    />
                ))}
            </div>

            {isModalOpen && (
                <OpportunityFormModal
                    readOnly={readOnly}
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    onSave={handleSave}
                    opportunity={editingOpportunity}
                    subsidiaryId={props.subsidiary.id}
                    products={allProducts}
                />
            )}
        </div>
    );
};

export default OpportunityPipeline;
