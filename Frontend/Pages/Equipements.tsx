import React, { useState, useMemo } from 'react';
import { Archive, Building2, CheckCircle2, LayoutGrid, List, Search, Wrench } from 'lucide-react';
import { Equipment, EquipmentStatus, Subsidiary, UserRole } from '../types';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getEquipments,
  createEquipment,
  updateEquipment,
  archiveEquipment,
  deleteEquipment,
  CreateEquipmentDto,
} from '../services/apiMaintenance/apiEquipment';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import { useI18n } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import IconPlus from '../components/icons/IconPlus';
import IconEdit from '../components/icons/IconEdit';
import IconDelete from '../components/icons/IconDelete';
import EquipmentFormModal from '../components/maintenance/EquipmentFormModal';
import ConfirmationModal from '../components/common/ConfirmationModal';
import EmptyState from '../components/ui/EmptyState';
import Pagination from '../components/common/Pagination';
import { useClientPagination } from '../hooks/useClientPagination';
import {
  ErpKpiCard,
  ErpSelect,
  PageHeader,
  SegmentedProgressBar,
} from '../components/ui';
import {
  EquipmentIllustration,
  MaintenanceCycleBar,
} from '../components/maintenance/EquipmentVisuals';

type SaveEquipmentDto = CreateEquipmentDto & { id?: string };

const STATUS_BADGE: Record<EquipmentStatus, string> = {
  [EquipmentStatus.OPERATIONAL]: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  [EquipmentStatus.NEEDS_MAINTENANCE]: 'bg-amber-50 text-amber-700 border border-amber-200',
  [EquipmentStatus.OUT_OF_SERVICE]: 'bg-red-50 text-red-700 border border-red-200',
};

const Equipements: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const { subsidiary, user } = useAuth();
  const queryClient = useQueryClient();

  const isSuperAdmin = (user?.activeRole ?? user?.userRole) === UserRole.SUPER_ADMIN;

  const [subsidiaryFilter, setSubsidiaryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<EquipmentStatus | ''>('');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingEquipment, setEditingEquipment] = useState<Equipment | null>(null);
  const [deletingEquipment, setDeletingEquipment] = useState<Equipment | null>(null);

  const effectiveSid = isSuperAdmin ? (subsidiaryFilter || undefined) : subsidiary?.id;

  const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
    queryKey: ['subsidiaries-list'],
    queryFn: getSubsidiaries,
    enabled: isSuperAdmin,
  });

  const { data: equipment = [], isLoading } = useQuery<Equipment[]>({
    queryKey: ['equipment', effectiveSid],
    queryFn: () => getEquipments(effectiveSid),
    enabled: isSuperAdmin || !!subsidiary,
  });

  const filteredEquipment = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return equipment.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false;
      if (q && !item.equipmentName.toLocaleLowerCase().includes(q)) return false;
      return true;
    });
  }, [equipment, statusFilter, search]);

  const { pageItems: pageEquipment, meta: equipmentMeta, setPage } = useClientPagination(filteredEquipment, 9);

  const refreshEquipmentQueries = () => {
    for (const key of ['equipment', 'equipment-costs', 'equipment-configured', 'workflows', 'workflow-resolve', 'orders', 'productionOrders']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  const { mutate: createMutation } = useMutation({
    mutationFn: createEquipment,
    onSuccess: () => {
      refreshEquipmentQueries();
      toast.success('Équipement ajouté !', '');
    },
    onError: () => toast.error('Erreur', "Impossible d'ajouter l'équipement."),
  });

  const { mutate: updateMutation } = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<CreateEquipmentDto> }) => updateEquipment(id, data),
    onSuccess: (updated) => {
      refreshEquipmentQueries();
      if (updated.pausedOrdersCount && updated.pausedOrdersCount > 0) {
        toast.warning(
          'Machine hors service — commandes en pause',
          `${updated.pausedOrdersCount} commande(s) en production ont été automatiquement mises en pause.`,
        );
      } else {
        toast.success('Équipement mis à jour !', '');
      }
    },
    onError: () => toast.error('Erreur', "Impossible de modifier l'équipement."),
  });

  const { mutate: archiveMutation } = useMutation({
    mutationFn: archiveEquipment,
    onSuccess: () => {
      refreshEquipmentQueries();
      toast.success('Équipement archivé', 'La machine reste conservée dans l’historique de maintenance.');
    },
    onError: () => toast.error('Erreur', "Impossible d'archiver l'équipement."),
  });

  const { mutate: deleteMutation } = useMutation({
    mutationFn: deleteEquipment,
    onSuccess: () => {
      refreshEquipmentQueries();
      setDeletingEquipment(null);
      toast.success('Équipement supprimé !', '');
    },
    onError: () => toast.error('Erreur', "Impossible de supprimer l'équipement."),
  });

  const handleSave = (data: SaveEquipmentDto) => {
    const { id, ...saveData } = data;
    if (id) {
      updateMutation({ id, data: saveData });
    } else {
      createMutation(saveData);
    }
    setIsFormModalOpen(false);
    setEditingEquipment(null);
  };

  const showFiliale = isSuperAdmin && !subsidiaryFilter;

  const operationalCount = useMemo(
    () => equipment.filter((e) => e.status === EquipmentStatus.OPERATIONAL).length,
    [equipment],
  );
  const needsMaintenance = useMemo(
    () => equipment.filter((e) => e.status === EquipmentStatus.NEEDS_MAINTENANCE).length,
    [equipment],
  );
  const outOfService = useMemo(
    () => equipment.filter((e) => e.status === EquipmentStatus.OUT_OF_SERVICE).length,
    [equipment],
  );
  const totalValue = useMemo(
    () => equipment.reduce((s, e) => s + (e.acquisitionValue ?? 0), 0),
    [equipment],
  );

  return (
    <div className="space-y-5">
      {!embedded ? (
        <PageHeader
          breadcrumbs={[
            { label: 'Production & Opérations' },
            { label: t('equipements.title') },
          ]}
          title={t('equipements.title')}
          subtitle="Parc machines, disponibilité atelier et suivi de cycle d'entretien."
          actions={
            <div className="flex items-center gap-2.5 flex-wrap">
              {isSuperAdmin && subsidiaries.length > 0 && (
                <ErpSelect
                  ariaLabel="Filtrer par filiale"
                  value={subsidiaryFilter}
                  onChange={setSubsidiaryFilter}
                  leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
                  options={[
                    { value: '', label: 'Toutes les filiales' },
                    ...subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName })),
                  ]}
                  className="min-w-[185px]"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingEquipment(null);
                  setIsFormModalOpen(true);
                }}
                className="h-9 flex items-center gap-2 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors cursor-pointer"
              >
                <IconPlus className="h-4 w-4" />
                <span>{t('maintenance.addEquipment')}</span>
              </button>
            </div>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {isSuperAdmin && subsidiaries.length > 0 ? (
            <ErpSelect
              ariaLabel="Filtrer par filiale"
              value={subsidiaryFilter}
              onChange={setSubsidiaryFilter}
              leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
              options={[
                { value: '', label: 'Toutes les filiales' },
                ...subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName })),
              ]}
              className="min-w-[200px]"
            />
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => {
              setEditingEquipment(null);
              setIsFormModalOpen(true);
            }}
            className="h-9 flex items-center gap-2 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors cursor-pointer"
          >
            <IconPlus className="h-4 w-4" />
            <span>{t('maintenance.addEquipment')}</span>
          </button>
        </div>
      )}

      {/* KPIs + Barre de santé parc */}
      {!isLoading && equipment.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <ErpKpiCard
              label="Total équipements"
              value={equipment.length}
              tone="slate"
              icon={<Wrench className="h-4 w-4" />}
              hint="Parc enregistré"
            />
            <ErpKpiCard
              label="Opérationnels"
              value={operationalCount}
              tone="emerald"
              icon={<CheckCircle2 className="h-4 w-4" />}
              hint={`${Math.round((operationalCount / Math.max(equipment.length, 1)) * 100)} % disponible`}
            />
            <ErpKpiCard
              label="En maintenance"
              value={needsMaintenance}
              tone="amber"
              hint="Révision planifiée"
            />
            <ErpKpiCard
              label="Valeur du parc"
              value={formatCurrency(totalValue)}
              tone="sky"
              hint={`${outOfService} hors service`}
            />
          </div>

          <SegmentedProgressBar
            title="Disponibilité du parc atelier"
            totalLabel="Total machines"
            totalValue={`${equipment.length} unités`}
            segments={[
              { key: 'op', label: t(`maintenance.status_${EquipmentStatus.OPERATIONAL}`), value: operationalCount, barClass: 'bg-emerald-500', dotClass: 'bg-emerald-500' },
              { key: 'maint', label: t(`maintenance.status_${EquipmentStatus.NEEDS_MAINTENANCE}`), value: needsMaintenance, barClass: 'bg-amber-400', dotClass: 'bg-amber-400' },
              { key: 'oos', label: t(`maintenance.status_${EquipmentStatus.OUT_OF_SERVICE}`), value: outOfService, barClass: 'bg-rose-500', dotClass: 'bg-rose-500' },
            ]}
          />
        </div>
      )}

      {/* Barre d'outils tactile : filtres par pilules + recherche + bascule cartes/liste */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(['', ...Object.values(EquipmentStatus)] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                statusFilter === s
                  ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold ring-1 ring-[#D9F19C]'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {s === '' ? 'Tous' : t(`maintenance.status_${s}`)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une machine..."
              className="h-8 pl-8 pr-3 text-xs rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-slate-50/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50 w-52"
            />
          </div>
          <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border)] p-0.5 bg-slate-50">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              aria-label="Vue cartes"
              className={`p-1.5 rounded-[var(--radius-sm)] cursor-pointer transition-colors ${
                viewMode === 'cards' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Vue tableau"
              className={`p-1.5 rounded-[var(--radius-sm)] cursor-pointer transition-colors ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Contenu principal : Cartes visuelles ou Tableau */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-52 bg-white border border-[var(--border)] rounded-[var(--radius-lg)] animate-pulse" />
          ))}
        </div>
      ) : filteredEquipment.length === 0 ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)]">
          <EmptyState
            icon="stock"
            title={t('maintenance.noEquipment')}
            description={`Cliquez sur « ${t('maintenance.addEquipment')} » pour commencer.`}
          />
        </div>
      ) : viewMode === 'cards' ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {pageEquipment.map((item) => {
              const sub = subsidiaries.find((s) => s.id === item.subsidiaryId);
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-[border-color,box-shadow] duration-150 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <EquipmentIllustration name={item.equipmentName} status={item.status} size="md" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 truncate" title={item.equipmentName}>
                          {item.equipmentName}
                        </h3>
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                          {showFiliale && sub ? `${sub.subsidiaryName} · ` : ''}
                          Acquis le {new Date(item.acquisitionDate).toLocaleDateString('fr-FR')}
                        </p>
                        <span className={`mt-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_BADGE[item.status]}`}>
                          {t(`maintenance.status_${item.status}`)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEquipment(item);
                          setIsFormModalOpen(true);
                        }}
                        className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                        title={t('common.edit')}
                      >
                        <IconEdit className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => archiveMutation(item.id)}
                        className="p-1.5 text-slate-400 hover:text-amber-700 hover:bg-amber-50 rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                        title={t('supplierGovernance.archiveAction')}
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingEquipment(item)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                        title={t('common.delete')}
                      >
                        <IconDelete className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <MaintenanceCycleBar
                    lastDate={item.lastMaintenanceDate}
                    nextDate={item.nextMaintenanceDate}
                  />

                  <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase tracking-wide">Valeur</p>
                      <p className="text-xs font-bold tabular-nums text-slate-800">
                        {formatCurrency(item.acquisitionValue)}
                      </p>
                    </div>
                    {/* Changement de statut instantané en 1 clic */}
                    <div className="flex items-center gap-1" title="Changer le statut rapidement">
                      {Object.values(EquipmentStatus).map((st) => {
                        const isCurrent = item.status === st;
                        const label =
                          st === EquipmentStatus.OPERATIONAL
                            ? 'OK'
                            : st === EquipmentStatus.NEEDS_MAINTENANCE
                              ? 'Maint.'
                              : 'H.S.';
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              if (!isCurrent) updateMutation({ id: item.id, data: { status: st } });
                            }}
                            className={`px-2 py-1 rounded-[var(--radius-sm)] text-[10px] font-semibold transition-colors cursor-pointer ${
                              isCurrent
                                ? 'bg-[var(--brand-soft)] border border-[#D9F19C] text-[var(--brand-text)]'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <Pagination meta={equipmentMeta} onPageChange={setPage} />
        </>
      ) : (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide border-b border-[var(--border)]">
                <tr>
                  {showFiliale && <th className="px-5 py-3 text-left font-semibold">Filiale</th>}
                  <th className="px-5 py-3 text-left font-semibold">{t('maintenance.equipmentName')}</th>
                  <th className="px-5 py-3 text-left font-semibold">{t('equipements.acquisitionDate')}</th>
                  <th className="px-5 py-3 text-right font-semibold">{t('equipements.acquisitionValue')}</th>
                  <th className="px-5 py-3 text-left font-semibold">{t('maintenance.status')}</th>
                  <th className="px-5 py-3 text-left font-semibold">{t('maintenance.nextMaintenance')}</th>
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pageEquipment.map((item) => {
                  const nextDate = new Date(item.nextMaintenanceDate);
                  const isOverdue = nextDate < new Date();
                  const sub = subsidiaries.find((s) => s.id === item.subsidiaryId);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      {showFiliale && (
                        <td className="px-5 py-3 text-xs text-slate-500">{sub?.subsidiaryName ?? '—'}</td>
                      )}
                      <td className="px-5 py-3 font-semibold text-slate-800">{item.equipmentName}</td>
                      <td className="px-5 py-3 text-slate-500 text-xs">
                        {new Date(item.acquisitionDate).toLocaleDateString('fr-FR')}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold text-slate-700 text-xs tabular-nums">
                        {formatCurrency(item.acquisitionValue)}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_BADGE[item.status]}`}>
                          {t(`maintenance.status_${item.status}`)}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <span className={isOverdue ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                          {nextDate.toLocaleDateString('fr-FR')}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEquipment(item);
                              setIsFormModalOpen(true);
                            }}
                            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            title={t('common.edit')}
                          >
                            <IconEdit className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingEquipment(item)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title={t('common.delete')}
                          >
                            <IconDelete className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination meta={equipmentMeta} onPageChange={setPage} />
        </div>
      )}

      {isFormModalOpen && (
        <EquipmentFormModal
          isOpen
          onClose={() => {
            setIsFormModalOpen(false);
            setEditingEquipment(null);
          }}
          onSave={handleSave}
          equipment={editingEquipment}
          subsidiaries={isSuperAdmin ? subsidiaries : undefined}
        />
      )}
      {deletingEquipment && (
        <ConfirmationModal
          isOpen
          onClose={() => setDeletingEquipment(null)}
          onConfirm={() => deleteMutation(deletingEquipment.id)}
          title={t('maintenance.modal.deleteTitle')}
          message={t('configuration.modal.deleteConfirmMessage', {
            itemName: deletingEquipment.equipmentName,
          })}
        />
      )}
    </div>
  );
};

export default Equipements;
