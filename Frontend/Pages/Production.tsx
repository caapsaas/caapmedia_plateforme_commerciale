import { isSuperAdmin as hasSuperAdminRole } from '../utils/isSuperAdmin';
import { useOrderNotificationSelection } from '../hooks/useOrderNotificationSelection';
import React, { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { OrderStatus, ProductionStatus, Order, UserRole, Subsidiary } from '../types';
import ProductionOrderCard from '../components/production/ProductionOrderCard';
import WithdrawMaterialsModal from '../components/production/WithdrawMaterialsModal';
import ProductionOrderDetailsModal from '../components/production/ProductionOrderDetailsModal';
import MaintenanceTicketsView from '../components/maintenance/MaintenanceTicketsView';
import SavView from '../components/production/SavView';
import ProductionWorkflowManagement from '../components/configuration/ProductionWorkflowManagement';
import ProductionValidationView from '../components/production/ProductionValidationView';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../utils/apiError';
import { getOrders, updateProductionStatus } from '../services/apiE-commerce/apiOrders';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { canManageProduction, canAdvanceProduction, isKanbanOrder } from '../utils/orderWorkflow';
import { ErpSelect, PageHeader, TabBar } from '../components/ui';

type Tab = 'validation' | 'kanban' | 'sav' | 'maintenance' | 'workflows';

const Production: React.FC = () => {
    const { t } = useI18n();
    const { subsidiary, user } = useAuth();
    const queryClient = useQueryClient();
    const toast = useToast();
    const [activeTab, setActiveTab] = useState<Tab>('validation');
    const [draggedOverColumn, setDraggedOverColumn] = useState<ProductionStatus | null>(null);
    const [withdrawOrderId, setWithdrawOrderId] = useState<string | null>(null);
    const notificationSelection = useOrderNotificationSelection('/dashboard/production');
    const [detailsOrder, setDetailsOrder] = useState<Order | null>(null);
    const [kanbanSubsidiaryFilter, setKanbanSubsidiaryFilter] = useState<string>('');

    useEffect(() => {
        if (notificationSelection.order) {
            const order = notificationSelection.order;
            setDetailsOrder(order);
            setActiveTab(order.status === OrderStatus.NEW || order.status === OrderStatus.PENDING_VALIDATION ? 'validation' : 'kanban');
        }
    }, [notificationSelection.order]);

    const activeRole = user?.activeRole ?? user?.userRole;
    const isSuperAdmin = hasSuperAdminRole(user);
    const canEditProduction = !isSuperAdmin && canManageProduction(activeRole);
    const isProductionDirector =
        activeRole === UserRole.PRODUCTION_DIRECTOR ||
        activeRole === UserRole.ADMIN ||
        isSuperAdmin;

    const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
        queryKey: ['subsidiaries-list'],
        queryFn: getSubsidiaries,
        enabled: isSuperAdmin,
    });

    const queryKey = ['productionOrders', isSuperAdmin ? kanbanSubsidiaryFilter : subsidiary?.id];

    const { data: productionOrders = [], isLoading } = useQuery<Order[]>({
        queryKey,
        queryFn: () => getOrders(isSuperAdmin ? { subsidiaryId: kanbanSubsidiaryFilter || undefined } : undefined),
        enabled: isSuperAdmin || !!subsidiary,
        select: (orders) => orders.filter(isKanbanOrder),
    });

    const { mutate: updateStatusMutation, isPending: updateStatusPending } = useMutation({
        mutationFn: updateProductionStatus,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: queryKey });
            queryClient.invalidateQueries({ queryKey: ['orders'] });
        },
        onError: error => toast.error(getApiErrorMessage(error, t('order.workflowError'))),
    });

    const handleDragStart = (e: React.DragEvent<HTMLDivElement>, orderId: string) => {
        e.dataTransfer.setData('orderId', orderId);
    };

    const handleDrop = (e: React.DragEvent<HTMLDivElement>, newStatus: ProductionStatus) => {
        e.preventDefault();
        const orderId = e.dataTransfer.getData('orderId');
        const order = productionOrders.find(o => o.id === orderId);
        if (!canEditProduction || updateStatusPending) return;
        if (order && order.productionStatus !== newStatus) {
            if (!canAdvanceProduction(order, newStatus, activeRole)) {
                toast.warning(t('production.sequenceError'));
                setDraggedOverColumn(null);
                return;
            }
            updateStatusMutation({ orderId, productionStatus: newStatus });
        }
        setDraggedOverColumn(null);
    };

    const handleDragOver = (e: React.DragEvent<HTMLDivElement>, productionStatus: ProductionStatus) => {
        e.preventDefault();
        setDraggedOverColumn(productionStatus);
    };

    const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        setDraggedOverColumn(null);
    };

    const productionColumns: ProductionStatus[] = [
        ProductionStatus.PREPRESS,
        ProductionStatus.PRINTING,
        ProductionStatus.FINISHING,
        ProductionStatus.READY_FOR_DELIVERY,
    ];

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[
                    { label: 'Production & Opérations' },
                    { label: t('production.title') },
                ]}
                title={t('production.title')}
                subtitle={t(activeTab === 'validation' && isProductionDirector ? 'production.validationHelp' : 'production.kanbanHelp')}
            >
                {isProductionDirector && (
                    <TabBar<Tab>
                        active={activeTab}
                        onChange={setActiveTab}
                        tabs={[
                            { value: 'validation', label: 'Validation' },
                            { value: 'kanban', label: 'Kanban production' },
                            { value: 'sav', label: t('sav.title') },
                            { value: 'maintenance', label: t('maintenanceTickets.title') },
                            { value: 'workflows', label: t('configuration.productionWorkflows') },
                        ]}
                    />
                )}
            </PageHeader>

            {/* Vue Validation */}
            {(activeTab === 'validation' && isProductionDirector) && (
                <ProductionValidationView />
            )}

            {activeTab === 'sav' && isProductionDirector && (
                <SavView subsidiaryId={kanbanSubsidiaryFilter || undefined} />
            )}

            {activeTab === 'workflows' && isProductionDirector && <ProductionWorkflowManagement />}

            {activeTab === 'maintenance' && isProductionDirector && (
                <MaintenanceTicketsView
                    subsidiaryId={kanbanSubsidiaryFilter || undefined}
                    readOnly={!canEditProduction}
                />
            )}

            {/* Vue Kanban */}
            {(activeTab === 'kanban' || !isProductionDirector) && (
                <>
                    {/* Filtre filiale kanban — Super Admin uniquement */}
                    {isSuperAdmin && subsidiaries.length > 0 && (
                        <div className="flex items-center gap-3">
                            <ErpSelect
                                ariaLabel="Filtrer par filiale"
                                value={kanbanSubsidiaryFilter}
                                onChange={setKanbanSubsidiaryFilter}
                                options={[
                                    { value: '', label: 'Toutes les filiales' },
                                    ...subsidiaries.map(s => ({ value: s.id, label: s.subsidiaryName })),
                                ]}
                                className="min-w-[190px]"
                            />
                            <span className="text-xs text-slate-400">
                                {productionOrders.length} commande{productionOrders.length !== 1 ? 's' : ''} en production
                            </span>
                        </div>
                    )}
                    {isLoading ? (
                        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-white divide-y divide-[var(--border)] lg:grid lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                            {productionColumns.map(status => (
                                <div key={status} className="min-w-0">
                                    <div className="border-b border-[var(--border)] bg-slate-50 px-3 py-2.5">
                                        <div className="h-4 w-28 bg-slate-200 rounded animate-pulse" />
                                        <div className="h-3 w-16 bg-slate-200 rounded animate-pulse mt-2" />
                                    </div>
                                    <div className="space-y-3 p-3">
                                        {Array.from({ length: 2 }).map((_, i) => (
                                            <div key={i} className="h-12 rounded bg-slate-100 animate-pulse" />
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-white divide-y divide-[var(--border)] lg:grid lg:grid-cols-4 lg:divide-x lg:divide-y-0">
                            {productionColumns.map(status => (
                                <div
                                    key={status}
                                    onDrop={!canEditProduction ? undefined : (e) => handleDrop(e, status)}
                                    onDragOver={!canEditProduction ? undefined : (e) => handleDragOver(e, status)}
                                    onDragLeave={!canEditProduction ? undefined : handleDragLeave}
                                    className={`min-w-0 ${
                                        !isSuperAdmin && draggedOverColumn === status ? 'bg-[#F4FCE3]' : ''
                                    }`}
                                >
                                    <div className="border-b border-[var(--border)] bg-slate-50 px-3 py-2.5">
                                        <h3 className="text-[13px] font-semibold text-slate-900">{t(`production.status_${status}`)}</h3>
                                        <p className="text-xs text-slate-400 mt-0.5">
                                            {productionOrders.filter(o => o.productionStatus === status).length} commande{productionOrders.filter(o => o.productionStatus === status).length !== 1 ? 's' : ''}
                                        </p>
                                    </div>
                                    <div className="max-h-[65vh] divide-y divide-[var(--border)] overflow-y-auto">
                                        {productionOrders.filter(order => order.productionStatus === status).length === 0 ? (
                                            <p className="px-3 py-6 text-xs text-slate-500">{t('production.emptyColumn')}</p>
                                        ) : productionOrders
                                            .filter(order => order.productionStatus === status)
                                            .map(order => (
                                                <ProductionOrderCard
                                                    key={order.id}
                                                    order={order}
                                                    onDragStart={(e) => handleDragStart(e, order.id)}
                                                    onWithdrawMaterials={setWithdrawOrderId}
                                                    onViewDetails={setDetailsOrder}
                                                    readOnly={!canEditProduction || order.status !== OrderStatus.IN_PRODUCTION || updateStatusPending}
                                                />
                                            ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}

            {canEditProduction && withdrawOrderId && (
                <WithdrawMaterialsModal
                    isOpen={!!withdrawOrderId}
                    onClose={() => setWithdrawOrderId(null)}
                    orderId={withdrawOrderId}
                />
            )}

            <ProductionOrderDetailsModal
                isOpen={!!detailsOrder}
                onClose={() => { setDetailsOrder(null); notificationSelection.close(); }}
                order={detailsOrder}
            />
        </div>
    );
};

export default Production;
