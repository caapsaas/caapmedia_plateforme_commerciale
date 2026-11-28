import React, { useState } from 'react';
import { categoryToKeyMap, rangeToKeyMap } from '../../constants';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import IconDelete from '../icons/IconDelete';
import IconUpload from '../icons/IconUpload';
import { StockItem } from '../../types/models';
import { StockItemFormData } from '../../types/forms';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import StockItemFormModal from './StockItemFormModal';
import ConfirmationModal from '../common/ConfirmationModal';
import ProductImportModal from './ProductImportModal';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getStockItemsBySubsidiary,
  createStockItem,
  updateStockItem,
  deleteStockItem,
} from '../../services/apiPurchasing/apiStockItems';
import { useAuth } from '../../context/AuthContext';
import TableSkeleton from '../ui/TableSkeleton';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import ProductOverviewPanel from '../stock/ProductOverviewPanel';
import { InlineProgress } from '../ui';
import { Search } from 'lucide-react';

const ProductManagement: React.FC = () => {
  const { t, formatCurrency } = useI18n();
  const { subsidiary } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StockItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<StockItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<StockItem | null>(null);
  const [search, setSearch] = useState('');

  const { data: items = [], isLoading, isError } = useQuery<StockItem[]>({
    queryKey: ['stockItems', subsidiary?.id],
    queryFn: () => getStockItemsBySubsidiary(subsidiary?.id),
    enabled: !!subsidiary,
  });

  const filteredItems = items.filter((item) =>
    [item.name, item.productRange, item.category, item.id].some((value) =>
      String(value ?? '').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
    ),
  );
  const { pageItems: pageProducts, meta: productsMeta, setPage } = useClientPagination(filteredItems);

  const { mutate: saveItemMutate } = useMutation({
    mutationFn: ({ id, data }: { id?: string; data: StockItemFormData }) =>
      id ? updateStockItem(id, data) : createStockItem(data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['stockItems', subsidiary?.id] });
      const action = variables.id ? 'modifié' : 'ajouté';
      toast.success('Produit sauvegardé!', `Le produit a été ${action} avec succès.`);
      handleCloseModals();
    },
    onError: () => {
      toast.error('Erreur de sauvegarde', 'Une erreur est survenue lors de la sauvegarde du produit.');
    },
  });

  const { mutate: deleteItemMutate } = useMutation({
    mutationFn: deleteStockItem,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stockItems', subsidiary?.id] });
      toast.success('Produit supprimé!', 'Le produit a été supprimé avec succès.');
      handleCloseModals();
    },
    onError: () => {
      toast.error('Erreur de suppression', 'Une erreur est survenue lors de la suppression du produit.');
    },
  });

  const handleCloseModals = () => {
    setIsModalOpen(false);
    setDeletingItem(null);
    setEditingItem(null);
  };

  if (isError) {
    return (
      <div className="p-6 bg-rose-50 border border-rose-200 rounded-[var(--radius-lg)] text-xs text-rose-700">
        Erreur lors du chargement des produits.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {selectedItem ? (
        <ProductOverviewPanel
          item={selectedItem}
          subsidiaryId={subsidiary?.id}
          onClose={() => setSelectedItem(null)}
          onEdit={(item) => {
            setEditingItem(item);
            setIsModalOpen(true);
          }}
        />
      ) : (
        <div className="bg-white p-5 sm:p-6 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('common.search')}
                aria-label={t('common.search')}
                className="w-full h-9 pl-8 pr-3 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-slate-50/60 focus:bg-white text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className="h-9 flex items-center gap-1.5 px-3.5 bg-white border border-[var(--border-strong)] text-slate-700 text-xs font-medium rounded-[var(--radius-sm)] hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <IconUpload className="h-3.5 w-3.5" />
                <span>Importer</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setIsModalOpen(true);
                }}
                className="h-9 flex items-center gap-1.5 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors cursor-pointer"
              >
                <IconPlus className="h-4 w-4" />
                <span>{t('configuration.addProduct')}</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
            <table className="w-full text-xs text-left text-slate-600">
              <thead className="text-[11px] text-slate-500 uppercase bg-slate-50/90 border-b border-[var(--border)]">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t('configuration.name')}</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t('stock.range')}</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t('configuration.category')}</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t('stock.costPrice')}</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">{t('configuration.stock')}</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {isLoading ? (
                  <TableSkeleton rows={6} columns={6} />
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        icon="stock"
                        title={t('configuration.productManagement')}
                        description={t('common.notAvailable')}
                      />
                    </td>
                  </tr>
                ) : (
                  pageProducts.map((item) => {
                    const target = Math.max(item.minThreshold ? item.minThreshold * 2 : 100, item.stock, 1);
                    const pct = Math.min(100, Math.round((item.stock / target) * 100));
                    const isLow = item.minThreshold != null && item.stock < item.minThreshold;
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedItem(item)}
                        className="bg-white hover:bg-slate-50/70 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <span className="hover:text-[#4D6100] transition-colors">{item.name}</span>
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {item.productRange ? t(rangeToKeyMap[item.productRange] || item.productRange) : '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-500">
                          {t(categoryToKeyMap[item.category] || item.category)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-700">
                          {item.costPrice != null ? formatCurrency(item.costPrice) : '—'}
                        </td>
                        <td className="px-4 py-3 min-w-[170px]">
                          <div className="flex items-center gap-2.5">
                            <span className="font-bold tabular-nums text-slate-900 w-10 shrink-0">{item.stock}</span>
                            <InlineProgress
                              value={item.stock}
                              max={target}
                              showLabel={false}
                              tone={item.stock <= 0 ? 'rose' : isLow ? 'amber' : 'emerald'}
                              className="flex-1 min-w-[70px]"
                            />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingItem(item);
                                setIsModalOpen(true);
                              }}
                              className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                              aria-label={t('common.edit')}
                            >
                              <IconEdit className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingItem(item)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                              aria-label={t('common.delete')}
                            >
                              <IconDelete className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pagination meta={productsMeta} onPageChange={setPage} />
        </div>
      )}

      {isImportModalOpen && (
        <ProductImportModal isOpen={isImportModalOpen} onClose={() => setIsImportModalOpen(false)} />
      )}
      {isModalOpen && (
        <StockItemFormModal
          isOpen={isModalOpen}
          onClose={handleCloseModals}
          onSave={(itemData) => saveItemMutate({ id: itemData.id, data: itemData })}
          item={editingItem}
        />
      )}
      {deletingItem && (
        <ConfirmationModal
          isOpen={!!deletingItem}
          onClose={handleCloseModals}
          onConfirm={() => deletingItem && deleteItemMutate(deletingItem.id)}
          title={t('configuration.modal.deleteProductTitle')}
          message={t('configuration.modal.deleteConfirmMessage', { itemName: deletingItem.name })}
        />
      )}
    </div>
  );
};

export default ProductManagement;
