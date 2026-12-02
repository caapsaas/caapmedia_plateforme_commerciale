import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarOff,
  CheckCircle2,
  Download,
  Edit3,
  Forward,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import {
  createRaciMatrix,
  decideRaciStep,
  delegateRaciAssignment,
  downloadRaciMatrixPdf,
  getRaciMatrixByTarget,
  getRaciTemplates,
  listRaciAssignableUsers,
  RaciStepInputPayload,
  replaceRaciMatrixSteps,
  respondRaciConsultation,
  submitRaciStep,
} from '../../services/apiRaci/apiRaci';
import {
  RaciAdviceChoice,
  RaciAssignment,
  RaciMatrix,
  RaciRole,
  RaciStep,
  RaciStepStatus,
  UserRole,
} from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import { isSuperAdmin } from '../../utils/isSuperAdmin';
import { Badge, BadgeVariant, Button, ErpSelect } from '../ui';

const ROLE_STYLES: Record<RaciRole, string> = {
  A: 'bg-purple-100 text-purple-800 border-purple-200',
  R: 'bg-blue-100 text-blue-800 border-blue-200',
  C: 'bg-amber-100 text-amber-800 border-amber-200',
  I: 'bg-slate-100 text-slate-700 border-slate-200',
};

const STEP_STATUS_VARIANT: Record<RaciStepStatus, BadgeVariant> = {
  PENDING: 'neutral',
  IN_PROGRESS: 'info',
  CONSULTATION_OPEN: 'warning',
  SUBMITTED_FOR_APPROVAL: 'primary',
  REWORK_REQUIRED: 'danger',
  APPROVED: 'success',
};

const SUBMITTABLE: RaciStepStatus[] = ['PENDING', 'IN_PROGRESS', 'REWORK_REQUIRED'];
const DECIDABLE: RaciStepStatus[] = ['CONSULTATION_OPEN', 'SUBMITTED_FOR_APPROVAL'];

const ADVICE_CHOICES: RaciAdviceChoice[] = ['FAVORABLE', 'WITH_RESERVATION', 'UNFAVORABLE'];
const RACI_ROLES: RaciRole[] = ['R', 'A', 'C', 'I'];

interface RaciMatrixSectionProps {
  targetType: 'PROJECT' | 'ORDER' | 'MEETING';
  targetId: string;
  defaultTitle?: string;
  readOnly?: boolean;
  /** Responsable du projet : il gère la matrice comme un Admin. */
  ownerId?: string;
}

const isUserAssignedAs = (assignment: RaciAssignment, userId?: string): boolean => {
  if (!userId) return false;
  if (assignment.userId === userId) return true;
  return Boolean(assignment.delegationActive && assignment.delegatedToUserId === userId);
};

const RaciMatrixSection: React.FC<RaciMatrixSectionProps> = ({
  targetType,
  targetId,
  defaultTitle,
  readOnly: readOnlyProp = false,
  ownerId,
}) => {
  const { t, language } = useI18n();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [isEditingSteps, setIsEditingSteps] = useState(false);
  const [draftSteps, setDraftSteps] = useState<RaciStepInputPayload[]>([]);
  const [assignPickUser, setAssignPickUser] = useState<Record<number, string>>({});
  const [assignPickRole, setAssignPickRole] = useState<Record<number, RaciRole>>({});

  // Workflow inline state per stepId
  const [submitNote, setSubmitNote] = useState<Record<string, string>>({});
  const [consultChoice, setConsultChoice] = useState<Record<string, RaciAdviceChoice>>({});
  const [consultComment, setConsultComment] = useState<Record<string, string>>({});
  const [reworkNote, setReworkNote] = useState<Record<string, string>>({});

  // Delegation modal state
  const [delegatingAssignment, setDelegatingAssignment] = useState<RaciAssignment | null>(null);
  const [delegateToUserId, setDelegateToUserId] = useState('');
  const [delegateReason, setDelegateReason] = useState('');
  const [delegateFrom, setDelegateFrom] = useState(() => new Date().toISOString().split('T')[0]);
  const [delegateUntil, setDelegateUntil] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split('T')[0];
  });

  // Le Super Admin supervise en lecture seule : le backend refuse ses écritures.
  const readOnly = readOnlyProp || isSuperAdmin(user);
  const isAdmin = (user?.activeRole ?? user?.userRole) === UserRole.ADMIN;
  const isManager = !readOnly && (isAdmin || (!!ownerId && ownerId === user?.id));

  const matrixQueryKey = ['raci-matrix', targetType, targetId];

  const { data: matrix, isLoading } = useQuery<RaciMatrix | null>({
    queryKey: matrixQueryKey,
    queryFn: () => getRaciMatrixByTarget(targetType, targetId),
    enabled: !!targetId,
  });

  const { data: templates = [] } = useQuery({
    queryKey: ['raci-templates'],
    queryFn: () => getRaciTemplates(),
    enabled: !readOnly && matrix === null,
  });

  const { data: assignableUsers = [] } = useQuery({
    queryKey: ['raci-users'],
    queryFn: () => listRaciAssignableUsers(),
    enabled: isEditingSteps || !!delegatingAssignment,
  });

  const userOptions = useMemo(
    () =>
      assignableUsers.map((u) => ({
        value: u.id,
        label: `${u.userName}${u.userRole ? ` (${t(`roles.${u.userRole}`)})` : ''}`,
      })),
    [assignableUsers, t],
  );

  const invalidateAllRaci = () => {
    void queryClient.invalidateQueries({ queryKey: matrixQueryKey });
    void queryClient.invalidateQueries({ queryKey: ['raci-matrices'] });
    void queryClient.invalidateQueries({ queryKey: ['raci-projects'] });
    void queryClient.invalidateQueries({ queryKey: ['raci-cockpit'] });
  };

  const { mutate: runAction, isPending } = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      invalidateAllRaci();
      toast.success(t('workshop.saved'));
    },
    onError: (err) => toast.error(getApiErrorMessage(err, t('workshop.error'))),
  });

  const startEditor = () => {
    if (!matrix) return;
    setDraftSteps(
      matrix.steps.map((s) => ({
        stepOrder: s.stepOrder,
        title: s.title,
        description: s.description ?? undefined,
        isFinancialControl: s.isFinancialControl,
        blockingConsultation: s.blockingConsultation,
        dueDate: s.dueDate ? s.dueDate.split('T')[0] : undefined,
        assignments: s.assignments.map((a) => ({ userId: a.userId, role: a.role })),
      })),
    );
    setIsEditingSteps(true);
  };

  const addDraftStep = () => {
    setDraftSteps((prev) => [
      ...prev,
      {
        stepOrder: prev.length + 1,
        title: '',
        isFinancialControl: false,
        blockingConsultation: false,
        assignments: [],
      },
    ]);
  };

  const addDraftAssignment = (stepIdx: number) => {
    const uid = assignPickUser[stepIdx];
    const role = assignPickRole[stepIdx] ?? 'R';
    if (!uid) return;
    setDraftSteps((prev) =>
      prev.map((step, i) => {
        if (i !== stepIdx) return step;
        if (step.assignments.some((a) => a.userId === uid && a.role === role)) return step;
        return { ...step, assignments: [...step.assignments, { userId: uid, role }] };
      }),
    );
  };

  const saveSteps = () => {
    if (!matrix) return;
    const normalized = draftSteps.map((s, idx) => ({ ...s, stepOrder: idx + 1 }));
    for (const s of normalized) {
      if (!s.title.trim()) {
        toast.warning(t('raci.stepTitle'));
        return;
      }
      const countA = s.assignments.filter((a) => a.role === 'A').length;
      const countR = s.assignments.filter((a) => a.role === 'R').length;
      if (countA !== 1 || countR < 1) {
        toast.warning(t('raci.ruleOneA', { title: s.title }));
        return;
      }
      if (s.isFinancialControl) {
        const aId = s.assignments.find((a) => a.role === 'A')?.userId;
        if (s.assignments.some((a) => a.role === 'R' && a.userId === aId)) {
          toast.warning(t('raci.ruleRNotA', { title: s.title }));
          return;
        }
      }
    }
    runAction(async () => {
      await replaceRaciMatrixSteps(matrix.id, normalized);
      setIsEditingSteps(false);
    });
  };

  const handleInitMatrix = () => {
    runAction(() =>
      createRaciMatrix({
        title: defaultTitle || `Matrice RACI ${targetType}`,
        targetType,
        targetId,
        templateId: selectedTemplateId || undefined,
      }),
    );
  };

  const handleConfirmDelegation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!delegatingAssignment || !delegateToUserId || !delegateReason.trim()) return;
    runAction(async () => {
      await delegateRaciAssignment(delegatingAssignment.id, {
        delegatedToUserId: delegateToUserId,
        delegationReason: delegateReason.trim(),
        delegatedFrom: delegateFrom,
        delegatedUntil: delegateUntil,
      });
      setDelegatingAssignment(null);
      setDelegateToUserId('');
      setDelegateReason('');
    });
  };

  if (isLoading) {
    return <div className="h-24 rounded-lg bg-slate-100 animate-pulse" />;
  }

  if (!matrix) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <ShieldCheck className="h-4 w-4 text-slate-500" />
            <span>{t('raci.noMatrix')}</span>
          </div>
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              {templates.length > 0 && (
                <ErpSelect
                  value={selectedTemplateId}
                  onChange={setSelectedTemplateId}
                  ariaLabel={t('raci.fromTemplate')}
                  className="w-56"
                  options={[
                    { value: '', label: t('raci.noTemplate') },
                    ...templates.map((tpl) => ({
                      value: tpl.id,
                      label: `${tpl.name} (${tpl.steps.length})`,
                    })),
                  ]}
                />
              )}
              <Button size="sm" onClick={handleInitMatrix} disabled={isPending}>
                <Plus className="h-3.5 w-3.5" />
                {t('raci.createMatrix')}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">{matrix.title}</h4>
          <p className="text-xs text-slate-500">
            {t('raci.stepsSummary', {
              count: matrix.steps.length,
              approved: matrix.steps.filter((s) => s.status === 'APPROVED').length,
            })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void downloadRaciMatrixPdf(matrix.id)}
          >
            <Download className="h-3.5 w-3.5" />
            {t('raci.exportPdf')}
          </Button>
          {isManager && !isEditingSteps && (
            <Button
              size="sm"
              variant="secondary"
              onClick={startEditor}
              disabled={matrix.steps.some((s) => s.status !== 'PENDING')}
              title={matrix.steps.some((s) => s.status !== 'PENDING') ? t('raci.editLocked') : undefined}
            >
              <Edit3 className="h-3.5 w-3.5" />
              {t('common.edit')}
            </Button>
          )}
        </div>
      </div>

      {isEditingSteps ? (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          {draftSteps.map((step, idx) => (
            <div key={idx} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-400">#{idx + 1}</span>
                <input
                  type="text"
                  value={step.title}
                  onChange={(e) =>
                    setDraftSteps((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s)),
                    )
                  }
                  placeholder={t('raci.stepTitle')}
                  className="flex-1 min-w-[180px] rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                />
                <input
                  type="date"
                  value={step.dueDate ?? ''}
                  onChange={(e) =>
                    setDraftSteps((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, dueDate: e.target.value || undefined } : s)),
                    )
                  }
                  className="rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setDraftSteps((prev) => prev.filter((_, i) => i !== idx))
                  }
                  disabled={draftSteps.length <= 1}
                  className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!step.isFinancialControl}
                    onChange={(e) =>
                      setDraftSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, isFinancialControl: e.target.checked } : s,
                        ),
                      )
                    }
                    className="rounded border-slate-300"
                  />
                  {t('raci.financialControl')}
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!step.blockingConsultation}
                    onChange={(e) =>
                      setDraftSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, blockingConsultation: e.target.checked } : s,
                        ),
                      )
                    }
                    className="rounded border-slate-300"
                  />
                  {t('raci.blockingConsultation')}
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {step.assignments.map((a, aIdx) => {
                  const found = assignableUsers.find((u) => u.id === a.userId);
                  return (
                    <span
                      key={`${a.userId}-${a.role}-${aIdx}`}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${ROLE_STYLES[a.role]}`}
                    >
                      <strong className="font-bold">{a.role}</strong>
                      <span>{found?.userName ?? a.userId}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSteps((prev) =>
                            prev.map((s, i) =>
                              i === idx
                                ? { ...s, assignments: s.assignments.filter((_, j) => j !== aIdx) }
                                : s,
                            ),
                          )
                        }
                        className="ml-0.5 hover:opacity-70"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <ErpSelect
                  value={assignPickUser[idx] ?? ''}
                  onChange={(val) => setAssignPickUser((p) => ({ ...p, [idx]: val }))}
                  placeholder={t('raci.assignUser')}
                  className="w-56"
                  options={[{ value: '', label: t('raci.assignUser') }, ...userOptions]}
                />
                <ErpSelect<RaciRole>
                  value={assignPickRole[idx] ?? 'R'}
                  onChange={(val) => setAssignPickRole((p) => ({ ...p, [idx]: val }))}
                  className="w-36"
                  options={RACI_ROLES.map((r) => ({ value: r, label: t(`raci.roles.${r}`) }))}
                />
                <Button size="sm" variant="secondary" onClick={() => addDraftAssignment(idx)}>
                  <Plus className="h-3.5 w-3.5" />
                  {t('raci.addAssignment')}
                </Button>
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button size="sm" variant="secondary" onClick={addDraftStep}>
              <Plus className="h-3.5 w-3.5" />
              {t('raci.addStep')}
            </Button>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setIsEditingSteps(false)}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" onClick={saveSteps} disabled={isPending}>
                {t('raci.saveMatrix')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {matrix.steps.map((step: RaciStep) => {
            const isOverdue =
              step.dueDate && step.status !== 'APPROVED' && new Date(step.dueDate) < new Date();
            const myRoles = step.assignments
              .filter((a) => isUserAssignedAs(a, user?.id))
              .map((a) => a.role);
            const canSubmit =
              !readOnly && (myRoles.includes('R') || isAdmin) && SUBMITTABLE.includes(step.status);
            const canConsult = !readOnly && myRoles.includes('C') && DECIDABLE.includes(step.status);
            const canDecide = !readOnly && myRoles.includes('A') && DECIDABLE.includes(step.status);
            // Contrôle interne : on n'approuve pas une étape financière qu'on a soumise.
            const canApprove =
              canDecide && !(step.isFinancialControl && step.submittedById === user?.id);

            return (
              <div
                key={step.id}
                className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono text-slate-400">#{step.stepOrder}</span>
                      <span className="text-sm font-semibold text-slate-900">{step.title}</span>
                      <Badge variant={STEP_STATUS_VARIANT[step.status]} size="sm">
                        {t(`raci.statuses.${step.status}`)}
                      </Badge>
                      {step.isFinancialControl && (
                        <Badge variant="info" size="sm">
                          R ≠ A
                        </Badge>
                      )}
                      {step.blockingConsultation && (
                        <Badge variant="warning" size="sm">
                          {t('raci.blockingShort')}
                        </Badge>
                      )}
                      {isOverdue && (
                        <Badge variant="danger" size="sm">
                          <AlertTriangle className="h-3 w-3 mr-1 inline" />
                          {t('raci.overdue')}
                        </Badge>
                      )}
                    </div>
                    {step.reworkReason && step.status === 'REWORK_REQUIRED' && (
                      <p className="mt-1 text-xs text-rose-700 bg-rose-50 px-2 py-1 rounded">
                        {t('raci.reworkLabel', { reason: step.reworkReason })}
                      </p>
                    )}
                    {step.deliverableNotes && (
                      <p className="mt-1 text-xs text-slate-600 italic">
                        {t('raci.deliverableLabel', { notes: step.deliverableNotes })}
                      </p>
                    )}
                  </div>
                  {step.dueDate && (
                    <span className="text-xs text-slate-500">
                      {t('raci.dueDate')} : {new Date(step.dueDate).toLocaleDateString(language)}
                    </span>
                  )}
                </div>

                {/* Assignments R/A/C/I */}
                <div className="flex flex-wrap gap-1.5">
                  {step.assignments.map((a) => {
                    const canDelegate =
                      !readOnly &&
                      step.status !== 'APPROVED' &&
                      (a.userId === user?.id || isAdmin);
                    return (
                      <div
                        key={a.id}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${ROLE_STYLES[a.role]}`}
                      >
                        <strong className="font-bold">{a.role}</strong>
                        <span className="font-medium">{a.user.userName}</span>
                        {a.leaveInfo?.onLeave && (
                          <span
                            className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1 py-0.5 text-[10px] font-semibold text-rose-800"
                            title={`${a.leaveInfo.leaveType} → ${new Date(a.leaveInfo.endDate).toLocaleDateString(language)}`}
                          >
                            <CalendarOff className="h-2.5 w-2.5" />
                            {t('raci.leaveWarning')}
                          </span>
                        )}
                        {a.delegationActive && a.delegatedToUser && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-white/80 px-1.5 py-0.5 text-[10px] text-slate-700">
                            <Forward className="h-2.5 w-2.5" />
                            {a.delegatedToUser.userName}
                          </span>
                        )}
                        {canDelegate && (
                          <button
                            type="button"
                            onClick={() => setDelegatingAssignment(a)}
                            title={t('raci.delegate')}
                            className="ml-0.5 rounded px-1 hover:bg-white/60 text-[10px] underline"
                          >
                            {t('raci.delegate')}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Consultations C */}
                {step.consultations.length > 0 && (
                  <div className="rounded-md bg-slate-50 px-3 py-2 space-y-1 text-xs">
                    {step.consultations.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2">
                        <span className="text-slate-700">
                          <MessageSquare className="h-3 w-3 inline mr-1 text-amber-600" />
                          <strong>{c.consultant?.userName ?? c.consultantId}</strong>
                          {c.comment ? ` — ${c.comment}` : ''}
                        </span>
                        {c.advice && (
                          <Badge
                            variant={
                              c.advice === 'FAVORABLE'
                                ? 'success'
                                : c.advice === 'UNFAVORABLE'
                                  ? 'danger'
                                  : 'warning'
                            }
                            size="sm"
                          >
                            {t(`raci.advice.${c.advice}`)}
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Workflow Actions (R / C / A) */}
                {(canSubmit || canConsult || canDecide) && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    {canSubmit && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={submitNote[step.id] ?? ''}
                          onChange={(e) =>
                            setSubmitNote((p) => ({ ...p, [step.id]: e.target.value }))
                          }
                          placeholder={t('workshop.note')}
                          className="flex-1 min-w-[160px] rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                        <Button
                          size="sm"
                          disabled={isPending}
                          onClick={() =>
                            runAction(() => submitRaciStep(step.id, submitNote[step.id]))
                          }
                        >
                          <Send className="h-3.5 w-3.5" />
                          {t('raci.submitWork')}
                        </Button>
                      </div>
                    )}

                    {canConsult && (
                      <div className="flex flex-wrap items-center gap-2">
                        <ErpSelect<RaciAdviceChoice>
                          value={consultChoice[step.id] ?? 'FAVORABLE'}
                          onChange={(v) => setConsultChoice((p) => ({ ...p, [step.id]: v }))}
                          className="w-44"
                          options={ADVICE_CHOICES.map((c) => ({
                            value: c,
                            label: t(`raci.advice.${c}`),
                          }))}
                        />
                        <input
                          type="text"
                          value={consultComment[step.id] ?? ''}
                          onChange={(e) =>
                            setConsultComment((p) => ({ ...p, [step.id]: e.target.value }))
                          }
                          placeholder={t('workshop.note')}
                          className="flex-1 min-w-[140px] rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isPending}
                          onClick={() =>
                            runAction(() =>
                              respondRaciConsultation(step.id, {
                                advice: consultChoice[step.id] ?? 'FAVORABLE',
                                comment: consultComment[step.id] || undefined,
                              }),
                            )
                          }
                        >
                          {t('raci.giveAdvice')}
                        </Button>
                      </div>
                    )}

                    {canDecide && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={reworkNote[step.id] ?? ''}
                          onChange={(e) =>
                            setReworkNote((p) => ({ ...p, [step.id]: e.target.value }))
                          }
                          placeholder={t('workshop.reason')}
                          className="flex-1 min-w-[160px] rounded-md border border-slate-300 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911]"
                        />
                        <Button
                          size="sm"
                          disabled={isPending || !canApprove}
                          onClick={() =>
                            runAction(() => decideRaciStep(step.id, { approved: true }))
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t('raci.approveStep')}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isPending || !(reworkNote[step.id] ?? '').trim()}
                          onClick={() =>
                            runAction(() =>
                              decideRaciStep(step.id, {
                                approved: false,
                                reworkReason: (reworkNote[step.id] ?? '').trim(),
                              }),
                            )
                          }
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {t('raci.rejectStep')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal délégation temporaire */}
      {delegatingAssignment && (
        <div
          className="fixed inset-0 modal-backdrop z-[60] flex items-center justify-center p-4"
          onClick={() => setDelegatingAssignment(null)}
        >
          <div
            className="bg-white rounded-lg shadow-xl w-full max-w-md p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-base font-bold text-slate-900">{t('raci.delegationTitle')}</h4>
            <form onSubmit={handleConfirmDelegation} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('raci.delegationTarget')}
                </label>
                <ErpSelect
                  value={delegateToUserId}
                  onChange={setDelegateToUserId}
                  required
                  options={[{ value: '', label: t('raci.assignUser') }, ...userOptions]}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.delegateFrom')}</label>
                  <input
                    type="date"
                    value={delegateFrom}
                    onChange={(e) => setDelegateFrom(e.target.value)}
                    required
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{t('raci.delegateUntil')}</label>
                  <input
                    type="date"
                    value={delegateUntil}
                    onChange={(e) => setDelegateUntil(e.target.value)}
                    required
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t('raci.delegationReason')}
                </label>
                <input
                  type="text"
                  value={delegateReason}
                  onChange={(e) => setDelegateReason(e.target.value)}
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setDelegatingAssignment(null)}
                >
                  {t('common.cancel')}
                </Button>
                <Button type="submit" size="sm" disabled={isPending}>
                  {t('common.save')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default RaciMatrixSection;
