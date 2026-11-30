import React from 'react';
import { Opportunity, OpportunityStage } from '../../types';
import { useI18n } from '../../i18n';
import { RowActionMenu } from '../ui';

const CLOSED_STAGES = [OpportunityStage.WON, OpportunityStage.LOST];

interface OpportunityCardProps {
    opportunity: Opportunity;
    clientName: string;
    onOpen: () => void;
    /** Absent en lecture seule. */
    onMove?: (stage: OpportunityStage) => void;
}

const isOverdue = ({ closeDate, stage }: Opportunity) => {
    if (!closeDate || CLOSED_STAGES.includes(stage)) return false;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return new Date(closeDate) < startOfToday;
};

const OpportunityCard: React.FC<OpportunityCardProps> = ({ opportunity, clientName, onOpen, onMove }) => {
    const { t, formatCurrency, language } = useI18n();
    const { closeDate, id, opportunityName, opportunityValue, stage } = opportunity;
    const overdue = isOverdue(opportunity);

    return (
        <li
            draggable={!!onMove}
            onDragStart={event => event.dataTransfer.setData('opportunityId', id)}
            className={`px-3 py-3 hover:bg-slate-50 ${onMove ? 'lg:cursor-grab' : ''}`}
        >
            <div className="flex items-start justify-between gap-1">
                <button
                    type="button"
                    onClick={onOpen}
                    className="min-w-0 break-words text-left text-[13px] font-medium text-slate-900 hover:underline"
                >
                    {opportunityName}
                </button>
                {onMove && (
                    <RowActionMenu
                        label={`${t('pipelineBoard.move')} ${opportunityName}`}
                        items={Object.values(OpportunityStage)
                            .filter(target => target !== stage)
                            .map(target => ({
                                id: target,
                                label: t(`crm.opportunity.stages.${target}`),
                                onClick: () => onMove(target),
                            }))}
                    />
                )}
            </div>
            <p className="truncate text-xs text-slate-500">{clientName}</p>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                <span className="font-semibold tabular-nums text-slate-900">{formatCurrency(opportunityValue)}</span>
                {closeDate && (
                    <span className={overdue ? 'text-red-700' : 'text-slate-500'}>
                        {overdue && `${t('pipelineBoard.overdue')} `}
                        {new Date(closeDate).toLocaleDateString(language, { day: 'numeric', month: 'short' })}
                    </span>
                )}
            </div>
        </li>
    );
};

export default OpportunityCard;
