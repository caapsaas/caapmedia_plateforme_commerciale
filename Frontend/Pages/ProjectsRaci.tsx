import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarOff,
  Download,
  FolderKanban,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import RaciMatrixSection from '../components/raci/RaciMatrixSection';
import {
  Badge,
  BadgeVariant,
  Button,
  ErpKpiCard,
  ErpSelect,
  PageHeader,
  TabBar,
} from '../components/ui';
import EmptyState from '../components/ui/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useI18n } from '../i18n';
import { getSubsidiaries } from '../services/apiCommon/apiSubsidiaries';
import {
  bulkReassignRaciUser,
  createRaciProject,
  createRaciTemplate,
  deleteRaciTemplate,
  downloadRaciMatricesCsv,
  getMyRaciCockpit,
  getRaciMatrices,
  getRaciProjects,
  getRaciTemplates,
  listRaciAssignableUsers,
  updateRaciProject,
} from '../services/apiRaci/apiRaci';
import {
  RaciProject,
  RaciProjectStatus,
  RaciTemplate,
  RaciRole,
  Subsidiary,
  UserRole,
} from '../types';
import { getApiErrorMessage } from '../utils/apiError';
import { useClientPagination } from '../hooks/useClientPagination';
import Pagination from '../components/common/Pagination';
import ConfirmationModal from '../components/common/ConfirmationModal';
import { isSuperAdmin as hasSuperAdminRole } from '../utils/isSuperAdmin';

type ProjectsTab = 'projects' | 'cockpit' | 'matrices' | 'templates';
const PROJECT_STATUSES: RaciProjectStatus[] = ['DRAFT', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'];
const PROJECT_BADGE: Record<RaciProjectStatus, BadgeVariant> = {
  DRAFT: 'neutral',
  ACTIVE: 'info',
  ON_HOLD: 'warning',
  COMPLETED: 'success',
  ARCHIVED: 'neutral',
};
const ROLES_FILTER: Array<'ALL' | RaciRole> = ['ALL', 'R', 'A', 'C', 'I'];

const ProjectsRaci: React.FC = () => {
  const { t, language } = useI18n();
  const { user, subsidiary } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const isSuperAdmin = hasSuperAdminRole(user);
  const activeRole = user?.activeRole ?? user?.userRole;
  // Ces droits reprennent ceux du contrôleur RACI.
  const canManageTemplates =
    isSuperAdmin || activeRole === UserRole.ADMIN || activeRole === UserRole.PRODUCTION_DIRECTOR;
  const canDeleteTemplates = isSuperAdmin || activeRole === UserRole.ADMIN;
  const canCreateProjects = !isSuperAdmin;
  const canManageProject = (project: RaciProject) =>
    !isSuperAdmin && (activeRole === UserRole.ADMIN || project.ownerId === user?.id);
  const canBulkReassign =
    isSuperAdmin || activeRole === UserRole.ADMIN || activeRole === UserRole.HR_MANAGER;

  const [activeTab, setActiveTab] = useState<ProjectsTab>('projects');
  const [subsidiaryFilter, setSubsidiaryFilter] = useState('');
  const [cockpitRole, setCockpitRole] = useState<'ALL' | RaciRole>('ALL');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [openMatrixId, setOpenMatrixId] = useState<string | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<RaciTemplate | null>(null);

  // Create project modal
  const [showNewProject, setShowNewProject] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projCategory, setProjCategory] = useState('TRANSVERSE');
  const [projDueDate, setProjDueDate] = useState('');
  const [projDescription, setProjDescription] = useState('');
  const [projTemplateId, setProjTemplateId] = useState('');

  // Create template modal
  const [showNewTemplate, setShowNewTemplate] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('OPERATIONNEL');
  const [tplSteps, setTplSteps] = useState<
    Array<{
      title: string;
      isFinancialControl: boolean;
      blockingConsultation: boolean;
      defaultDurationDays: number;
    }>
  >([{ title: t('raci.defaultStep'), isFinancialControl: false, blockingConsultation: false, defaultDurationDays: 3 }]);

  // Bulk reassign state
  const [showReassign, setShowReassign] = useState(false);
  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [reassignReason, setReassignReason] = useState('');

  const scopedSubId = isSuperAdmin ? subsidiaryFilter || undefined : subsidiary?.id;

  const { data: subsidiaries = [] } = useQuery<Subsidiary[]>({
    queryKey: ['subsidiaries-list'],
    queryFn: getSubsidiaries,
    enabled: isSuperAdmin,
  });

  const { data: projects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ['raci-projects', scopedSubId],
    queryFn: () => getRaciProjects({ subsidiaryId: scopedSubId }),
    enabled: isSuperAdmin || !!subsidiary,
  });

  const { data: templates = [], isLoading: loadingTemplates } = useQuery({
    queryKey: ['raci-templates', scopedSubId],
    queryFn: () => getRaciTemplates(scopedSubId),
    enabled: activeTab === 'templates' || showNewProject,
  });

  const { data: matrices = [], isLoading: loadingMatrices } = useQuery({
    queryKey: ['raci-matrices', scopedSubId],
    queryFn: () => getRaciMatrices(scopedSubId),
    enabled: activeTab === 'matrices',
  });

  const { data: cockpit, isLoading: loadingCockpit } = useQuery({
    queryKey: ['raci-cockpit', cockpitRole, scopedSubId],
    queryFn: () => getMyRaciCockpit({ role: cockpitRole, subsidiaryId: scopedSubId }),
    enabled: activeTab === 'cockpit',
  });

  const { data: users = [] } = useQuery({
    queryKey: ['raci-users', scopedSubId],
    queryFn: () => listRaciAssignableUsers(scopedSubId),
    enabled: showReassign,
  });

  const userOptions = useMemo(
    () =>
      users.map((u) => ({
        value: u.id,
        label: `${u.userName}${u.userRole ? ` (${t(`roles.${u.userRole}`)})` : ''}`,
      })),
    [users, t],
  );

  const projectPages = useClientPagination(projects);
  const cockpitPages = useClientPagination(cockpit?.items ?? []);
  const matrixPages = useClientPagination(matrices);

  const selectedProject: RaciProject | null =
    projects.find((p) => p.id === selectedProjectId) ?? projects[0] ?? null;

  const invalidateRaci = () => {
    for (const key of ['raci-projects', 'raci-matrices', 'raci-templates', 'raci-cockpit', 'raci-matrix']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  const { mutate: runMutation, isPending } = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      invalidateRaci();
      toast.success(t('workshop.saved'));
    },
    onError: (err) => toast.error(getApiErrorMessage(err, t('workshop.error'))),
  });

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim()) return;
    runMutation(async () => {
      const created = await createRaciProject({
        title: projTitle.trim(),
        category: projCategory || undefined,
        description: projDescription.trim() || undefined,
        dueDate: projDueDate || undefined,
        subsidiaryId: scopedSubId,
        templateId: projTemplateId || undefined,
      });
      setSelectedProjectId(created.id);
      setShowNewProject(false);
      setProjTitle('');
      setProjDescription('');
      setProjDueDate('');
      setProjTemplateId('');
    });
  };

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || tplSteps.some((s) => !s.title.trim())) return;
    runMutation(async () => {
      await createRaciTemplate({
        name: tplName.trim(),
        category: tplCategory || 'GENERAL',
        subsidiaryId: isSuperAdmin ? subsidiaryFilter || null : subsidiary?.id ?? null,
        steps: tplSteps.map((s, idx) => ({
          stepOrder: idx + 1,
          title: s.title.trim(),
          isFinancialControl: s.isFinancialControl,
          blockingConsultation: s.blockingConsultation,
          defaultDurationDays: Number(s.defaultDurationDays) || 3,
        })),
      });
      setShowNewTemplate(false);
      setTplName('');
      setTplSteps([
        { title: t('raci.defaultStep'), isFinancialControl: false, blockingConsultation: false, defaultDurationDays: 3 },
      ]);
    });
  };

  const handleBulkReassign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromUserId || !toUserId || fromUserId === toUserId || !reassignReason.trim()) return;
    runMutation(async () => {
      const res = await bulkReassignRaciUser({
        fromUserId,
        toUserId,
        subsidiaryId: scopedSubId,
        reason: reassignReason.trim(),
      });
      toast.success(t('raci.reassigned', { count: res.reassignedCount }));
      setShowReassign(false);
      setFromUserId('');
      setToUserId('');
      setReassignReason('');
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[
          { label: t('navV3.hrProjectsAdmin') },
          { label: t('raci.title') },
        ]}
        title={t('raci.title')}
        subtitle={t('raci.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && (
              <ErpSelect
                value={subsidiaryFilter}
                onChange={setSubsidiaryFilter}
                className="w-48"
                options={[
                  { value: '', label: t('auditPage.filters.all') },
                  ...subsidiaries.map((s) => ({ value: s.id, label: s.subsidiaryName })),
                ]}
              />
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void downloadRaciMatricesCsv(scopedSubId)}
            >
              <Download className="h-3.5 w-3.5" />
              {t('raci.exportCsv')}
            </Button>
            {canBulkReassign && (
              <Button size="sm" variant="secondary" onClick={() => setShowReassign(true)}>
                <RefreshCw className="h-3.5 w-3.5" />
                {t('raci.reassignUser')}
              </Button>
            )}
            {canCreateProjects && (
              <Button size="sm" onClick={() => setShowNewProject(true)}>
                <Plus className="h-3.5 w-3.5" />
                {t('raci.newProject')}
              </Button>
            )}
          </div>
        }
      >
        <TabBar<ProjectsTab>
          active={activeTab}
          onChange={setActiveTab}
          tabs={[
            { value: 'projects', label: t('raci.tabs.projects'), badge: projects.length },
            { value: 'cockpit', label: t('raci.tabs.cockpit') },
            { value: 'matrices', label: t('raci.tabs.matrices') },
            { value: 'templates', label: t('raci.tabs.templates') },
          ]}
        />
      </PageHeader>

      {/* ONGLET 1 — PROJETS */}
      {activeTab === 'projects' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-1 space-y-2.5">
            {loadingProjects ? (
              <div className="h-48 rounded-lg bg-white border border-[var(--border)] animate-pulse" />
            ) : projects.length === 0 ? (
              <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4">
                <EmptyState
                  icon="document"
                  title={t('raci.tabs.projects')}
                  description={t('raci.empty.projects')}
                />
              </div>
            ) : (
              projectPages.pageItems.map((project) => {
                const active = selectedProject?.id === project.id;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => setSelectedProjectId(project.id)}
                    className={`w-full text-left rounded-[var(--radius-lg)] border p-4 transition-[border-color,box-shadow,background-color] duration-150 ${
                      active
                        ? 'bg-[#F4FCE3]/35 border-[#C6E911] ring-2 ring-[#C6E911]/25 shadow-xs'
                        : 'bg-white border-[var(--border)] hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono text-slate-400">{project.code}</span>
                        <h3 className="text-sm font-semibold text-slate-900 mt-0.5">{project.title}</h3>
                      </div>
                      <Badge variant={PROJECT_BADGE[project.status]} size="sm">
                        {t(`raci.statuses.${project.status}`)}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-2">
                      {project.owner?.userName ?? '—'}
                      {project.dueDate ? ` · ${new Date(project.dueDate).toLocaleDateString(language)}` : ''}
                    </p>
                  </button>
                );
              })
            )}
            <Pagination meta={projectPages.meta} onPageChange={projectPages.setPage} />
          </div>

          <div className="lg:col-span-2">
            {selectedProject ? (
              <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <FolderKanban className="h-4 w-4 text-slate-500" />
                      <span className="text-xs font-mono text-slate-400">{selectedProject.code}</span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-900 mt-1">{selectedProject.title}</h2>
                    {selectedProject.description && (
                      <p className="text-sm text-slate-600 mt-1">{selectedProject.description}</p>
                    )}
                  </div>
                  {canManageProject(selectedProject) && (
                    <ErpSelect<RaciProjectStatus>
                      value={selectedProject.status}
                      disabled={isPending}
                      onChange={(status) =>
                        runMutation(() => updateRaciProject(selectedProject.id, { status }))
                      }
                      className="w-40"
                      options={PROJECT_STATUSES.map((s) => ({
                        value: s,
                        label: t(`raci.statuses.${s}`),
                      }))}
                    />
                  )}
                </div>

                <RaciMatrixSection
                  targetType="PROJECT"
                  targetId={selectedProject.id}
                  defaultTitle={`${selectedProject.code} — ${selectedProject.title}`}
                  ownerId={selectedProject.ownerId}
                />
              </div>
            ) : (
              <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center text-sm text-slate-400">
                {t('raci.noMatrix')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ONGLET 2 — COCKPIT RACI */}
      {activeTab === 'cockpit' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <ErpKpiCard label={t('raci.roles.R')} value={cockpit?.counts.R ?? 0} tone="indigo" />
            <ErpKpiCard label={t('raci.roles.A')} value={cockpit?.counts.A ?? 0} tone="lime" />
            <ErpKpiCard label={t('raci.roles.C')} value={cockpit?.counts.C ?? 0} tone="amber" />
            <ErpKpiCard label={t('raci.roles.I')} value={cockpit?.counts.I ?? 0} tone="slate" />
            <ErpKpiCard label={t('raci.overdue')} value={cockpit?.counts.overdue ?? 0} tone="rose" />
            <ErpKpiCard label={t('raci.leaveWarning')} value={cockpit?.counts.leaveConflicts ?? 0} tone="amber" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ROLES_FILTER.map((rf) => (
              <button
                key={rf}
                type="button"
                onClick={() => setCockpitRole(rf)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  cockpitRole === rf
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border-[#D9F19C]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {rf === 'ALL' ? t('raci.allRoles') : t(`raci.roles.${rf}`)}
              </button>
            ))}
          </div>

          {loadingCockpit ? (
            <div className="h-40 rounded-lg bg-white border animate-pulse" />
          ) : !cockpit || cockpit.items.length === 0 ? (
            <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-6 text-center text-sm text-slate-500">
              {t('raci.emptyCockpit')}
            </div>
          ) : (
            <div className="space-y-2.5">
              {cockpitPages.pageItems.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.myRoles.map((r) => (
                        <Badge key={r} variant="info" size="sm">
                          {r}
                        </Badge>
                      ))}
                      <span className="font-semibold text-sm text-slate-900">{item.title}</span>
                      <Badge variant="neutral" size="sm">
                        {t(`raci.statuses.${item.status}`)}
                      </Badge>
                      {item.isOverdue && (
                        <Badge variant="danger" size="sm">
                          <AlertTriangle className="h-3 w-3 mr-1 inline" />
                          {t('raci.overdue')}
                        </Badge>
                      )}
                      {item.hasLeaveConflict && (
                        <Badge variant="warning" size="sm">
                          <CalendarOff className="h-3 w-3 mr-1 inline" />
                          {t('raci.leaveWarning')}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {item.matrix.title}
                      {item.dueDate ? ` · ${t('raci.dueDate')} ${new Date(item.dueDate).toLocaleDateString(language)}` : ''}
                    </p>
                  </div>
                  {item.matrix.project && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSelectedProjectId(item.matrix.project!.id);
                        setActiveTab('projects');
                      }}
                    >
                      {t('raci.tabs.projects')}
                    </Button>
                  )}
                </div>
              ))}
              <Pagination meta={cockpitPages.meta} onPageChange={cockpitPages.setPage} />
            </div>
          )}
        </div>
      )}

      {/* ONGLET 3 — MATRICES TRANSVERSES */}
      {activeTab === 'matrices' && (
        <div className="space-y-4">
          {loadingMatrices ? (
            <div className="h-40 rounded-lg bg-white border animate-pulse" />
          ) : matrices.length === 0 ? (
            <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-6 text-center text-sm text-slate-500">
              {t('raci.noMatrix')}
            </div>
          ) : (
            matrixPages.pageItems.map((m) => (
              <div
                key={m.id}
                className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{m.title}</h3>
                    <p className="text-xs text-slate-500">
                      {m.project
                        ? t('raci.target.project', { code: m.project.code, title: m.project.title })
                        : m.order
                          ? t('raci.target.order', { id: m.order.id, customer: m.order.customerName })
                          : m.meeting
                            ? t('raci.target.meeting', { title: m.meeting.title })
                            : t('raci.target.none')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral" size="sm">
                      {t('raci.stepsSummary', {
                        count: m.steps.length,
                        approved: m.steps.filter((s) => s.status === 'APPROVED').length,
                      })}
                    </Badge>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-expanded={openMatrixId === m.id}
                      onClick={() => setOpenMatrixId((current) => (current === m.id ? null : m.id))}
                    >
                      {t(openMatrixId === m.id ? 'raci.hideMatrix' : 'raci.showMatrix')}
                    </Button>
                  </div>
                </div>
                {openMatrixId !== m.id ? null : m.project ? (
                  <RaciMatrixSection targetType="PROJECT" targetId={m.project.id} />
                ) : m.order ? (
                  <RaciMatrixSection targetType="ORDER" targetId={m.order.id} />
                ) : m.meeting ? (
                  <RaciMatrixSection targetType="MEETING" targetId={m.meeting.id} />
                ) : null}
              </div>
            ))
          )}
          <Pagination meta={matrixPages.meta} onPageChange={matrixPages.setPage} />
        </div>
      )}

      {/* ONGLET 4 — MODÈLES RACI */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          {canManageTemplates && (
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setShowNewTemplate(true)}>
                <Plus className="h-3.5 w-3.5" />
                {t('raci.newTemplate')}
              </Button>
            </div>
          )}

          {loadingTemplates ? (
            <div className="h-40 rounded-lg bg-white border animate-pulse" />
          ) : templates.length === 0 ? (
            <div className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-6 text-center text-sm text-slate-500">
              {t('raci.empty.templates')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{tpl.name}</h4>
                      <p className="text-xs text-slate-500">
                        {tpl.category} · {t(tpl.subsidiaryId ? 'raci.scope.subsidiary' : 'raci.scope.global')}
                      </p>
                    </div>
                    {canDeleteTemplates && (isSuperAdmin || tpl.subsidiaryId === user?.subsidiaryId) && (
                      <button
                        type="button"
                        onClick={() => setDeletingTemplate(tpl)}
                        aria-label={t('raci.deleteTemplate')}
                        title={t('raci.deleteTemplate')}
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <ol className="space-y-1 text-xs text-slate-700 list-decimal list-inside">
                    {tpl.steps.map((s) => (
                      <li key={s.id}>
                        {s.title}
                        {s.isFinancialControl ? ' (R≠A)' : ''}
                        {s.blockingConsultation ? ` (${t('raci.blockingShort')})` : ''}
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL NOUVEAU PROJET */}
      {showNewProject && (
        <div
          className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4"
          onClick={() => setShowNewProject(false)}
        >
          <div
            className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">{t('raci.newProject')}</h3>
            <form onSubmit={handleCreateProject} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.form.title')}</label>
                <input
                  type="text"
                  value={projTitle}
                  onChange={(e) => setProjTitle(e.target.value)}
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.form.category')}</label>
                  <input
                    type="text"
                    value={projCategory}
                    onChange={(e) => setProjCategory(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.dueDate')}</label>
                  <input
                    type="date"
                    value={projDueDate}
                    onChange={(e) => setProjDueDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.fromTemplate')}</label>
                <ErpSelect
                  value={projTemplateId}
                  onChange={setProjTemplateId}
                  options={[
                    { value: '', label: t('raci.noTemplate') },
                    ...templates.map((tpl) => ({
                      value: tpl.id,
                      label: `${tpl.name} (${tpl.steps.length})`,
                    })),
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.form.description')}</label>
                <textarea
                  value={projDescription}
                  onChange={(e) => setProjDescription(e.target.value)}
                  rows={3}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setShowNewProject(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={isPending}>
                  {t('common.save')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL NOUVEAU MODÈLE RACI */}
      {showNewTemplate && (
        <div
          className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4"
          onClick={() => setShowNewTemplate(false)}
        >
          <div
            className="bg-white rounded-lg shadow-xl w-full max-w-lg p-6 space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">{t('raci.newTemplate')}</h3>
            <form onSubmit={handleCreateTemplate} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.form.templateName')}</label>
                  <input
                    type="text"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    required
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.form.category')}</label>
                  <input
                    type="text"
                    value={tplCategory}
                    onChange={(e) => setTplCategory(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {tplSteps.map((s, idx) => (
                  <div key={idx} className="rounded-md border border-slate-200 p-3 space-y-2 bg-slate-50">
                    <input
                      type="text"
                      value={s.title}
                      onChange={(e) =>
                        setTplSteps((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                        )
                      }
                      placeholder={t('raci.stepTitle')}
                      required
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={s.isFinancialControl}
                          onChange={(e) =>
                            setTplSteps((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, isFinancialControl: e.target.checked } : x,
                              ),
                            )
                          }
                        />
                        {t('raci.financialControl')}
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={s.blockingConsultation}
                          onChange={(e) =>
                            setTplSteps((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, blockingConsultation: e.target.checked } : x,
                              ),
                            )
                          }
                        />
                        {t('raci.blockingConsultation')}
                      </label>
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setTplSteps((p) => [
                      ...p,
                      { title: '', isFinancialControl: false, blockingConsultation: false, defaultDurationDays: 3 },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('raci.addStep')}
                </Button>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setShowNewTemplate(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={isPending}>
                  {t('common.save')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={!!deletingTemplate}
        onClose={() => setDeletingTemplate(null)}
        onConfirm={() => {
          if (!deletingTemplate) return;
          const id = deletingTemplate.id;
          setDeletingTemplate(null);
          runMutation(() => deleteRaciTemplate(id));
        }}
        title={t('raci.deleteTemplate')}
        message={t('raci.deleteTemplateConfirm', { name: deletingTemplate?.name ?? '' })}
      />

      {/* MODAL RÉAFFECTATION MASSIVE */}
      {showReassign && (
        <div
          className="fixed inset-0 modal-backdrop z-50 flex items-center justify-center p-4"
          onClick={() => setShowReassign(false)}
        >
          <div
            className="bg-white rounded-lg shadow-xl w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">{t('raci.reassignUser')}</h3>
            <form onSubmit={handleBulkReassign} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.reassignFrom')}</label>
                <ErpSelect
                  value={fromUserId}
                  onChange={setFromUserId}
                  required
                  options={[{ value: '', label: t('raci.assignUser') }, ...userOptions]}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.reassignTo')}</label>
                <ErpSelect
                  value={toUserId}
                  onChange={setToUserId}
                  required
                  options={[{ value: '', label: t('raci.assignUser') }, ...userOptions]}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.reassignReason')}</label>
                <input
                  type="text"
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setShowReassign(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={isPending}>
                  {t('raci.reassignSubmit')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectsRaci;
