import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  GitBranch,
  Layers,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  getWorkflows,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
  getProductionEquipments,
  Workflow,
  CreateWorkflowDto,
} from '../../services/apiProduction/apiProduction';
import { getSubsidiaries } from '../../services/apiCommon/apiSubsidiaries';
import { Subsidiary, UserRole, Product, EquipmentStatus } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { getApiErrorMessage } from '../../utils/apiError';
import { getServicesCatalog } from '../../services/apiE-commerce/apiProducts';
import IconPlus from '../icons/IconPlus';
import IconEdit from '../icons/IconEdit';
import EmptyState from '../ui/EmptyState';
import IconDelete from '../icons/IconDelete';
import IconX from '../icons/IconX';
import ConfirmationModal from '../common/ConfirmationModal';
import { ErpSelect } from '../ui';
import { EquipmentIllustration } from '../maintenance/EquipmentVisuals';

interface StepInput {
  equipmentId: string;
  stepOrder: number;
}

interface WorkflowFormState {
  name: string;
  description: string;
  itemId: string;
  subsidiaryId: string;
  isActive: boolean;
  steps: StepInput[];
}

const EMPTY_FORM: WorkflowFormState = {
  name: '',
  description: '',
  itemId: '',
  subsidiaryId: '',
  isActive: true,
  steps: [],
};

const ProductionWorkflowManagement: React.FC = () => {
  const { user } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const isSuperAdmin =
    user?.userRole === UserRole.SUPER_ADMIN ||
    user?.additionalRoles?.includes(UserRole.SUPER_ADMIN) === true;

  const role = user?.activeRole ?? user?.userRole;
  const canCreate =
    isSuperAdmin ||
    (!!user?.subsidiaryId &&
      (role === UserRole.ADMIN || role === UserRole.PRODUCTION_DIRECTOR));
  const canManage = (w: Workflow) =>
    isSuperAdmin || (canCreate && w.subsidiaryId === user?.subsidiaryId);

  const [filterSubsidiaryId, setFilterSubsidiaryId] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Workflow | null>(null);
  const [form, setForm] = useState<WorkflowFormState>(EMPTY_FORM);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
    queryKey: ['subsidiaries'],
    queryFn: getSubsidiaries,
    enabled: isSuperAdmin,
  });

  const { data: workflows = [], isLoading } = useQuery<Workflow[]>({
    queryKey: ['workflows', filterSubsidiaryId],
    queryFn: () => getWorkflows(filterSubsidiaryId || undefined),
  });

  const filteredWorkflows = useMemo(
    () =>
      workflows.filter((workflow) =>
        [
          workflow.name,
          workflow.description,
          workflow.item?.name,
          workflow.steps.map((step) => step.equipment.equipmentName).join(' '),
        ].some((value) =>
          value?.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
        ),
      ),
    [workflows, search],
  );

  const targetSubsidiaryId =
    (isSuperAdmin ? form.subsidiaryId : user?.subsidiaryId) || undefined;
  const { data: configuredEquipments = [] } = useQuery({
    queryKey: ['equipment-configured', targetSubsidiaryId],
    queryFn: () => getProductionEquipments(targetSubsidiaryId),
  });

  const { data: services = [] } = useQuery<Product[]>({
    queryKey: ['services-catalog'],
    queryFn: getServicesCatalog,
  });

  const refreshWorkflows = () => {
    void queryClient.invalidateQueries({ queryKey: ['workflows'] });
    void queryClient.invalidateQueries({ queryKey: ['workflow-resolve'] });
  };

  const { mutate: create, isPending: isCreating } = useMutation({
    mutationFn: createWorkflow,
    onSuccess: () => {
      refreshWorkflows();
      closeForm();
    },
    onError: (err) => setError(getApiErrorMessage(err, t('production.workflows.form.createError'))),
  });

  const { mutate: edit, isPending: isEditing } = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: Partial<CreateWorkflowDto> }) =>
      updateWorkflow(id, dto),
    onSuccess: () => {
      refreshWorkflows();
      closeForm();
    },
    onError: (err) => setError(getApiErrorMessage(err, t('production.workflows.form.editError'))),
  });

  const { mutate: remove } = useMutation({
    mutationFn: deleteWorkflow,
    onSuccess: () => {
      refreshWorkflows();
      setDeletingId(null);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError('');
    setShowForm(true);
  };

  // Les machines du workflow global peuvent venir d'ailleurs : les étapes sont à recomposer.
  const openOverride = (w: Workflow) => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      name: w.name,
      description: w.description ?? '',
      itemId: w.itemId ?? '',
    });
    setError('');
    setShowForm(true);
  };

  const openEdit = (w: Workflow) => {
    setEditing(w);
    setForm({
      name: w.name,
      description: w.description ?? '',
      itemId: w.itemId ?? '',
      subsidiaryId: w.subsidiaryId ?? '',
      isActive: w.isActive,
      steps: [...w.steps]
        .sort((a, b) => a.stepOrder - b.stepOrder)
        .map((s) => ({ equipmentId: s.equipmentId, stepOrder: s.stepOrder })),
    });
    setError('');
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setForm(EMPTY_FORM);
    setError('');
  };

  const appendEquipmentStep = (equipmentId: string) => {
    setForm((f) => ({
      ...f,
      steps: [...f.steps, { equipmentId, stepOrder: f.steps.length + 1 }],
    }));
  };

  const moveStep = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= form.steps.length) return;
    setForm((f) => {
      const copy = [...f.steps];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return {
        ...f,
        steps: copy.map((s, i) => ({ ...s, stepOrder: i + 1 })),
      };
    });
  };

  const removeStep = (idx: number) => {
    setForm((f) => ({
      ...f,
      steps: f.steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, stepOrder: i + 1 })),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) {
      setError(t('production.workflows.form.nameRequired'));
      return;
    }
    if (form.steps.length === 0 || form.steps.some((s) => !s.equipmentId)) {
      setError(t('production.workflows.form.equipmentRequired'));
      return;
    }
    const dto: CreateWorkflowDto = {
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      itemId: form.itemId || undefined,
      ...(isSuperAdmin ? { subsidiaryId: form.subsidiaryId || null } : {}),
      isActive: form.isActive,
      steps: form.steps,
    };
    if (editing) {
      edit({ id: editing.id, dto });
    } else {
      create(dto);
    }
  };

  const isPending = isCreating || isEditing;

  return (
    <div className="space-y-5">
      {/* Barre d'outils */}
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

        <div className="flex items-center gap-2.5 flex-wrap">
          {isSuperAdmin && subsidiaries.length > 0 && (
            <ErpSelect
              ariaLabel="Filtrer par filiale"
              value={filterSubsidiaryId}
              onChange={setFilterSubsidiaryId}
              leadingIcon={<Building2 className="h-3.5 w-3.5 text-slate-400" />}
              options={[
                { value: '', label: t('production.workflows.allSubsidiaries') },
                ...subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName })),
              ]}
              className="min-w-[200px]"
            />
          )}
          {canCreate && (
            <button
              type="button"
              onClick={openCreate}
              className="h-9 flex items-center gap-1.5 px-3.5 bg-[#c6e911] text-slate-900 text-xs font-semibold rounded-[var(--radius-sm)] hover:bg-[#b4d60e] transition-colors cursor-pointer"
            >
              <IconPlus className="h-4 w-4" />
              {t('production.workflows.newWorkflow')}
            </button>
          )}
        </div>
      </div>

      {/* Liste des pipelines visuels */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-white border border-[var(--border)] rounded-[var(--radius-lg)] animate-pulse" />
          ))}
        </div>
      ) : filteredWorkflows.length === 0 ? (
        <div className="bg-white border border-dashed border-[var(--border)] rounded-[var(--radius-lg)]">
          <EmptyState icon="document" title={t('production.workflows.noWorkflow')} />
        </div>
      ) : (
        <div className="space-y-4">
          {filteredWorkflows.map((w) => {
            const sortedSteps = [...w.steps].sort((a, b) => a.stepOrder - b.stepOrder);
            const totalHourlyRate = sortedSteps.reduce(
              (sum, s) => sum + Number(s.equipment.costConfig?.hourlyRate ?? 0),
              0,
            );

            return (
              <div
                key={w.id}
                className="bg-white border border-[var(--border)] rounded-[var(--radius-lg)] p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 transition-colors space-y-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-[#F4FCE3] border border-[#D9F19C] text-[#4D6100] flex items-center justify-center shrink-0">
                        <GitBranch className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-sm font-semibold text-slate-900">{w.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                        {w.subsidiaryId
                          ? w.subsidiary?.subsidiaryName ?? w.subsidiaryId
                          : t('workflowScope.global')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          w.isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {w.isActive ? t('production.workflows.active') : t('production.workflows.inactive')}
                      </span>
                      {w.item && (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-full font-medium">
                          <Layers className="h-3 w-3" />
                          {w.item.name}
                        </span>
                      )}
                      {totalHourlyRate > 0 && (
                        <span className="text-[11px] px-2.5 py-0.5 bg-slate-100 text-slate-700 rounded-full font-semibold tabular-nums">
                          ∑ {totalHourlyRate.toLocaleString('fr-FR')} F/h
                        </span>
                      )}
                    </div>
                    {w.description && <p className="text-xs text-slate-500">{w.description}</p>}
                  </div>

                  {!canManage(w) && canCreate && !w.subsidiaryId && (
                    <button
                      type="button"
                      onClick={() => openOverride(w)}
                      className="shrink-0 text-xs font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900 cursor-pointer"
                    >
                      {t('workflowScope.createOverride')}
                    </button>
                  )}
                  {canManage(w) && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(w)}
                        className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        title={t('common.edit')}
                      >
                        <IconEdit className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingId(w.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        title={t('common.delete')}
                      >
                        <IconDelete className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Diagramme d'étapes connectées */}
                {sortedSteps.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">{t('production.workflows.noSteps')}</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {sortedSteps.map((s, idx) => {
                      const rate = s.equipment.costConfig?.hourlyRate;
                      return (
                        <React.Fragment key={s.id}>
                          <div className="flex items-center gap-2.5 px-3 py-2 rounded-[var(--radius-md)] bg-slate-50/90 border border-[var(--border)]">
                            <span className="h-5 w-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              {s.stepOrder}
                            </span>
                            <div>
                              <p className="text-xs font-semibold text-slate-800 leading-tight">
                                {s.equipment.equipmentName}
                              </p>
                              <p className="text-[10px] text-slate-400 tabular-nums">
                                {rate != null ? `${Number(rate).toLocaleString('fr-FR')} F/h` : 'Tarif non défini'}
                              </p>
                            </div>
                          </div>
                          {idx < sortedSteps.length - 1 && (
                            <ArrowRight className="h-4 w-4 text-[#84CC16] shrink-0" />
                          )}
                        </React.Fragment>
                      );
                    })}
                    <ArrowRight className="h-4 w-4 text-slate-300 shrink-0" />
                    <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-md)] bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Produit fini</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Constructeur Visuel de Pipeline */}
      {showForm && (
        <div
          className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4"
          onClick={closeForm}
        >
          <div
            className="bg-white rounded-[var(--radius-lg)] shadow-2xl w-full max-w-2xl border border-[var(--border)] flex flex-col animate-modal-in"
            style={{ maxHeight: '90vh' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)] shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editing ? t('production.workflows.form.editTitle') : t('production.workflows.form.createTitle')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cliquez sur les machines ci-dessous pour assembler votre chaîne d&apos;étapes.
                </p>
              </div>
              <button
                type="button"
                onClick={closeForm}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <IconX className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      {t('production.workflows.form.name')} *
                    </label>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder={t('production.workflows.form.namePlaceholder')}
                      className="w-full h-9 px-3 border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50 bg-white"
                      autoFocus
                    />
                  </div>
                  {isSuperAdmin && (
                    <ErpSelect
                      label={t('workflowScope.label')}
                      value={form.subsidiaryId}
                      onChange={(val) =>
                        setForm((f) =>
                          f.subsidiaryId === val ? f : { ...f, subsidiaryId: val, steps: [] },
                        )
                      }
                      helperText={t('workflowScope.changeHint')}
                      options={[
                        { value: '', label: t('workflowScope.global') },
                        ...subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName })),
                      ]}
                    />
                  )}
                  <ErpSelect
                    label={t('production.workflows.form.linkedService')}
                    value={form.itemId}
                    onChange={(val) => setForm((f) => ({ ...f, itemId: String(val) }))}
                    placeholder={t('production.workflows.form.noLinkedService')}
                    searchable
                    clearable
                    options={[
                      { value: '', label: t('production.workflows.form.noLinkedService') },
                      ...services.map((s) => ({ value: s.id, label: s.name })),
                    ]}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      {t('production.workflows.form.description')}
                    </label>
                    <input
                      type="text"
                      value={form.description}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      className="w-full h-9 px-3 border border-[var(--border-strong)] rounded-[var(--radius-sm)] text-xs focus:outline-none focus:ring-2 focus:ring-[#c6e911]/50 bg-white"
                      placeholder="Description optionnelle…"
                    />
                  </div>
                  <div className="pt-5">
                    <label className="flex items-center gap-2.5 cursor-pointer h-9 px-3 border border-[var(--border)] rounded-[var(--radius-sm)] hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={form.isActive}
                        onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                        className="accent-[#84CC16]"
                      />
                      <span className="text-xs font-medium text-slate-700">
                        {t('production.workflows.form.isActive')}
                      </span>
                    </label>
                  </div>
                </div>

                {/* Séquence assemblée (glisser/réordonner au clic) */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Chaîne sélectionnée ({form.steps.length} étape{form.steps.length > 1 ? 's' : ''})
                  </p>
                  {form.steps.length === 0 ? (
                    <div className="p-6 rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] text-center text-xs text-slate-400">
                      Aucune étape — cliquez sur une machine dans la palette ci-dessous pour démarrer la chaîne.
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 p-3 rounded-[var(--radius-md)] bg-slate-50 border border-[var(--border)]">
                      {form.steps.map((step, idx) => {
                        const eq = configuredEquipments.find((e) => e.id === step.equipmentId);
                        return (
                          <React.Fragment key={`${step.equipmentId}-${idx}`}>
                            <div className="flex items-center gap-2 px-2.5 py-2 rounded-[var(--radius-sm)] bg-white border border-[var(--border-strong)] shadow-2xs">
                              <span className="h-5 w-5 rounded-full bg-slate-900 text-white text-[10px] font-bold flex items-center justify-center">
                                {idx + 1}
                              </span>
                              <span className="text-xs font-semibold text-slate-800">
                                {eq?.equipmentName ?? 'Machine'}
                              </span>
                              <div className="flex items-center gap-0.5 ml-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveStep(idx, -1)}
                                  className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                  title="Avancer"
                                >
                                  <ArrowLeft className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === form.steps.length - 1}
                                  onClick={() => moveStep(idx, 1)}
                                  className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                                  title="Reculer"
                                >
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeStep(idx)}
                                  className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="Retirer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                            {idx < form.steps.length - 1 && (
                              <ArrowRight className="h-3.5 w-3.5 text-[#84CC16]" />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Palette de machines cliquables (1 clic = +1 étape) */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Ajouter une étape (cliquer pour ajouter à la chaîne)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {configuredEquipments.map((eq) => (
                      <button
                        key={eq.id}
                        type="button"
                        onClick={() => appendEquipmentStep(eq.id)}
                        className="flex items-center justify-between gap-2.5 p-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-white hover:border-[#84CC16] hover:bg-[#F4FCE3]/40 transition-all text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <EquipmentIllustration
                            name={eq.equipmentName}
                            status={EquipmentStatus.OPERATIONAL}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 truncate">{eq.equipmentName}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {eq.hourlyRate != null
                                ? `${eq.hourlyRate.toLocaleString('fr-FR')} F/h`
                                : t('production.equipmentCosts.unpriced')}
                            </p>
                          </div>
                        </div>
                        <span className="h-6 w-6 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                          <Plus className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {error && (
                  <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-[var(--radius-sm)] text-xs text-red-700 font-medium">
                    {error}
                  </div>
                )}
              </div>

              <div className="px-6 py-4 bg-slate-50/70 border-t border-[var(--border)] flex items-center justify-end gap-2.5 rounded-b-[var(--radius-lg)] shrink-0">
                <button
                  type="button"
                  onClick={closeForm}
                  className="h-9 px-4 text-xs font-medium text-slate-600 bg-white border border-[var(--border-strong)] rounded-[var(--radius-sm)] hover:bg-slate-50 cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="h-9 px-4 text-xs font-semibold text-slate-900 bg-[#c6e911] rounded-[var(--radius-sm)] hover:bg-[#b4d60e] disabled:opacity-50 cursor-pointer"
                >
                  {isPending
                    ? t('common.saving')
                    : editing
                      ? t('production.workflows.form.update')
                      : t('production.workflows.newWorkflow')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={!!deletingId}
        onClose={() => setDeletingId(null)}
        onConfirm={() => deletingId && remove(deletingId)}
        title={t('production.workflows.deleteConfirm.title')}
        message={t('production.workflows.deleteConfirm.message')}
      />
    </div>
  );
};

export default ProductionWorkflowManagement;
