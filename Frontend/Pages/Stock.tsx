import { isSuperAdmin as hasSuperAdminRole } from '../utils/isSuperAdmin';
import React, { useState, useMemo } from 'react';
import { categoryToKeyMap, rangeToKeyMap } from '../constants';
import { StockItem, Subsidiary } from '../types/models';
import { StockItemFormData } from '../types/forms';
import { useI18n } from '../i18n';
import { exportToCsv } from '../utils/csvExporter';
import { exportToPdf } from '../utils/pdfExporter';
import IconPrint from '../components/icons/IconPrint';
import IconExport from '../components/icons/IconExport';
import IconPdf from '../components/icons/IconPdf';
import IconPlus from '../components/icons/IconPlus';
import IconDelete from '../components/icons/IconDelete';
import IconSearch from '../components/icons/IconSearch';
import IconStock from '../components/icons/IconStock';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getStockItemsBySubsidiary, createStockItem, deleteStockItem } from '../services/apiPurchasing/apiStockItems';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import ConfirmationModal from '../components/common/ConfirmationModal';
import StockItemFormModal from '../components/configuration/StockItemFormModal';
import { useAuth } from '../context/AuthContext';
import StockMovementsJournal from '../components/purchasing/StockMovementsJournal';
import InventoryAdjustmentForm from '../components/purchasing/InventoryAdjustmentForm';
import ProductOverviewPanel from '../components/stock/ProductOverviewPanel';
import StockTransfersView from '../components/purchasing/StockTransfersView';
import { useToast } from '../context/ToastContext';
import Pagination from '../components/common/Pagination';
import { useClientPagination } from '../hooks/useClientPagination';
import { ErpKpiCard, ErpSelect, PageHeader, SegmentedProgressBar, TabBar, TabItem } from '../components/ui';
import { AlertTriangle, Boxes, PackageCheck } from 'lucide-react';

type StockView = 'levels' | 'movements' | 'transfers' | 'inventory';

// ─── Helpers ──────────────────────────────────────────────────────────────────
const isLowStock = (item: StockItem) => item.minThreshold != null && item.stock < item.minThreshold;

// ─── Composant principal ──────────────────────────────────────────────────────
const Stock: React.FC = () => {
    const { t, formatCurrency } = useI18n();
    const toast = useToast();
    const queryClient = useQueryClient();
    const { subsidiary, user } = useAuth();

    const isSuperAdmin = hasSuperAdminRole(user);

    const [activeTab, setActiveTab] = useState<StockView>('levels');
    const [subsidiaryFilter, setSubsidiaryFilter] = useState<string>('');
    const [itemToDelete, setItemToDelete] = useState<StockItem | null>(null);
    const [selectedItem, setSelectedItem] = useState<StockItem | null>(null);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');

    // Filiale effective : pour le SUPER_ADMIN, l'utilisateur choisit
    const effectiveSid = isSuperAdmin ? (subsidiaryFilter || undefined) : subsidiary?.id;

    const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
        queryKey: ['subsidiaries-list'],
        queryFn: getSubsidiaries,
        enabled: isSuperAdmin,
    });

    const { data: items = [], isLoading, isError } = useQuery<StockItem[]>({
        queryKey: ['stockItems', effectiveSid],
        queryFn: () => getStockItemsBySubsidiary(effectiveSid),
        enabled: isSuperAdmin || !!subsidiary,
    });

    const { mutate: createItemMutate } = useMutation({
        mutationFn: (itemData: StockItemFormData) => createStockItem(itemData),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['stockItems', effectiveSid] });
            setIsAddModalOpen(false);
            toast.success(t('configuration.addProduct'), '');
        },
    });

    const { mutate: deleteItemMutate } = useMutation({
        mutationFn: (id: string) => deleteStockItem(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['stockItems', effectiveSid] });
            setItemToDelete(null);
            toast.success(t('common.deleted'), '');
        },
    });

    const filteredItems = useMemo(() => {
        const term = searchTerm.toLowerCase();
        if (!term) return items;
        return items.filter(item =>
            item.name.toLowerCase().includes(term) ||
            (item.description && item.description.toLowerCase().includes(term)) ||
            (item.sku && item.sku.toLowerCase().includes(term))
        );
    }, [items, searchTerm]);
    const { pageItems: pageFilteredItems, meta: stockMeta, setPage } = useClientPagination(filteredItems);

    const totalValue = useMemo(
        () =>
            filteredItems.reduce(
                (s, i) => s + (i.stockValue ?? i.stock * (i.averageCost ?? i.costPrice ?? 0)),
                0,
            ),
        [filteredItems],
    );
    const lowStockCount = useMemo(() => filteredItems.filter(isLowStock).length, [filteredItems]);
    const totalRefsInStock = useMemo(() => filteredItems.filter(i => i.stock > 0).length, [filteredItems]);

    const handlePrint = () => window.print();
    const handleExport = () => {
        exportToCsv('etat_stock', [
            { key: 'name', label: t('stock.name') },
            { key: 'category', label: t('stock.category') },
            { key: 'warehouse', label: t('stock.warehouse') },
            { key: 'stock', label: t('stock.currentStock') },
            { key: 'averageCost', label: t('stock.cmp') },
            { key: 'costPrice', label: t('stock.lastPurchaseCost') },
            { key: 'stockValue', label: t('stock.cmpValue') },
        ], filteredItems.map(p => ({
            ...p,
            category: t(categoryToKeyMap[p.category] || p.category),
            averageCost: p.averageCost ?? p.costPrice ?? 0,
            stockValue: p.stockValue ?? p.stock * (p.averageCost ?? p.costPrice ?? 0),
        })));
    };
    const handleExportPdf = () => {
        exportToPdf(t('stock.title'), [
            { key: 'name', label: t('stock.name') },
            { key: 'category', label: t('stock.category') },
            { key: 'stock', label: t('stock.currentStock') },
            { key: 'averageCost', label: t('stock.cmp') },
            { key: 'stockValue', label: t('stock.cmpValue') },
        ], filteredItems.map(p => {
            const cmp = p.averageCost ?? p.costPrice;
            const val = p.stockValue ?? p.stock * (cmp ?? 0);
            return {
                ...p,
                category: t(categoryToKeyMap[p.category] || p.category),
                averageCost: cmp != null ? formatCurrency(Number(cmp)) : '—',
                stockValue: formatCurrency(Number(val)),
            };
        }), 'stock');
    };

    const stockTabs: TabItem<StockView>[] = [
        { value: 'levels', label: t('stockMovements.tabs.levels') },
        { value: 'movements', label: t('stockMovements.tabs.movements') },
        { value: 'transfers', label: t('stockMovements.tabs.transfers') },
        ...(!isSuperAdmin ? [{ value: 'inventory' as StockView, label: t('stockMovements.tabs.inventory') }] : []),
    ];

    const outOfStockCount = useMemo(() => filteredItems.filter(i => i.stock <= 0).length, [filteredItems]);
    const warningStockCount = useMemo(() => filteredItems.filter(i => i.stock > 0 && isLowStock(i)).length, [filteredItems]);
    const healthyStockCount = Math.max(0, filteredItems.length - outOfStockCount - warningStockCount);

    return (
        <div className="space-y-5">
            <PageHeader
                breadcrumbs={[
                    { label: 'Production & Opérations' },
                    { label: t('stock.title') },
                ]}
                title={t('stock.title')}
                subtitle="Niveaux par entrepôt, mouvements et alertes de réapprovisionnement."
                actions={
                    isSuperAdmin && subsidiaries.length > 0 ? (
                        <ErpSelect
                            ariaLabel="Filtrer par filiale"
                            value={subsidiaryFilter}
                            onChange={setSubsidiaryFilter}
                            options={[
                                { value: '', label: 'Toutes les filiales' },
                                ...subsidiaries.map(s => ({ value: s.id, label: s.subsidiaryName })),
                            ]}
                            className="min-w-[190px]"
                        />
                    ) : undefined
                }
            >
                <TabBar tabs={stockTabs} active={activeTab} onChange={setActiveTab} />
            </PageHeader>

            {/* Onglet Mouvements */}
            {activeTab === 'movements' && (
                <StockMovementsJournal subsidiaryId={effectiveSid} readOnly={isSuperAdmin} />
            )}

            {/* Onglet Transferts inter-filiales */}
            {activeTab === 'transfers' && (
                <StockTransfersView items={items} subsidiaryId={effectiveSid} />
            )}

            {/* Onglet Inventaire */}
            {!isSuperAdmin && activeTab === 'inventory' && (
                <InventoryAdjustmentForm subsidiaryId={effectiveSid} />
            )}

            {/* Onglet Niveaux de stock */}
            {activeTab === 'levels' && selectedItem && (
                <ProductOverviewPanel
                    item={selectedItem}
                    subsidiaryId={effectiveSid}
                    onClose={() => setSelectedItem(null)}
                />
            )}

            {activeTab === 'levels' && !selectedItem && (
                        <>
                            {/* KPI + Barre de santé du stock */}
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                                <div className="lg:col-span-3">
                                    <ErpKpiCard
                                        label="Valeur totale du stock"
                                        value={formatCurrency(totalValue)}
                                        icon={<Boxes className="w-5 h-5" />}
                                        tone="indigo"
                                        hint={`${filteredItems.length} référence${filteredItems.length > 1 ? 's' : ''}`}
                                        className="h-full"
                                    />
                                </div>
                                <div className="lg:col-span-3">
                                    <ErpKpiCard
                                        label="Alertes seuil / rupture"
                                        value={String(lowStockCount)}
                                        icon={<AlertTriangle className="w-5 h-5" />}
                                        tone={lowStockCount > 0 ? 'rose' : 'emerald'}
                                        hint={t('stock.belowThreshold')}
                                        className="h-full"
                                    />
                                </div>
                                <div className="lg:col-span-2">
                                    <ErpKpiCard
                                        label="En stock"
                                        value={String(totalRefsInStock)}
                                        icon={<PackageCheck className="w-5 h-5" />}
                                        tone="lime"
                                        hint={`sur ${filteredItems.length} réf.`}
                                        className="h-full"
                                    />
                                </div>
                                <div className="lg:col-span-4">
                                    <SegmentedProgressBar
                                        title="Santé du catalogue stock"
                                        totalValue={`${filteredItems.length} réf.`}
                                        className="h-full flex flex-col justify-between"
                                        segments={[
                                            { key: 'healthy', label: 'Sain', value: healthyStockCount, barClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
                                            { key: 'warning', label: 'Sous seuil', value: warningStockCount, barClass: 'bg-amber-400', dotClass: 'bg-amber-400' },
                                            { key: 'empty', label: 'Rupture', value: outOfStockCount, barClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
                                        ]}
                                    />
                                </div>
                            </div>

                            {/* Bandeau alerte ruptures */}
                            {lowStockCount > 0 && (
                                <div className="flex items-center gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                                    <span>⚠️</span>
                                    <span>
                                        <strong>{lowStockCount} produit{lowStockCount > 1 ? 's' : ''}</strong> sous le seuil minimum :{' '}
                                        {filteredItems.filter(isLowStock).map(i => i.name).join(', ')}.
                                    </span>
                                </div>
                            )}

                            {/* Tableau */}
                            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                                {/* Barre d'outils */}
                                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 no-print">
                                    <div className="flex items-center gap-3 flex-wrap">
                                        {!isSuperAdmin && (
                                            <button
                                                onClick={() => setIsAddModalOpen(true)}
                                                className="flex items-center gap-2 px-4 py-2 bg-[#c6e911] text-slate-800 text-sm font-bold rounded-lg hover:bg-[#adc40f] transition-colors"
                                            >
                                                <IconPlus className="h-4 w-4" />
                                                <span>{t('configuration.addProduct')}</span>
                                            </button>
                                        )}
                                        <div className="relative">
                                            <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                            <input
                                                type="search"
                                                placeholder={t('stock.searchPlaceholder')}
                                                value={searchTerm}
                                                onChange={e => setSearchTerm(e.target.value)}
                                                className="pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#c6e911] w-56"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button onClick={handlePrint} className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors">
                                            <IconPrint className="h-4 w-4" /><span>{t('common.print')}</span>
                                        </button>
                                        <button onClick={handleExport} className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors">
                                            <IconExport className="h-4 w-4" /><span>{t('common.export')}</span>
                                        </button>
                                        <button onClick={handleExportPdf} className="flex items-center gap-1.5 px-3 py-2 text-sm text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors">
                                            <IconPdf className="h-4 w-4" /><span>{t('common.exportPdf')}</span>
                                        </button>
                                    </div>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead className="bg-slate-50 text-xs text-slate-400 uppercase tracking-wide border-b border-slate-200">
                                            <tr>
                                                <th className="px-5 py-3 text-left font-semibold">{t('stock.name')}</th>
                                                <th className="px-5 py-3 text-left font-semibold">{t('stock.category')}</th>
                                                <th className="px-5 py-3 text-left font-semibold">{t('stock.warehouse')}</th>
                                                <th className="px-5 py-3 text-right font-semibold">{t('stock.currentStock')}</th>
                                                <th className="px-5 py-3 text-left font-semibold">Unité</th>
                                                <th className="px-5 py-3 text-right font-semibold">Seuil min.</th>
                                                <th className="px-5 py-3 text-right font-semibold">{t('stock.cmp')}</th>
                                                <th className="px-5 py-3 text-right font-semibold">{t('stock.lastPurchaseCost')}</th>
                                                <th className="px-5 py-3 text-right font-semibold">{t('stock.cmpValue')}</th>
                                                {!isSuperAdmin && <th className="px-5 py-3 no-print"></th>}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {isLoading ? (
                                                Array.from({ length: 6 }).map((_, i) => (
                                                    <tr key={i}>
                                                        <td colSpan={isSuperAdmin ? 9 : 10} className="px-5 py-3">
                                                            <div className="h-3 bg-slate-100 rounded animate-pulse" style={{ width: `${55 + i * 7}%`, opacity: 1 - i * 0.12 }} />
                                                        </td>
                                                    </tr>
                                                ))
                                            ) : isError ? (
                                                <tr>
                                                    <td colSpan={isSuperAdmin ? 9 : 10} className="py-16 text-center text-red-500 text-sm">
                                                        Erreur lors du chargement des produits de stock.
                                                    </td>
                                                </tr>
                                            ) : filteredItems.length === 0 ? (
                                                <tr>
                                                    <td colSpan={isSuperAdmin ? 9 : 10} className="py-20 text-center">
                                                        <IconStock className="h-12 w-12 mx-auto mb-3 text-slate-200" />
                                                        <p className="font-medium text-slate-500">
                                                            {searchTerm ? 'Aucun résultat pour cette recherche.' : 'Aucune référence de stock enregistrée.'}
                                                        </p>
                                                        {searchTerm && (
                                                            <button onClick={() => setSearchTerm('')} className="mt-2 text-xs text-[#adc40f] hover:underline">
                                                                Effacer la recherche
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            ) : pageFilteredItems.map(item => {
                                                const low = isLowStock(item);
                                                const unit = item.baseUnit;
                                                return (
                                                    <tr
                                                        key={item.id}
                                                        onClick={() => setSelectedItem(item)}
                                                        className={`hover:bg-slate-50 transition-colors cursor-pointer ${low ? 'bg-red-50/30' : ''}`}
                                                    >
                                                        <td className="px-5 py-3 font-semibold text-slate-900">
                                                            <span className="hover:text-[#4D6100] transition-colors">{item.name}</span>
                                                        </td>
                                                        <td className="px-5 py-3 text-slate-500">{t(categoryToKeyMap[item.category] || item.category)}</td>
                                                        <td className="px-5 py-3 text-slate-500">{item.warehouse || '—'}</td>
                                                        <td className="px-5 py-3 text-right">
                                                            <span className={`font-bold ${low ? 'text-red-600' : 'text-slate-700'}`}>
                                                                {item.stock}
                                                            </span>
                                                            {low && <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-600">Rupture</span>}
                                                        </td>
                                                        <td className="px-5 py-3 text-left text-slate-400 text-xs">
                                                            {unit ? (unit.symbol ?? unit.name) : '—'}
                                                        </td>
                                                        <td className="px-5 py-3 text-right text-slate-400 text-xs">
                                                            {item.minThreshold != null ? item.minThreshold : '—'}
                                                        </td>
                                                        <td className="px-5 py-3 text-right">
                                                            <span className={`font-semibold ${item.averageCost != null && item.averageCost > 0 ? 'text-slate-800' : 'text-slate-300'}`}>
                                                                {item.averageCost != null && item.averageCost > 0
                                                                    ? formatCurrency(Number(item.averageCost))
                                                                    : item.costPrice != null
                                                                        ? formatCurrency(Number(item.costPrice))
                                                                        : '—'}
                                                            </span>
                                                        </td>
                                                        <td className="px-5 py-3 text-right">
                                                            <span className={`text-xs ${item.costPrice != null ? 'text-slate-600' : 'text-slate-300'}`} title={t('stock.costPriceHint')}>
                                                                {item.costPrice != null ? formatCurrency(Number(item.costPrice)) : '—'}
                                                            </span>
                                                        </td>
                                                        <td className="px-5 py-3 text-right font-semibold tabular-nums text-slate-900">
                                                            {formatCurrency(
                                                                Number(
                                                                    item.stockValue ??
                                                                        item.stock * (item.averageCost ?? item.costPrice ?? 0),
                                                                ),
                                                            )}
                                                        </td>
                                                        {!isSuperAdmin && (
                                                            <td className="px-5 py-3 no-print" onClick={(e) => e.stopPropagation()}>
                                                                <div className="flex items-center justify-end gap-1">
                                                                    <button onClick={() => setItemToDelete(item)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer" title={t('common.delete')}>
                                                                        <IconDelete className="h-4 w-4" />
                                                                    </button>
                                                                </div>
                                                            </td>
                                                        )}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                                <Pagination meta={stockMeta} onPageChange={setPage} />
                            </div>
                        </>
                    )}

            {/* Modals */}
            {!isSuperAdmin && isAddModalOpen && (
                <StockItemFormModal
                    isOpen={isAddModalOpen}
                    onClose={() => setIsAddModalOpen(false)}
                    onSave={(data: StockItemFormData & { id?: string }) => createItemMutate(data)}
                    item={null}
                />
            )}

            {!isSuperAdmin && itemToDelete && (
                <ConfirmationModal
                    isOpen
                    onClose={() => setItemToDelete(null)}
                    onConfirm={() => deleteItemMutate(itemToDelete.id)}
                    title={t('configuration.modal.deleteProductTitle')}
                    message={t('configuration.modal.deleteConfirmMessage', { itemName: itemToDelete.name })}
                />
            )}

        </div>
    );
};

export default Stock;
