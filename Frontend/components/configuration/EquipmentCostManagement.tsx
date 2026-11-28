import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Clock, Cpu, Minus, Plus, RotateCcw, Search } from 'lucide-react';
import {
  getEquipmentCosts,
  upsertEquipmentCost,
  EquipmentWithCost,
} from '../../services/apiProduction/apiProduction';
import { getSubsidiaries } from '../../services/apiCommon/apiSubsidiaries';
import { EquipmentStatus, Subsidiary, UserRole } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { useToast } from '../../context/ToastContext';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import { ErpKpiCard, ErpSelect } from '../ui';
import { EquipmentIllustration } from '../maintenance/EquipmentVisuals';

const RATE_PRESETS = [2500, 5000, 7500, 10000, 15000, 25000];

const mapEquipmentStatus = (status: string): EquipmentStatus => {
  if (status === EquipmentStatus.NEEDS_MAINTENANCE || status === 'UNDER_MAINTENANCE') {
    return EquipmentStatus.NEEDS_MAINTENANCE;
  }
  if (status === EquipmentStatus.OUT_OF_SERVICE) return EquipmentStatus.OUT_OF_SERVICE;
  return EquipmentStatus.OPERATIONAL;
};

const EquipmentCostManagement: React.FC = () => {
  const { user } = useAuth();
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isSuperAdmin =
    user?.userRole === UserRole.SUPER_ADMIN ||
    user?.additionalRoles?.includes(UserRole.SUPER_ADMIN) === true;

  const [filterSubsidiaryId, setFilterSubsidiaryId] = useState<string>('');
  const [draftRates, setDraftRates] = useState<Record<string, number>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
    queryKey: ['subsidiaries'],
    queryFn: getSubsidiaries,
    enabled: isSuperAdmin,
  });

  const { data: equipments = [], isLoading } = useQuery<EquipmentWithCost[]>({
    queryKey: ['equipment-costs', filterSubsidiaryId],
    queryFn: () => getEquipmentCosts(filterSubsidiaryId || undefined),
  });

  const filteredEquipments = useMemo(
    () =>
      equipments.filter((equipment) =>
        [equipment.equipmentName, equipment.status, equipment.subsidiaryId, equipment.hourlyRate].some(
          (value) =>
            String(value ?? '').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
        ),
      ),
    [equipments, search],
  );

  const { pageItems: pageEquipments, meta: equipmentsMeta, setPage } = useClientPagination(
    filteredEquipments,
    8,
  );

  const { mutate: saveCost } = useMutation({
    mutationFn: upsertEquipmentCost,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['equipment-costs'] });
      queryClient.invalidateQueries({ queryKey: ['equipment-configured'] });
      queryClient.invalidateQueries({ queryKey: ['workflow-resolve'] });
      setDraftRates((prev) => {
        const next = { ...prev };
        delete next[variables.equipmentId];
        return next;
      });
      setSavingId(null);
      toast.success('Tarif horaire enregistré', '');
    },
    onError: () => {
      setSavingId(null);
      toast.error('Erreur', t('production.equipmentCosts.saveError'));
    },
  });

  const configuredList = equipments.filter((e) => e.hourlyRate != null);
  const avgRate =
    configuredList.length > 0
      ? Math.round(
          configuredList.reduce((sum, e) => sum + Number(e.hourlyRate || 0), 0) / configuredList.length,
        )
      : 0;

  const setDraftFor = (eq: EquipmentWithCost, nextRate: number) => {
    const safe = Math.max(0, Math.round(nextRate));
    setDraftRates((prev) => ({ ...prev, [eq.id]: safe }));
  };

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ErpKpiCard
          label="Machines tarifées"
          value={`${configuredList.length} / ${equipments.length}`}
          tone="emerald"
          icon={<Cpu className="h-4 w-4" />}
          hint="Prêtes pour les workflows"
        />
        <ErpKpiCard
          label="Tarif horaire moyen"
          value={avgRate > 0 ? `${avgRate.toLocaleString('fr-FR')} F/h` : '—'}
          tone="sky"
          icon={<Clock className="h-4 w-4" />}
          hint="Base calcul devis"
        />
        <ErpKpiCard
          label="Coût moyen journée (8h)"
          value={avgRate > 0 ? formatCurrency(avgRate * 8) : '—'}
          tone="amber"
          hint="Cadence standard atelier"
        />
      </div>

      {/* Barre de filtres */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
            className="w-full h-9 pl-8 pr-3 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-slate-50/60 focus:bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
          />
        </div>

        {isSuperAdmin && subsidiaries.length > 0 && (
          <ErpSelect
            ariaLabel="Filtrer par filiale"
            value={filterSubsidiaryId}
            onChange={setFilterSubsidiaryId}
            leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
            options={[
              { value: '', label: t('production.equipmentCosts.allSubsidiaries') },
              ...subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName })),
            ]}
            className="min-w-[205px]"
          />
        )}
      </div>

      {/* Grille de cartes tarifs interactives (choisir sans taper) */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-56 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] animate-pulse" />
          ))}
        </div>
      ) : filteredEquipments.length === 0 ? (
        <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)]">
          <EmptyState icon="stock" title={t('production.equipmentCosts.noEquipment')} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pageEquipments.map((eq) => {
              const savedRate = eq.hourlyRate != null ? Number(eq.hourlyRate) : null;
              const hasDraft = eq.id in draftRates;
              const currentRate = hasDraft ? draftRates[eq.id] : (savedRate ?? 0);
              const isDirty = hasDraft && currentRate !== (savedRate ?? -1);
              const statusEnum = mapEquipmentStatus(eq.status);
              const subName = subsidiaries.find((s) => s.id === eq.subsidiaryId)?.subsidiaryName;

              return (
                <div
                  key={eq.id}
                  className={`bg-white rounded-[var(--radius-lg)] border p-5 transition-all space-y-4 ${
                    isDirty
                      ? 'border-[#84CC16] ring-1 ring-[#84CC16]/30 shadow-sm'
                      : 'border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)]'
                  }`}
                >
                  {/* En-tête machine + tarif vedette */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <EquipmentIllustration name={eq.equipmentName} status={statusEnum} size="sm" />
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-slate-900 truncate">{eq.equipmentName}</h4>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              statusEnum === EquipmentStatus.OPERATIONAL
                                ? 'bg-emerald-50 text-emerald-700'
                                : statusEnum === EquipmentStatus.NEEDS_MAINTENANCE
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {t(`equipements.status_${eq.status}`)}
                          </span>
                          {isSuperAdmin && subName && (
                            <span className="text-[11px] text-slate-400 truncate">{subName}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                        Tarif horaire
                      </p>
                      <p
                        className={`text-lg font-bold tabular-nums ${
                          savedRate == null && !hasDraft ? 'text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {savedRate == null && !hasDraft
                          ? 'Non défini'
                          : `${currentRate.toLocaleString('fr-FR')} F/h`}
                      </p>
                    </div>
                  </div>

                  {/* Curseur + Steppers −500 / +500 */}
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDraftFor(eq, currentRate - 500)}
                        className="h-8 w-8 flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                        title="- 500 F/h"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={50000}
                        step={500}
                        value={Math.min(50000, currentRate)}
                        onChange={(e) => setDraftFor(eq, Number(e.target.value))}
                        aria-label={`Tarif horaire ${eq.equipmentName}`}
                        className="flex-1 accent-[#84CC16] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => setDraftFor(eq, currentRate + 500)}
                        className="h-8 w-8 flex items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                        title="+ 500 F/h"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={currentRate}
                        onChange={(e) => setDraftFor(eq, parseFloat(e.target.value) || 0)}
                        className="h-8 w-24 px-2 text-right text-xs font-semibold tabular-nums rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                      />
                    </div>

                    {/* Pilules de paliers rapides */}
                    <div className="flex flex-wrap gap-1.5">
                      {RATE_PRESETS.map((preset) => {
                        const selected = currentRate === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDraftFor(eq, preset)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold ring-1 ring-[#D9F19C]'
                                : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {preset.toLocaleString('fr-FR')} F
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Projection cadences 1h / 4h / 8h + actions */}
                  <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span>
                        4h : <strong className="text-slate-700 tabular-nums">{(currentRate * 4).toLocaleString('fr-FR')} F</strong>
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        8h : <strong className="text-slate-700 tabular-nums">{(currentRate * 8).toLocaleString('fr-FR')} F</strong>
                      </span>
                    </div>

                    {isDirty && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftRates((prev) => {
                              const next = { ...prev };
                              delete next[eq.id];
                              return next;
                            })
                          }
                          className="h-7 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-[var(--radius-sm)] cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Annuler
                        </button>
                        <button
                          type="button"
                          disabled={savingId === eq.id}
                          onClick={() => {
                            setSavingId(eq.id);
                            saveCost({ equipmentId: eq.id, hourlyRate: currentRate });
                          }}
                          className="h-7 px-3 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 bg-[#c6e911] hover:bg-[#b4d60e] rounded-[var(--radius-sm)] disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                          {savingId === eq.id ? '...' : t('common.save')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <Pagination meta={equipmentsMeta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
};

export default EquipmentCostManagement;
