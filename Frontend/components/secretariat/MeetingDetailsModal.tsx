import type { StaffDirectoryEntry } from '../../services/apisecretariat/apiStaffDirectory';
import React, { useEffect, useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Lock, Mail, Plus } from 'lucide-react';
import {
  completeMeeting,
  convertDecisionToTask,
  lockMeetingPv,
  saveMeeting,
  sendMeetingInvitations,
  updateMeetingAttendance,
  uploadMeetingReport,
} from '../../services/apisecretariat/apiSecretariat';
import { downloadPrivateDocument } from '../../services/privateDocuments';
import { useToast } from '../../context/ToastContext';
import { useI18n } from '../../i18n';
import {
  Meeting,
  MeetingAttendanceStatus,
  MeetingDecision,
  MeetingPvStatus,
} from '../../types';
import { getApiErrorMessage } from '../../utils/apiError';
import RaciMatrixSection from '../raci/RaciMatrixSection';
import { Badge, BadgeVariant, Button, ErpSelect } from '../ui';

const PV_BADGE: Record<MeetingPvStatus, BadgeVariant> = {
  DRAFT: 'neutral',
  LOCKED: 'success',
};

const ATTENDANCE_STATUSES: MeetingAttendanceStatus[] = ['INVITED', 'CONFIRMED', 'PRESENT', 'ABSENT', 'EXCUSED'];

interface MeetingDetailsModalProps {
  isOpen: boolean;
  canEdit: boolean;
  onClose: () => void;
  onSaveMinutes: (meetingId: string, minutes: string) => void;
  onMeetingUpdated: (meeting: Meeting) => void;
  meeting: Meeting;
  employees: StaffDirectoryEntry[];
}

const MeetingDetailsModal: React.FC<MeetingDetailsModalProps> = ({
  isOpen,
  canEdit,
  onClose,
  onSaveMinutes,
  onMeetingUpdated,
  meeting,
  employees,
}) => {
  const { t, language } = useI18n();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [minutes, setMinutes] = useState(meeting.minutes || '');
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'attendance' | 'decisions' | 'raci'>('details');

  // Attendance map
  const [attendanceMap, setAttendanceMap] = useState<
    Record<string, { status: MeetingAttendanceStatus; notes: string }>
  >({});

  // New decision draft
  const [decisionTitle, setDecisionTitle] = useState('');
  const [decisionAssigneeId, setDecisionAssigneeId] = useState('');
  const [decisionDueDate, setDecisionDueDate] = useState('');

  const reportInputId = useId();
  const started = new Date(meeting.meetingDateTime).getTime() <= Date.now();
  const pvStatus: MeetingPvStatus = meeting.pvStatus ?? 'DRAFT';
  const isLocked = pvStatus === 'LOCKED';
  const editable = canEdit && !isLocked;

  useEffect(() => {
    setMinutes(meeting.minutes || '');
    setReportFile(null);
    setReportError('');
    setIsEditing(false);
    const nextAtt: Record<string, { status: MeetingAttendanceStatus; notes: string }> = {};
    for (const p of meeting.participants ?? []) {
      nextAtt[p.employeeId] = {
        status: p.attendanceStatus ?? 'INVITED',
        notes: p.notes ?? '',
      };
    }
    setAttendanceMap(nextAtt);
  }, [meeting]);

  const invalidateMeetingQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['meetings'] });
    void queryClient.invalidateQueries({ queryKey: ['secretariatTasks'] });
  };

  const handleComplete = async () => {
    setReportBusy(true);
    setReportError('');
    try {
      const updated = await completeMeeting(meeting.id);
      onMeetingUpdated(updated);
      invalidateMeetingQueries();
    } catch {
      setReportError(t('secretariat.meetings.report.completeError'));
    } finally {
      setReportBusy(false);
    }
  };

  const handleLockPv = async () => {
    setReportBusy(true);
    setReportError('');
    try {
      const updated = await lockMeetingPv(meeting.id);
      onMeetingUpdated(updated);
      invalidateMeetingQueries();
      toast.success(t('secretariat.meetings.pvStatuses.LOCKED'));
    } catch (err) {
      setReportError(getApiErrorMessage(err, t('workshop.error')));
    } finally {
      setReportBusy(false);
    }
  };

  const handleResendInvites = async () => {
    setReportBusy(true);
    try {
      const res = await sendMeetingInvitations(meeting.id);
      onMeetingUpdated(res.meeting);
      if (res.sent > 0) toast.success(t('secretariat.meetings.invitesSent', { count: res.sent }));
      if (res.failed > 0) toast.error(t('secretariat.meetings.invitesFailed', { count: res.failed }));
      invalidateMeetingQueries();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('workshop.error')));
    } finally {
      setReportBusy(false);
    }
  };

  const handleSaveAttendance = async () => {
    setReportBusy(true);
    try {
      const entries = Object.entries(attendanceMap).map(([employeeId, v]) => ({
        employeeId,
        attendanceStatus: v.status,
        notes: v.notes || undefined,
      }));
      const updated = await updateMeetingAttendance(meeting.id, entries);
      onMeetingUpdated(updated);
      invalidateMeetingQueries();
      toast.success(t('secretariat.meetings.attendanceSaved'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('workshop.error')));
    } finally {
      setReportBusy(false);
    }
  };

  const handleAddDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTitle.trim() || !decisionAssigneeId || !decisionDueDate) return;
    setReportBusy(true);
    try {
      const nextDecisions: MeetingDecision[] = [
        ...(meeting.decisionsJson ?? []),
        {
          id: `dec-${Date.now()}`,
          title: decisionTitle.trim(),
          assignedToId: decisionAssigneeId,
          dueDate: decisionDueDate,
        },
      ];
      const updated = await saveMeeting({ id: meeting.id, decisionsJson: nextDecisions });
      onMeetingUpdated(updated);
      invalidateMeetingQueries();
      setDecisionTitle('');
      setDecisionAssigneeId('');
      setDecisionDueDate('');
      toast.success(t('workshop.saved'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('workshop.error')));
    } finally {
      setReportBusy(false);
    }
  };

  const handleConvertDecision = async (dec: MeetingDecision) => {
    setReportBusy(true);
    try {
      const task = await convertDecisionToTask(meeting.id, dec.id);
      onMeetingUpdated({
        ...meeting,
        decisionsJson: (meeting.decisionsJson ?? []).map((item) =>
          item.id === dec.id ? { ...item, linkedTaskId: task.id } : item,
        ),
      });
      invalidateMeetingQueries();
      toast.success(t('secretariat.meetings.convertedTask'));
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('workshop.error')));
    } finally {
      setReportBusy(false);
    }
  };

  const handleUploadReport = async () => {
    if (!reportFile) return;
    setReportBusy(true);
    setReportError('');
    try {
      const updated = await uploadMeetingReport(meeting.id, reportFile);
      onMeetingUpdated(updated);
      setReportFile(null);
      const input = document.getElementById(reportInputId) as HTMLInputElement | null;
      if (input) input.value = '';
    } catch {
      setReportError(t('secretariat.meetings.report.uploadError'));
    } finally {
      setReportBusy(false);
    }
  };

  const handleDownloadReport = async () => {
    if (!meeting.minutesFileUrl) return;
    setReportBusy(true);
    setReportError('');
    try {
      await downloadPrivateDocument(meeting.minutesFileUrl, meeting.minutesFileName || undefined);
    } catch {
      setReportError(t('secretariat.meetings.report.downloadError'));
    } finally {
      setReportBusy(false);
    }
  };

  const formatDate = (dateStr: string | Date) => new Date(dateStr).toLocaleDateString(language);
  const formatTime = (timeStr: string | Date) =>
    new Date(timeStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const getEmployeeLabel = (employeeId: string) => {
    const emp = employees.find((e) => e.id === employeeId);
    return emp ? `${emp.firstName} ${emp.lastName}` : employeeId;
  };

  const handleSave = () => {
    onSaveMinutes(meeting.id, minutes);
    setIsEditing(false);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 modal-backdrop z-50 flex justify-center items-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-lg shadow-xl w-full max-w-3xl max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900">
                {t('secretariat.meetings.modal.detailsTitle')}
              </h3>
              <Badge variant={PV_BADGE[pvStatus]} size="sm">
                {t(`secretariat.meetings.pvStatuses.${pvStatus}`)}
              </Badge>
            </div>
            <p className="text-slate-600 text-sm mt-0.5">{meeting.title}</p>
          </div>
          {editable && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" disabled={reportBusy} onClick={handleResendInvites}>
                <Mail className="h-3.5 w-3.5" />
                {t('secretariat.meetings.resendInvites')}
              </Button>
              {meeting.completedAt && !isLocked && (
                <Button size="sm" disabled={reportBusy} onClick={handleLockPv}>
                  <Lock className="h-3.5 w-3.5" />
                  {t('secretariat.meetings.lockPv')}
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Onglets internes */}
        <div className="px-5 pt-2 border-b bg-slate-50 flex gap-2 text-xs font-medium overflow-x-auto">
          {(
            [
              ['details', t('secretariat.meetings.details.minutes')],
              ['attendance', t('secretariat.meetings.attendance')],
              ['decisions', t('secretariat.meetings.decisions')],
              ['raci', t('secretariat.meetings.raciTab')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`px-3 py-2 border-b-2 transition-colors whitespace-nowrap ${
                activeTab === key
                  ? 'border-[#c6e911] text-slate-900 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {isLocked && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0" />
              <span>{t('secretariat.meetings.pvLockedHint')}</span>
            </div>
          )}

          {activeTab === 'details' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <h4 className="font-semibold text-slate-700">{t('secretariat.meetings.table.date')}</h4>
                  <p className="text-slate-600">{`${formatDate(meeting.meetingDateTime)} · ${formatTime(meeting.meetingDateTime)}`}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-700">{t('secretariat.meetings.table.location')}</h4>
                  <p className="text-slate-600">{meeting.meetingLocation || '—'}</p>
                </div>
              </div>

              <div>
                <h4 className="font-semibold text-slate-700 text-sm">{t('secretariat.meetings.details.agenda')}</h4>
                <pre className="text-slate-600 text-sm bg-slate-50 p-2.5 rounded-md whitespace-pre-wrap font-sans mt-1">
                  {meeting.agenda || '—'}
                </pre>
              </div>

              <div>
                <div className="flex justify-between items-center">
                  <h4 className="font-semibold text-slate-700 text-sm">{t('secretariat.meetings.details.minutes')}</h4>
                  {editable && !isEditing && (
                    <button
                      type="button"
                      onClick={() => setIsEditing(true)}
                      className="text-sm font-medium text-[#7fa000] hover:underline"
                    >
                      {t('common.edit')}
                    </button>
                  )}
                </div>
                {editable && isEditing ? (
                  <textarea
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    rows={6}
                    className="mt-1 block w-full border-slate-300 rounded-md shadow-sm py-2 px-4 border focus:outline-none focus:ring-1 focus:border-[#c6e911] focus:ring-[#c6e911] sm:text-sm"
                  />
                ) : (
                  <pre className="mt-1 text-slate-600 text-sm bg-slate-50 p-2.5 rounded-md whitespace-pre-wrap font-sans min-h-[90px]">
                    {minutes || t('secretariat.meetings.details.noMinutes')}
                  </pre>
                )}
              </div>

              <section className="border-t pt-4 space-y-3" aria-labelledby={`${reportInputId}-title`}>
                <h4 id={`${reportInputId}-title`} className="font-semibold text-slate-700 text-sm">
                  {t('secretariat.meetings.report.title')}
                </h4>
                {meeting.completedAt ? (
                  <p className="text-sm font-medium text-green-700">
                    {t('secretariat.meetings.report.completed')}
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-sm text-slate-600">
                      {t(started ? 'secretariat.meetings.report.afterCompletion' : 'secretariat.meetings.report.notStarted')}
                    </p>
                    {editable && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={!started || reportBusy}
                        onClick={handleComplete}
                      >
                        {t('secretariat.meetings.report.complete')}
                      </Button>
                    )}
                  </div>
                )}
                {meeting.minutesFileUrl ? (
                  <div className="flex items-center justify-between gap-3 rounded-md bg-slate-50 p-3">
                    <span className="min-w-0 break-all text-sm">{meeting.minutesFileName}</span>
                    <button
                      type="button"
                      disabled={reportBusy}
                      onClick={handleDownloadReport}
                      className="shrink-0 text-sm text-blue-700 underline disabled:opacity-50"
                    >
                      {t('secretariat.meetings.report.download')}
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">{t('secretariat.meetings.report.none')}</p>
                )}
                {editable && meeting.completedAt && (
                  <div className="space-y-2">
                    <label htmlFor={reportInputId} className="block text-sm font-medium">
                      {t('secretariat.meetings.report.choose')}
                    </label>
                    <input
                      id={reportInputId}
                      type="file"
                      disabled={reportBusy}
                      accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="block w-full text-sm"
                      aria-describedby={`${reportInputId}-formats`}
                      onChange={(event) => {
                        const selected = event.target.files?.[0] || null;
                        setReportError('');
                        if (
                          selected &&
                          (selected.size === 0 ||
                            selected.size > 10 * 1024 * 1024 ||
                            !/\.(pdf|doc|docx)$/i.test(selected.name))
                        ) {
                          setReportFile(null);
                          event.target.value = '';
                          setReportError(t('secretariat.meetings.report.invalidFile'));
                        } else {
                          setReportFile(selected);
                        }
                      }}
                    />
                    <p id={`${reportInputId}-formats`} className="text-xs text-slate-500">
                      {t('secretariat.meetings.report.formats')}
                    </p>
                    <Button type="button" size="sm" disabled={!reportFile || reportBusy} onClick={handleUploadReport}>
                      {reportBusy
                        ? t('common.loading')
                        : t(meeting.minutesFileUrl ? 'secretariat.meetings.report.replace' : 'secretariat.meetings.report.upload')}
                    </Button>
                  </div>
                )}
                {reportError && (
                  <p role="alert" className="text-sm text-red-700">
                    {reportError}
                  </p>
                )}
              </section>
            </>
          )}

          {activeTab === 'attendance' && (
            <div className="space-y-3">
              {meeting.participants && meeting.participants.length > 0 ? (
                <>
                  <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                    {meeting.participants.map((p) => {
                      const cur = attendanceMap[p.employeeId] ?? { status: 'INVITED' as MeetingAttendanceStatus, notes: '' };
                      return (
                        <div key={p.employeeId} className="p-3 flex flex-wrap items-center gap-3 text-sm">
                          <span className="font-medium text-slate-800 flex-1 min-w-[160px]">
                            {p.employee
                              ? `${p.employee.firstName} ${p.employee.lastName}`
                              : getEmployeeLabel(p.employeeId)}
                          </span>
                          <ErpSelect<MeetingAttendanceStatus>
                            value={cur.status}
                            disabled={!editable}
                            onChange={(val) =>
                              setAttendanceMap((prev) => ({
                                ...prev,
                                [p.employeeId]: { ...cur, status: val },
                              }))
                            }
                            className="w-40"
                            options={ATTENDANCE_STATUSES.map((s) => ({
                              value: s,
                              label: t(`secretariat.meetings.attendanceStatuses.${s}`),
                            }))}
                          />
                          <input
                            type="text"
                            disabled={!editable}
                            value={cur.notes}
                            onChange={(e) =>
                              setAttendanceMap((prev) => ({
                                ...prev,
                                [p.employeeId]: { ...cur, notes: e.target.value },
                              }))
                            }
                            placeholder={t('workshop.note')}
                            className="w-48 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-50"
                          />
                        </div>
                      );
                    })}
                  </div>
                  {editable && (
                    <div className="flex justify-end">
                      <Button size="sm" disabled={reportBusy} onClick={handleSaveAttendance}>
                        {t('secretariat.meetings.saveAttendance')}
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500">{t('secretariat.empty.participants')}</p>
              )}
            </div>
          )}

          {activeTab === 'decisions' && (
            <div className="space-y-4">
              {editable && (
                <form
                  onSubmit={handleAddDecision}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={decisionTitle}
                      onChange={(e) => setDecisionTitle(e.target.value)}
                      placeholder={t('secretariat.meetings.decisionTitle')}
                      required
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                    <ErpSelect
                      value={decisionAssigneeId}
                      onChange={setDecisionAssigneeId}
                      required
                      ariaLabel={t('secretariat.meetings.decisionAssignee')}
                      placeholder={t('secretariat.meetings.decisionAssignee')}
                      options={[
                        { value: '', label: t('secretariat.meetings.decisionAssignee') },
                        ...employees.map((e) => ({
                          value: e.id,
                          label: `${e.firstName} ${e.lastName}`,
                        })),
                      ]}
                    />
                    <input
                      type="date"
                      value={decisionDueDate}
                      onChange={(e) => setDecisionDueDate(e.target.value)}
                      required
                      aria-label={t('secretariat.meetings.decisionDueDate')}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={reportBusy}>
                      <Plus className="h-3.5 w-3.5" />
                      {t('secretariat.meetings.addDecision')}
                    </Button>
                  </div>
                </form>
              )}

              {(meeting.decisionsJson ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">{t('secretariat.empty.decisions')}</p>
              ) : (
                <div className="space-y-2">
                  {(meeting.decisionsJson ?? []).map((dec) => (
                    <div
                      key={dec.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{dec.title}</p>
                        <p className="text-xs text-slate-500">
                          {dec.assignedToId ? getEmployeeLabel(dec.assignedToId) : t('secretariat.meetings.unassigned')}
                          {dec.dueDate ? ` · ${formatDate(dec.dueDate)}` : ''}
                        </p>
                      </div>
                      {dec.linkedTaskId ? (
                        <Badge variant="success" size="sm">
                          <CheckSquare className="h-3 w-3 mr-1 inline" />
                          {t('secretariat.meetings.convertedTask')}
                        </Badge>
                      ) : (
                        editable && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={reportBusy}
                            onClick={() => handleConvertDecision(dec)}
                          >
                            {t('secretariat.meetings.convertToTask')}
                          </Button>
                        )
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'raci' && (
            <RaciMatrixSection
              targetType="MEETING"
              targetId={meeting.id}
              defaultTitle={`Réunion — ${meeting.title}`}
              readOnly={!canEdit}
            />
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 flex justify-end space-x-3 rounded-b-lg border-t">
          {editable && isEditing && activeTab === 'details' ? (
            <>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="h-9 px-4 bg-[var(--brand)] text-[var(--brand-foreground)] text-sm font-semibold rounded-[var(--radius-sm)] hover:bg-[var(--brand-hover)] transition-colors"
              >
                {t('common.save')}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-200 text-slate-800 rounded-md hover:bg-slate-300 transition-colors"
            >
              {t('common.close')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default MeetingDetailsModal;
