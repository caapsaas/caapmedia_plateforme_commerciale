import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Order, OrderControls, OrderStatus, ProductionStatus, UserRole } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import {
    decideOrderMargin,
    respondToOrderBat,
    submitOrderBat,
    waiveOrderDeposit,
} from '../../services/apiE-commerce/apiOrders';
import { BACKEND_ORIGIN } from '../../services/apiConfig';
import { getApiErrorMessage } from '../../utils/apiError';
import { isSuperAdmin as hasSuperAdminRole } from '../../utils/isSuperAdmin';

const BAT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp';
const MAX_REASON_LENGTH = 500;
const FINANCE_ROLES = [UserRole.ADMIN, UserRole.FINANCIAL_DIRECTOR];
const BAT_ROLES = [UserRole.ADMIN, UserRole.COMMERCIAL, UserRole.PRODUCTION_DIRECTOR];
const BEFORE_PRODUCTION = [OrderStatus.NEW, OrderStatus.PENDING_VALIDATION];

type Tone = 'ok' | 'pending' | 'blocked';
const TONES: Record<Tone, string> = {
    ok: 'bg-green-100 text-green-800',
    pending: 'bg-amber-100 text-amber-800',
    blocked: 'bg-red-100 text-red-700',
};

const primaryButton = 'px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-semibold hover:bg-slate-700 disabled:opacity-50';
const dangerButton = 'px-3 py-2 rounded-lg border border-red-300 text-red-600 text-xs font-semibold hover:bg-red-50 disabled:opacity-50';

const ControlCard: React.FC<{ title: string; status: string; tone: Tone; children?: React.ReactNode }> = ({ title, status, tone, children }) => (
    <div className="rounded-lg border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-slate-800">{title}</span>
            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${TONES[tone]}`}>{status}</span>
        </div>
        {children}
    </div>
);

interface ReasonFormProps {
    label: string;
    disabled: boolean;
    approveLabel: string;
    rejectLabel?: string;
    onDecide: (approved: boolean, reason: string) => void;
}

const ReasonForm: React.FC<ReasonFormProps> = ({ label, disabled, approveLabel, rejectLabel, onDecide }) => {
    const [reason, setReason] = useState('');
    const trimmed = reason.trim();
    const isLocked = disabled || !trimmed;
    return (
        <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600">
                {label}
                <textarea
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    maxLength={MAX_REASON_LENGTH}
                    rows={2}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800"
                />
            </label>
            <div className="flex flex-wrap gap-2">
                <button type="button" className={primaryButton} disabled={isLocked} onClick={() => onDecide(true, trimmed)}>
                    {approveLabel}
                </button>
                {rejectLabel && (
                    <button type="button" className={dangerButton} disabled={isLocked} onClick={() => onDecide(false, trimmed)}>
                        {rejectLabel}
                    </button>
                )}
            </div>
        </div>
    );
};

/** Acompte, marge et BAT : ce qui bloque la commande et comment la débloquer. */
const OrderControlsSection: React.FC<{ order: Order }> = ({ order }) => {
    const { t, formatCurrency } = useI18n();
    const { user } = useAuth();
    const toast = useToast();
    const queryClient = useQueryClient();
    // L'appelant garde un instantané de la commande : on y superpose la réponse serveur.
    const [updates, setUpdates] = useState<Partial<OrderControls>>({});
    const controls = { ...order, ...updates };

    const { mutate, isPending } = useMutation({
        mutationFn: (action: () => Promise<OrderControls>) => action(),
        onSuccess: result => {
            setUpdates(result);
            toast.success(t('orderControls.saved'));
            for (const key of ['orders', 'productionOrders', 'pendingValidationOrders']) {
                void queryClient.invalidateQueries({ queryKey: [key] });
            }
        },
        onError: error => toast.error(getApiErrorMessage(error, t('orderControls.error'))),
    });

    const role = user?.activeRole ?? user?.userRole;
    const isSuperAdmin = hasSuperAdminRole(user);
    const hasRole = (roles: UserRole[]) => !isSuperAdmin && !!role && roles.includes(role);
    const beforeProduction = BEFORE_PRODUCTION.includes(order.status);

    const required = Number(controls.requiredDepositAmount ?? 0);
    const depositMet = Number(order.amountPaid) >= required;
    const marginStatus = controls.marginStatus ?? 'OK';
    const marginBlocked = marginStatus === 'PENDING_APPROVAL' || marginStatus === 'REJECTED';
    const batStatus = controls.batStatus ?? 'NONE';
    const batFileUrl = controls.batFileUrl;

    const canWaive = beforeProduction && hasRole(FINANCE_ROLES);
    const canDecideMargin = beforeProduction && (isSuperAdmin || hasRole(FINANCE_ROLES));
    const canHandleBat = hasRole(BAT_ROLES) && (beforeProduction || order.status === OrderStatus.IN_PRODUCTION);
    const canSubmitBat = canHandleBat && order.productionStatus === ProductionStatus.PREPRESS;

    return (
        <div className="space-y-3">
            {required > 0 && (
                <ControlCard
                    title={t('orderControls.deposit')}
                    status={t(`orderControls.depositStatus.${controls.depositWaived ? 'waived' : depositMet ? 'met' : 'missing'}`)}
                    tone={controls.depositWaived || depositMet ? 'ok' : 'blocked'}
                >
                    <p className="text-sm text-slate-600">
                        {formatCurrency(Number(order.amountPaid))} / {formatCurrency(required)}
                    </p>
                    {controls.depositWaiverReason && <p className="text-xs text-slate-500">{controls.depositWaiverReason}</p>}
                    {canWaive && !depositMet && !controls.depositWaived && (
                        <ReasonForm
                            label={t('orderControls.waiverReason')}
                            approveLabel={t('orderControls.waive')}
                            disabled={isPending}
                            onDecide={(_approved, reason) => mutate(() => waiveOrderDeposit(order.id, reason))}
                        />
                    )}
                </ControlCard>
            )}

            <ControlCard
                title={t('orderControls.margin')}
                status={t(`orderControls.marginStatus.${marginStatus}`)}
                tone={!marginBlocked ? 'ok' : marginStatus === 'REJECTED' ? 'blocked' : 'pending'}
            >
                {order.marginAlertOverMax && <p className="text-xs text-amber-700">{t('orderControls.marginOverMax')}</p>}
                {controls.marginApprovalReason && <p className="text-xs text-slate-500">{controls.marginApprovalReason}</p>}
                {canDecideMargin && marginBlocked && (
                    <ReasonForm
                        label={t('orderControls.marginReason')}
                        approveLabel={t('orderControls.approve')}
                        rejectLabel={t('orderControls.reject')}
                        disabled={isPending}
                        onDecide={(approved, reason) => mutate(() => decideOrderMargin(order.id, approved, reason))}
                    />
                )}
            </ControlCard>

            {(batStatus !== 'NONE' || canSubmitBat) && (
                <ControlCard
                    title={t('orderControls.bat')}
                    status={t(`orderControls.batStatus.${batStatus}`)}
                    tone={batStatus === 'VALIDATED' || batStatus === 'NONE' ? 'ok' : batStatus === 'REJECTED' ? 'blocked' : 'pending'}
                >
                    {batFileUrl && (
                        <a
                            href={`${BACKEND_ORIGIN}${batFileUrl}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm text-blue-700 underline break-all"
                        >
                            {controls.batFileName || t('orderControls.viewBat')}
                        </a>
                    )}
                    {controls.batRejectionReason && <p className="text-xs text-red-700">{controls.batRejectionReason}</p>}
                    {canSubmitBat && (
                        <label className="block text-xs font-medium text-slate-600">
                            {t('orderControls.uploadBat')}
                            <input
                                type="file"
                                accept={BAT_ACCEPT}
                                disabled={isPending}
                                className="mt-1 block w-full text-sm"
                                onChange={e => {
                                    const file = e.target.files?.[0];
                                    // Permet de renvoyer le même fichier après une erreur.
                                    e.target.value = '';
                                    if (file) mutate(() => submitOrderBat(order.id, file));
                                }}
                            />
                        </label>
                    )}
                    {canHandleBat && batStatus === 'TO_VALIDATE' && batFileUrl && (
                        <ReasonForm
                            key={batFileUrl}
                            label={t('orderControls.batReason')}
                            approveLabel={t('orderControls.batApprove')}
                            rejectLabel={t('orderControls.batReject')}
                            disabled={isPending}
                            onDecide={(approved, reason) =>
                                mutate(() => respondToOrderBat(order.id, { approved, reason, batFileUrl }))
                            }
                        />
                    )}
                </ControlCard>
            )}
        </div>
    );
};

export default OrderControlsSection;
