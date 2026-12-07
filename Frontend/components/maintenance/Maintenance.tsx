import { isSuperAdmin as hasSuperAdminRole } from '../../utils/isSuperAdmin';
import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2, Wrench } from 'lucide-react';
import { Equipment, EquipmentStatus, Subsidiary, UserRole } from '../../types';
import { getEquipments, updateEquipment } from '../../services/apiMaintenance/apiEquipment';
import {
  createMaintenanceRecord,
  CreateMaintenanceRecordDto,
} from '../../services/apiMaintenance/apiMaintenance_record';
import { getSubsidiaries } from '../../services/apiCommon/apiSubsidiaries';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import IconSearch from '../icons/IconSearch';
import IconPlus from '../icons/IconPlus';
import EmptyState from '../ui/EmptyState';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';
import { ErpSelect, PageHeader } from '../ui';
import { EquipmentIllustration, MaintenanceCycleBar } from './EquipmentVisuals';

const CAN_LOG_MAINTENANCE = [UserRole.ADMIN, UserRole.PRODUCTION_DIRECTOR];

const STATUS_BADGE: Record<EquipmentStatus, string> = {
  [EquipmentStatus.OPERATIONAL]: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  [EquipmentStatus.NEEDS_MAINTENANCE]: 'bg-amber-50 text-amber-700 border border-amber-200',
  [EquipmentStatus.OUT_OF_SERVICE]: 'bg-red-50 text-red-700 border border-red-200',
};

const INTERVENTION_PRESETS = [
  { label: 'Révision préventive', template: 'Révision préventive périodique et contrôle des organes.' },
  { label: 'Calibration & réglage', template: 'Calibration complète et alignement des capteurs/têtes.' },
  { label: 'Dépannage correctif', template: 'Diagnostic et remise en état suite à incident technique.' },
  { label: 'Remplacement pièce', template: "Remplacement de pièce d'usure et test de charge." },
];

const QUICK_COST_PRESETS = [0, 15000, 35000, 75000, 150000];

const Maintenance: React.FC = () => {
  const { t, formatCurrency } = useI18n();
  const toast = useToast();
  const { subsidiary, user } = useAuth();
  const queryClient = useQueryClient();

  const isSuperAdmin = hasSuperAdminRole(user);
  const role = user?.activeRole ?? user?.userRole;
  const canLogMaintenance = !isSuperAdmin && !!role && CAN_LOG_MAINTENANCE.includes(role);

  const [subsidiaryFilter, setSubsidiaryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<EquipmentStatus | ''>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState('');
  const [form, setForm] = useState({
    maintenanceDate: new Date().toISOString().split('T')[0],
    technician: '',
    description: '',
    maintenanceCost: 0,
  });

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
    let list = equipment;
    if (statusFilter) list = list.filter((e) => e.status === statusFilter);
    if (search) {
      const term = search.toLowerCase();
      list = list.filter((e) => e.equipmentName.toLowerCase().includes(term));
    }
    return list;
  }, [equipment, statusFilter, search]);

  useEffect(() => {
    if (!selectedId && filteredEquipment.length > 0) {
      setSelectedId(filteredEquipment[0].id);
    }
  }, [filteredEquipment, selectedId]);

  const { pageItems: pageEquipment, meta: equipmentMeta, setPage } = useClientPagination(filteredEquipment, 8);

  const { mutate: addRecord, isPending } = useMutation({
    mutationFn: (data: CreateMaintenanceRecordDto) => createMaintenanceRecord(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['equipment'] });
      toast.success('Intervention enregistrée !', 'Le journal de maintenance a été mis à jour.');
      setShowAddForm(false);
      setSelectedPreset('');
      setForm({
        maintenanceDate: new Date().toISOString().split('T')[0],
        technician: '',
        description: '',
        maintenanceCost: 0,
      });
    },
    onError: () => toast.error('Erreur', "Impossible d'enregistrer l'intervention."),
  });

  const { mutate: updateStatusMutation, isPending: isUpdatingStatus } = useMutation({
    mutationFn: ({ id, status }: { id: string; status: EquipmentStatus }) => updateEquipment(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['equipment'] });
      toast.success('Statut mis à jour', '');
    },
    onError: () => toast.error('Erreur', 'Impossible de changer le statut.'),
  });

  const selectedEquipment = useMemo(
    () => equipment.find((e) => e.id === selectedId) ?? null,
    [equipment, selectedId],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    addRecord({
      equipmentId: selectedId,
      ...form,
      maintenanceDate: new Date(form.maintenanceDate).toISOString(),
    });
  };

  const sortedHistory = useMemo(() => {
    if (!selectedEquipment) return [];
    return [...(selectedEquipment.maintenanceRecords ?? [])].sort(
      (a, b) => new Date(b.maintenanceDate).getTime() - new Date(a.maintenanceDate).getTime(),
    );
  }, [selectedEquipment]);

  const operationalPct = equipment.length
    ? Math.round(
        (equipment.filter((e) => e.status === EquipmentStatus.OPERATIONAL).length / equipment.length) * 100,
      )
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Production & Opérations' },
          { label: t('maintenance.title') },
        ]}
        title={t('maintenance.title')}
        subtitle={t('maintenance.description')}
        actions={
          <div className="flex items-center gap-3 flex-wrap">
            {equipment.length > 0 && (
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{operationalPct} % du parc opérationnel</span>
              </div>
            )}
            {isSuperAdmin && subsidiaries.length > 0 && (
              <ErpSelect
                ariaLabel="Filtrer par filiale"
                value={subsidiaryFilter}
                onChange={(val) => {
                  setSubsidiaryFilter(val);
                  setSelectedId(null);
                }}
                leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
                options={[
                  { value: '', label: 'Toutes les filiales' },
                  ...subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName })),
                ]}
                className="min-w-[195px]"
              />
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ── Colonne gauche : Cartes machines visuelles (style VANTUS Delivery) ── */}
        <div className="lg:col-span-5 bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden flex flex-col">
          <div className="p-4 border-b border-[var(--border)] space-y-3">
            <div className="flex gap-1.5 flex-wrap">
              {(['', ...Object.values(EquipmentStatus)] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                    statusFilter === s
                      ? 'bg-[#F4FCE3] text-[#2F3E00] ring-1 ring-[#D9F19C]'
                      : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {s === '' ? 'Tous' : t(`maintenance.status_${s}`)}
                </button>
              ))}
            </div>

            <div className="relative">
              <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                placeholder="Rechercher un équipement…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-3 text-xs border border-[var(--border-strong)] rounded-[var(--radius-sm)] bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
              />
            </div>
          </div>

          <div className="p-3 space-y-2.5 overflow-y-auto max-h-[580px]">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-20 bg-slate-50 rounded-[var(--radius-md)] animate-pulse" />
              ))
            ) : filteredEquipment.length === 0 ? (
              <EmptyState icon="stock" title={t('maintenance.noEquipment')} />
            ) : (
              pageEquipment.map((item) => {
                const isSelected = item.id === selectedId;
                const nextDate = new Date(item.nextMaintenanceDate);
                const overdue = nextDate < new Date();
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id);
                      setShowAddForm(false);
                    }}
                    className={`w-full text-left p-3 rounded-[var(--radius-md)] border transition-all cursor-pointer flex items-center gap-3 ${
                      isSelected
                        ? 'bg-[#F4FCE3]/55 border-[#84CC16] ring-1 ring-[#84CC16]/30'
                        : 'bg-white border-[var(--border)] hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <EquipmentIllustration name={item.equipmentName} status={item.status} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 truncate">{item.equipmentName}</p>
                        <span className={`text-[10px] font-semibold shrink-0 ${overdue ? 'text-red-600' : 'text-slate-400'}`}>
                          {nextDate.toLocaleDateString('fr-FR')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_BADGE[item.status]}`}>
                          {t(`maintenance.status_${item.status}`)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {item.maintenanceRecords?.length ?? 0} interv.
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {!isLoading && <Pagination meta={equipmentMeta} onPageChange={setPage} />}
        </div>

        {/* ── Colonne droite : Fiche Hero Technique + Interventions tactiles ── */}
        <div className="lg:col-span-7 space-y-5">
          {selectedEquipment ? (
            <>
              {/* Hero Card Machine */}
              <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
                <div className="p-5 sm:p-6 bg-gradient-to-br from-slate-50/80 via-white to-[#F4FCE3]/35 border-b border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="flex items-center gap-4 min-w-0">
                    <EquipmentIllustration
                      name={selectedEquipment.equipmentName}
                      status={selectedEquipment.status}
                      size="lg"
                    />
                    <div className="min-w-0 space-y-1.5">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_BADGE[selectedEquipment.status]}`}>
                        {t(`maintenance.status_${selectedEquipment.status}`)}
                      </span>
                      <h3 className="text-lg font-bold text-slate-900 truncate">
                        {selectedEquipment.equipmentName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Valeur d&apos;acquisition :{' '}
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatCurrency(selectedEquipment.acquisitionValue)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Switch statut 1 clic (Admin / Dir Production) */}
                  {!isSuperAdmin && canLogMaintenance && (
                    <div className="flex sm:flex-col gap-1.5 shrink-0">
                      {Object.values(EquipmentStatus).map((st) => {
                        const active = selectedEquipment.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={isUpdatingStatus || active}
                            onClick={() => updateStatusMutation({ id: selectedEquipment.id, status: st })}
                            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-all cursor-pointer disabled:cursor-default ${
                              active
                                ? 'bg-[var(--brand-soft)] border border-[#D9F19C] text-[var(--brand-text)]'
                                : 'bg-white border border-[var(--border)] text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {t(`maintenance.status_${st}`)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Jauge cycle + Dates clés */}
                <div className="px-5 py-4 border-b border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                  <div className="sm:col-span-1">
                    <MaintenanceCycleBar
                      lastDate={selectedEquipment.lastMaintenanceDate}
                      nextDate={selectedEquipment.nextMaintenanceDate}
                    />
                  </div>
                  <div className="text-left sm:text-center">
                    <p className="text-[11px] text-slate-400">Dernière intervention</p>
                    <p className="text-xs font-semibold text-slate-800 mt-0.5">
                      {new Date(selectedEquipment.lastMaintenanceDate).toLocaleDateString('fr-FR')}
                    </p>
                  </div>
                  <div className="text-left sm:text-center">
                    <p className="text-[11px] text-slate-400">Prochaine échéance</p>
                    <p
                      className={`text-xs font-semibold mt-0.5 ${
                        new Date(selectedEquipment.nextMaintenanceDate) < new Date()
                          ? 'text-red-600'
                          : 'text-slate-800'
                      }`}
                    >
                      {new Date(selectedEquipment.nextMaintenanceDate).toLocaleDateString('fr-FR')}
                    </p>
                  </div>
                </div>

                {/* Ajout rapide d'intervention avec presets tactiles */}
                {canLogMaintenance && (
                  <div className="px-5 py-4 border-b border-[var(--border)] bg-slate-50/40">
                    {!showAddForm ? (
                      <button
                        type="button"
                        onClick={() => setShowAddForm(true)}
                        className="h-9 inline-flex items-center gap-2 px-4 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors cursor-pointer"
                      >
                        <IconPlus className="h-4 w-4" />
                        <span>{t('maintenance.logMaintenance')}</span>
                      </button>
                    ) : (
                      <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                            Type d&apos;intervention (sélection rapide)
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {INTERVENTION_PRESETS.map((p) => (
                              <button
                                key={p.label}
                                type="button"
                                onClick={() => {
                                  setSelectedPreset(p.label);
                                  setForm((prev) => ({ ...prev, description: p.template }));
                                }}
                                className={`px-2.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${
                                  selectedPreset === p.label
                                    ? 'bg-[#F4FCE3] text-[#2F3E00] font-semibold ring-1 ring-[#84CC16]'
                                    : 'bg-white border border-[var(--border)] text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              {t('maintenance.form.maintenanceDate')} <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="date"
                              value={form.maintenanceDate}
                              onChange={(e) => setForm((p) => ({ ...p, maintenanceDate: e.target.value }))}
                              required
                              className="w-full h-9 border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                              {t('maintenance.form.technician')} <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              value={form.technician}
                              onChange={(e) => setForm((p) => ({ ...p, technician: e.target.value }))}
                              required
                              placeholder="Nom du technicien"
                              className="w-full h-9 border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-3 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            {t('maintenance.form.description')} <span className="text-red-500">*</span>
                          </label>
                          <textarea
                            value={form.description}
                            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                            required
                            rows={2}
                            placeholder="Travaux effectués ou sélectionnez un type ci-dessus…"
                            className="w-full border border-[var(--border-strong)] rounded-[var(--radius-sm)] p-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50 resize-none"
                          />
                        </div>

                        <div className="space-y-2">
                          <label className="block text-xs font-semibold text-slate-600">
                            {t('maintenance.form.cost')} (FCFA)
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {QUICK_COST_PRESETS.map((amount) => (
                              <button
                                key={amount}
                                type="button"
                                onClick={() => setForm((p) => ({ ...p, maintenanceCost: amount }))}
                                className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-medium tabular-nums cursor-pointer transition-colors ${
                                  form.maintenanceCost === amount
                                    ? 'bg-[var(--brand-soft)] border border-[#D9F19C] text-[var(--brand-text)] font-semibold'
                                    : 'bg-white border border-[var(--border)] text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {amount === 0 ? 'Garantie (0 F)' : `${amount.toLocaleString('fr-FR')} F`}
                              </button>
                            ))}
                            <input
                              type="number"
                              min={0}
                              value={form.maintenanceCost}
                              onChange={(e) => setForm((p) => ({ ...p, maintenanceCost: parseFloat(e.target.value) || 0 }))}
                              className="h-8 w-28 border border-[var(--border-strong)] rounded-[var(--radius-sm)] px-2.5 text-xs bg-white text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setShowAddForm(false)}
                            className="h-9 px-3.5 text-xs font-medium text-slate-600 bg-white border border-[var(--border-strong)] rounded-[var(--radius-sm)] hover:bg-slate-50 cursor-pointer"
                          >
                            {t('common.cancel')}
                          </button>
                          <button
                            type="submit"
                            disabled={isPending}
                            className="h-9 px-4 text-xs font-semibold text-slate-900 bg-[#c6e911] rounded-[var(--radius-sm)] hover:bg-[#b4d60e] disabled:opacity-50 cursor-pointer"
                          >
                            {isPending ? 'Enregistrement…' : t('common.save')}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* Historique des interventions */}
                <div className="p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
                    {t('maintenance.history')}
                    <span className="ml-2 bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full text-[10px]">
                      {sortedHistory.length}
                    </span>
                  </p>

                  {sortedHistory.length === 0 ? (
                    <EmptyState
                      icon="document"
                      title="Aucune intervention enregistrée."
                      description={!isSuperAdmin ? `Cliquez sur « ${t('maintenance.logMaintenance')} » ci-dessus.` : undefined}
                    />
                  ) : (
                    <ol className="relative border-l border-[var(--border)] space-y-0 ml-2">
                      {sortedHistory.map((record, idx) => (
                        <li key={record.id} className="ml-5 pb-4 last:pb-0">
                          <span
                            className={`absolute -left-2 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white ${
                              idx === 0 ? 'bg-[#84CC16]' : 'bg-slate-200'
                            }`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${idx === 0 ? 'bg-white' : 'bg-slate-400'}`} />
                          </span>
                          <div className="bg-slate-50/70 rounded-[var(--radius-md)] px-4 py-3 border border-[var(--border)]">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <time className="text-xs font-medium text-slate-500">
                                {new Date(record.maintenanceDate).toLocaleDateString('fr-FR', {
                                  day: 'numeric',
                                  month: 'long',
                                  year: 'numeric',
                                })}
                              </time>
                              <span className="text-xs font-bold tabular-nums text-slate-800">
                                {formatCurrency(record.maintenanceCost)}
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-[#4D6100]">{record.technician}</p>
                            <p className="text-xs text-slate-700 mt-1">{record.description}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center py-24 text-center">
              <Wrench className="w-9 h-9 text-slate-300 mb-3" />
              <p className="text-sm font-medium text-slate-500">Sélectionnez un équipement</p>
              <p className="text-xs text-slate-400 mt-1">
                dans la liste à gauche pour afficher sa fiche technique et son journal
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Maintenance;
