import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import { getStaffOrderById, runWorkshopAction, WorkshopAction } from '../../services/apiE-commerce/apiOrders';
import { createSavTicket } from '../../services/apiE-commerce/apiSav';
import { getEquipments } from '../../services/apiMaintenance/apiEquipment';
import { Order, OrderStatus, ProductionPauseReason, ProductionStatus, UserRole } from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import { Badge, Button, ErpSelect } from '../ui';

const MAX_REASON_LENGTH = 500;
const STAGES = [
    ProductionStatus.PREPRESS,
    ProductionStatus.PRINTING,
    ProductionStatus.FINISHING,
    ProductionStatus.READY_FOR_DELIVERY,
];
const BEFORE_PRODUCTION = [OrderStatus.NEW, OrderStatus.PENDING_VALIDATION];
const IN_WORKSHOP = [OrderStatus.IN_PRODUCTION, OrderStatus.PENDING_DELIVERY];
const AFTER_DELIVERY = [OrderStatus.DELIVERED, OrderStatus.COMPLETED, OrderStatus.SAV];
const PRODUCTION_ROLES = [UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR];

type FormAction = 'revision' | 'resubmit' | 'pause' | 'resume' | 'demote' | 'reassign' | 'sav';

/** Mêmes conditions que le serveur, qui reste seul décisionnaire. */
const getAvailableActions = (order: Order, role: UserRole): FormAction[] => {
    const isProduction = PRODUCTION_ROLES.includes(role);
    const isPaused = !!order.isPaused;
    const inWorkshop = IN_WORKSHOP.includes(order.status);
    const beforeProduction = BEFORE_PRODUCTION.includes(order.status);
    const rules: [FormAction, boolean][] = [
        ['revision', isProduction && beforeProduction],
        ['resubmit', order.status === OrderStatus.NEEDS_REVISION
            && [UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.CAISSIER].includes(role)],
        ['resume', isProduction && isPaused],
        ['pause', isProduction && inWorkshop && !isPaused],
        ['demote', isProduction && inWorkshop && !isPaused && STAGES.indexOf(order.productionStatus) > 0],
        ['reassign', isProduction && (beforeProduction || order.status === OrderStatus.IN_PRODUCTION)],
        ['sav', (isProduction || role === UserRole.COMMERCIAL) && AFTER_DELIVERY.includes(order.status)],
    ];
    return rules.filter(([, isAllowed]) => isAllowed).map(([action]) => action);
};

interface WorkshopActionsSectionProps {
    order: Order;
    /** L'appelant garde un instantané de la commande : on referme après une action. */
    onDone: () => void;
}

const WorkshopActionsSection: React.FC<WorkshopActionsSectionProps> = ({ order, onDone }) => {
    const { t } = useI18n();
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    const [action, setAction] = useState<FormAction | null>(null);
    const [choice, setChoice] = useState('');
    const [stepId, setStepId] = useState('');
    const [reason, setReason] = useState('');

    const role = user?.activeRole ?? user?.userRole;
    const actions = role && !isSuperAdmin(user) ? getAvailableActions(order, role) : [];
    const isReassigning = action === 'reassign';

    // Les listes de commandes ne contiennent pas les étapes machine.
    const { data: details, isError: detailsFailed } = useQuery({
        queryKey: ['orders', 'staff', order.id],
        queryFn: () => getStaffOrderById(order.id),
        enabled: isReassigning,
    });
    const { data: equipments = [], isError: equipmentsFailed } = useQuery({
        queryKey: ['equipments', 'reassign'],
        queryFn: () => getEquipments(),
        enabled: isReassigning,
    });

    const { mutate, isPending } = useMutation({
        mutationFn: (run: () => Promise<unknown>) => run(),
        onSuccess: () => {
            toast.success(t('workshop.saved'));
            for (const key of ['orders', 'productionOrders', 'pendingValidationOrders', 'sav-tickets']) {
                void queryClient.invalidateQueries({ queryKey: [key] });
            }
            onDone();
        },
        onError: error => toast.error(getApiErrorMessage(error, t('workshop.error'))),
    });

    const selectAction = (next: FormAction | null) => {
        setAction(next);
        setChoice('');
        setStepId('');
        setReason('');
    };

    const trimmed = reason.trim();
    const needsReason = action !== 'resume' && action !== 'resubmit';
    const needsChoice = action === 'pause' || action === 'demote' || isReassigning;
    const isComplete =
        (!needsReason || !!trimmed) && (!needsChoice || !!choice) && (!isReassigning || !!stepId);

    const submit = () => {
        const run = (request: WorkshopAction) => mutate(() => runWorkshopAction(order.id, request));
        switch (action) {
            case 'revision':
                return run({ path: 'send-revision', body: { reason: trimmed } });
            case 'resubmit':
                return run({ path: 'resubmit-revision', body: {} });
            case 'pause':
                return run({ path: 'pause', body: { pauseReasonType: choice as ProductionPauseReason, reason: trimmed } });
            case 'resume':
                return run({ path: 'resume', body: { note: trimmed || undefined } });
            case 'demote':
                return run({ path: 'production-demote', body: { productionStatus: choice as ProductionStatus, reason: trimmed } });
            case 'reassign':
                return run({
                    path: 'reassign-machine',
                    body: { orderItemStepId: stepId, newEquipmentId: choice, reason: trimmed },
                });
            case 'sav':
                return mutate(() => createSavTicket({ orderId: order.id, reason: trimmed }));
        }
    };

    const getChoices = () => {
        if (action === 'pause') {
            return Object.values(ProductionPauseReason).map(value => ({ value: value as string, label: t(`workshop.pauseReasons.${value}`) }));
        }
        if (action === 'demote') {
            return STAGES.slice(0, STAGES.indexOf(order.productionStatus))
                .map(value => ({ value: value as string, label: t(`production.status_${value}`) }));
        }
        return equipments
            .filter(equipment => equipment.status === 'OPERATIONAL' && equipment.isActive !== false)
            .map(equipment => ({ value: equipment.id, label: equipment.equipmentName }));
    };

    const steps = (details?.orderItems ?? []).flatMap(item =>
        (item.productionSteps ?? []).flatMap(step =>
            step.id ? [{ value: step.id, label: `${step.stepOrder}. ${step.equipmentNameSnapshot}` }] : [],
        ),
    );

    if (!actions.length && !order.isPaused && !order.revisionReason) return null;
    return (
        <div className="space-y-3 rounded-lg border border-[var(--border)] p-4">
            {order.isPaused && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                    <Badge variant="warning">{t('workshop.paused')}</Badge>
                    {order.pauseReason}
                </div>
            )}
            {order.revisionReason && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                    <Badge variant="danger">{t('workshop.toCorrect')}</Badge>
                    {order.revisionReason}
                </div>
            )}
            <div className="flex flex-wrap gap-2">
                {actions.map(item => (
                    <Button
                        key={item}
                        size="sm"
                        variant={action === item ? 'primary' : 'outline'}
                        aria-pressed={action === item}
                        onClick={() => selectAction(action === item ? null : item)}
                    >
                        {t(`workshop.actions.${item}`)}
                    </Button>
                ))}
            </div>
            {action && (
                <div className="space-y-3 border-t border-[var(--border)] pt-3">
                    {isReassigning && (detailsFailed || equipmentsFailed) && (
                        <p role="alert" className="text-sm text-red-700">{t('workshop.error')}</p>
                    )}
                    {isReassigning && (
                        <ErpSelect
                            label={t('workshop.step')}
                            ariaLabel={t('workshop.step')}
                            value={stepId}
                            onChange={setStepId}
                            options={steps}
                        />
                    )}
                    {needsChoice && (
                        <ErpSelect
                            label={t(`workshop.choices.${action}`)}
                            ariaLabel={t(`workshop.choices.${action}`)}
                            value={choice}
                            onChange={setChoice}
                            options={getChoices()}
                        />
                    )}
                    {action !== 'resubmit' && (
                        <label className="block text-xs font-medium text-slate-600">
                            {t(needsReason ? 'workshop.reason' : 'workshop.note')}
                            <textarea
                                rows={2}
                                maxLength={MAX_REASON_LENGTH}
                                value={reason}
                                onChange={event => setReason(event.target.value)}
                                className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] px-3 py-2 text-sm"
                            />
                        </label>
                    )}
                    <Button size="sm" disabled={!isComplete || isPending} onClick={submit}>
                        {t('common.confirm')}
                    </Button>
                </div>
            )}
        </div>
    );
};

export default WorkshopActionsSection;
