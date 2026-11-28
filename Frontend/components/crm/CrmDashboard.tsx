import React, { useMemo } from 'react';
import { Subsidiary, Contact, Interaction, CrmTask, CrmTaskStatus, Opportunity, OpportunityStage } from '../../types';
import { useI18n } from '../../i18n';
import IconFunnel from '../icons/IconFunnel';
import IconClipboardCheck from '../icons/IconClipboardCheck';
import IconChatBubbleLeftRight from '../icons/IconChatBubbleLeftRight';
import EmptyState from '../ui/EmptyState';
import { ErpKpiCard } from '../ui';
import { Briefcase, Target, TrendingUp } from 'lucide-react';

interface CrmDashboardProps {
    subsidiary: Subsidiary;
    contacts: Contact[];
    interactions: Interaction[];
    crmTasks: CrmTask[];
    opportunities: Opportunity[];
    onUpdateTaskStatus: (taskId: string, status: CrmTaskStatus) => void;
    readOnly?: boolean;
}

// `task.dueDate` était affiché brut (ISO) au lieu d'une date localisée.
const fmtDate = (date?: string | null, language = 'fr') => {
    if (!date) return '—';
    const d = new Date(date);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString(language);
};

const FUNNEL_STAGES: { key: OpportunityStage; color: string }[] = [
    { key: OpportunityStage.QUALIFICATION, color: '#6366f1' },
    { key: OpportunityStage.PROPOSAL,      color: '#f59e0b' },
    { key: OpportunityStage.NEGOTIATION,   color: '#f97316' },
    { key: OpportunityStage.WON,           color: '#22c55e' },
    { key: OpportunityStage.LOST,          color: '#ef4444' },
];

const CrmDashboard: React.FC<CrmDashboardProps> = ({
    contacts,
    interactions,
    crmTasks,
    opportunities,
    onUpdateTaskStatus,
    readOnly = false,
}) => {
    const { t, formatCurrency, language } = useI18n();

    const kpis = useMemo(() => {
        const active = opportunities.filter(
            o => o.stage !== OpportunityStage.WON && o.stage !== OpportunityStage.LOST,
        );
        const won = opportunities.filter(o => o.stage === OpportunityStage.WON);
        const closed = opportunities.filter(
            o => o.stage === OpportunityStage.WON || o.stage === OpportunityStage.LOST,
        );
        const pipelineValue = active.reduce((sum, o) => sum + o.opportunityValue, 0);
        const conversionRate = closed.length > 0 ? (won.length / closed.length) * 100 : 0;
        const newOpportunities = active.length;
        return { pipelineValue, conversionRate, newOpportunities };
    }, [opportunities]);

    const funnelData = useMemo(() => {
        const maxCount = Math.max(
            ...FUNNEL_STAGES.map(s => opportunities.filter(o => o.stage === s.key).length),
            1,
        );
        return FUNNEL_STAGES.map(s => ({
            ...s,
            count: opportunities.filter(o => o.stage === s.key).length,
            width: (opportunities.filter(o => o.stage === s.key).length / maxCount) * 100,
        }));
    }, [opportunities]);

    const pendingTasks = useMemo(
        () => crmTasks.filter(task => task.status !== CrmTaskStatus.DONE).slice(0, 8),
        [crmTasks],
    );

    const recentInteractions = useMemo(() => interactions.slice(0, 8), [interactions]);

    const contactMap = useMemo(
        () => new Map(contacts.map(c => [c.id, c.contactName])),
        [contacts],
    );

    return (
        <div className="space-y-5">
            {/* KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ErpKpiCard
                    label={t('crm.dashboard.pipelineValue')}
                    value={formatCurrency(kpis.pipelineValue)}
                    icon={<Briefcase className="w-5 h-5" />}
                    tone="indigo"
                    hint="Opportunités ouvertes"
                />
                <ErpKpiCard
                    label={t('crm.dashboard.conversionRate')}
                    value={`${kpis.conversionRate.toFixed(1)}%`}
                    icon={<TrendingUp className="w-5 h-5" />}
                    tone="emerald"
                    hint="Affaires gagnées vs closes"
                />
                <ErpKpiCard
                    label={t('crm.dashboard.newOpportunities')}
                    value={kpis.newOpportunities.toString()}
                    icon={<Target className="w-5 h-5" />}
                    tone="lime"
                    hint="En cours de traitement"
                />
            </div>

            {/* Funnel + Tasks */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
                {/* Sales Funnel */}
                <div className="lg:col-span-3 bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
                    <h3 className="text-[13px] font-semibold mb-4 text-slate-900 flex items-center gap-2">
                        <IconFunnel className="h-4 w-4 text-slate-500" />
                        {t('crm.dashboard.salesFunnel')}
                    </h3>
                    {opportunities.length === 0 ? (
                        <EmptyState icon="document" title={t('common.noData')} />
                    ) : (
                        <div className="space-y-4">
                            {funnelData.map(stage => (
                                <div key={stage.key}>
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-sm font-medium text-slate-600">
                                            {t(`crm.opportunity.stages.${stage.key}`)}
                                        </span>
                                        <span className="text-sm font-bold text-slate-700">
                                            {stage.count}
                                        </span>
                                    </div>
                                    <div className="w-full bg-slate-100 rounded-full h-3">
                                        <div
                                            className="h-3 rounded-full transition-all duration-500"
                                            style={{
                                                width: `${stage.width}%`,
                                                backgroundColor: stage.color,
                                            }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Pending Tasks */}
                <div className="lg:col-span-2 bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
                    <h3 className="text-[13px] font-semibold mb-4 text-slate-900 flex items-center gap-2">
                        <IconClipboardCheck className="h-4 w-4 text-slate-500" />
                        {t('crm.dashboard.myTasks')}
                    </h3>
                    {pendingTasks.length === 0 ? (
                        <EmptyState icon="document" title={t('common.noData')} />
                    ) : (
                        <ul className="space-y-2.5 overflow-y-auto max-h-72">
                            {pendingTasks.map(task => (
                                <li
                                    key={task.id}
                                    className="flex items-start justify-between p-2.5 bg-slate-50/70 border border-[var(--border)] rounded-[var(--radius-md)] gap-2"
                                >
                                    <div className="min-w-0">
                                        <p className="font-medium text-xs text-slate-900 truncate">{task.title}</p>
                                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                            {contactMap.get(task.contactId) ?? '—'} · {fmtDate(task.dueDate, language)}
                                        </p>
                                    </div>
                                    {!readOnly && (
                                        <button
                                            onClick={() => onUpdateTaskStatus(task.id, CrmTaskStatus.DONE)}
                                            className="shrink-0 text-xs font-semibold text-emerald-600 hover:underline cursor-pointer"
                                        >
                                            {t('crm.tasks.complete')}
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            {/* Recent Activity */}
            <div className="bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
                <h3 className="text-[13px] font-semibold mb-4 text-slate-900 flex items-center gap-2">
                    <IconChatBubbleLeftRight className="h-4 w-4 text-slate-500" />
                    {t('crm.dashboard.recentActivity')}
                </h3>
                {recentInteractions.length === 0 ? (
                    <EmptyState icon="inbox" title={t('common.noData')} />
                ) : (
                    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {recentInteractions.map(interaction => (
                            <li
                                key={interaction.id}
                                className="text-sm border-l-4 border-slate-200 pl-3 py-1"
                            >
                                <p className="font-semibold text-slate-700">
                                    {t(`crm.interactions.types.${interaction.type ?? 'OTHER'}`)}
                                    {contactMap.get(interaction.contactId)
                                        ? ` · ${contactMap.get(interaction.contactId)}`
                                        : ''}
                                </p>
                                {interaction.notes && (
                                    <p className="text-slate-600 truncate text-xs">{interaction.notes}</p>
                                )}
                                <p className="text-xs text-slate-400 mt-0.5">
                                    {new Date(interaction.date).toLocaleString()}
                                </p>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
};

export default CrmDashboard;
