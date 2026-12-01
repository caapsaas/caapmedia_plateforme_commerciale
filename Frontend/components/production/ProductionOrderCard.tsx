import React from 'react';
import { Order, UserRole } from '../../types';
import { useHasRole } from '../../hooks/useHasRole';
import { useI18n } from '../../i18n';
import { Badge } from '../ui';
import IconStock from '../icons/IconStock';

interface ProductionOrderCardProps {
    order: Order;
    onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
    onWithdrawMaterials: (orderId: string) => void;
    onViewDetails: (order: Order) => void;
    readOnly?: boolean;
}

// "Prélever les matières" : réservé au directeur de production et admin.
// Le Super Admin a accès en lecture seule — pas d'action de terrain.
const WITHDRAW_ROLES = [UserRole.PRODUCTION_DIRECTOR, UserRole.ADMIN];

const ProductionOrderCard: React.FC<ProductionOrderCardProps> = ({ order, onDragStart, onWithdrawMaterials, onViewDetails, readOnly = false }) => {
    const { t } = useI18n();
    const { hasRole } = useHasRole();

    const itemSummary = (order.orderItems ?? []).map(item => `${item.quantity}x ${item.product?.name ?? item.productName ?? '—'}`).join(', ');

    return (
        <div
            draggable={!readOnly}
            onDragStart={readOnly ? undefined : onDragStart}
            onClick={() => onViewDetails(order)}
            className={`px-3 py-3 hover:bg-slate-50 ${readOnly ? 'cursor-pointer' : 'cursor-grab'}`}
        >
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onViewDetails(order); }}
                className="break-words text-left text-[13px] font-medium text-slate-900 hover:underline"
            >
                {order.customerName}
            </button>
            <p className="break-all text-xs text-slate-500">{order.id}</p>
            {order.isPaused && (
                <Badge size="sm" variant="warning" className="mt-1">
                    {t('workshop.paused')} : {t(`workshop.pauseReasons.${order.pauseReasonType ?? 'OTHER'}`)}
                </Badge>
            )}
            <p className="text-xs text-slate-500 mt-2 truncate" title={itemSummary}>
                {itemSummary}
            </p>
            {!readOnly && hasRole(WITHDRAW_ROLES) && (
                <button
                    onClick={(e) => { e.stopPropagation(); onWithdrawMaterials(order.id); }}
                    className="mt-3 w-full flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-semibold bg-slate-100 text-slate-600 rounded-md hover:bg-slate-200 transition-colors"
                >
                    <IconStock className="h-3.5 w-3.5" />
                    {t('stockMovements.withdraw.title')}
                </button>
            )}
        </div>
    );
};

export default ProductionOrderCard;
