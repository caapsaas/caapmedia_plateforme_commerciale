import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  ListTodo,
  Plus,
  Search,
  ChevronDown,
  Phone,
  Mail,
  Users,
  MessageSquare,
} from 'lucide-react';
import {
  Contact,
  Interaction,
  CrmTask,
  InteractionType,
  CrmTaskStatus,
  CrmTaskPriority,
} from '../../types';
import { useI18n } from '../../i18n';
import EmptyState from '../ui/EmptyState';
import ErpSelect from '../ui/ErpSelect';
import Pagination from '../common/Pagination';
import { useClientPagination } from '../../hooks/useClientPagination';

interface ActivitiesViewProps {
  readOnly?: boolean;
  contacts: Contact[];
  interactions: Interaction[];
  crmTasks: CrmTask[];
  onSaveTask: (data: Omit<CrmTask, 'id' | 'userId'>) => void;
  onUpdateTaskStatus: (taskId: string, status: CrmTaskStatus) => void;
}

const InteractionIcon: React.FC<{ type: InteractionType }> = ({ type }) => {
  switch (type) {
    case InteractionType.CALL:
      return <Phone className="h-4 w-4 text-sky-700" />;
    case InteractionType.EMAIL:
      return <Mail className="h-4 w-4 text-emerald-700" />;
    case InteractionType.MEETING:
      return <Users className="h-4 w-4 text-[var(--brand-text)]" />;
    default:
      return <MessageSquare className="h-4 w-4 text-slate-600" />;
  }
};

const fmtDate = (date?: string | null, language = 'fr') => {
  if (!date) return '—';
  const d = new Date(date);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString(language);
};

const isOverdueTask = (task: CrmTask) => {
  if (task.status === CrmTaskStatus.DONE || !task.dueDate) return false;
  const due = new Date(task.dueDate);
  if (isNaN(due.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return due < today;
};

type TaskStatusFilter = 'ALL' | 'TODO' | 'OVERDUE' | 'DONE';

const ActivitiesView: React.FC<ActivitiesViewProps> = ({
  readOnly = false,
  contacts,
  interactions,
  crmTasks,
  onSaveTask,
  onUpdateTaskStatus,
}) => {
  const { t, language } = useI18n();

  const TASK_TITLE_KEYS = [
    'follow_up_call',
    'send_quote',
    'schedule_meeting',
    'follow_up_proposal',
    'send_documentation',
    'check_in_email',
  ];

  const [newTask, setNewTask] = useState({
    title: t(`crm.taskTitles.${TASK_TITLE_KEYS[0]}`),
    contactId: '',
    dueDate: '',
    status: CrmTaskStatus.TODO,
    description: '',
    priority: CrmTaskPriority.MEDIUM,
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>('ALL');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [sortConfig, setSortConfig] = useState<{
    key: 'dueDate' | 'priority';
    direction: 'ascending' | 'descending';
  }>({ key: 'dueDate', direction: 'descending' });

  const getContactName = (contactId: string) =>
    contacts.find((c) => c.id === contactId)?.contactName || t('common.notAvailable');

  const taskStats = useMemo(() => {
    const total = crmTasks.length;
    const done = crmTasks.filter((item) => item.status === CrmTaskStatus.DONE).length;
    const todo = total - done;
    const overdue = crmTasks.filter(isOverdueTask).length;
    return { total, todo, done, overdue };
  }, [crmTasks]);

  const sortedTasks = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    let items = [...crmTasks];

    if (statusFilter === 'DONE') {
      items = items.filter((item) => item.status === CrmTaskStatus.DONE);
    } else if (statusFilter === 'TODO') {
      items = items.filter((item) => item.status !== CrmTaskStatus.DONE);
    } else if (statusFilter === 'OVERDUE') {
      items = items.filter(isOverdueTask);
    }

    if (priorityFilter) {
      items = items.filter((item) => item.priority === priorityFilter);
    }

    if (query) {
      items = items.filter((item) => {
        const contactName =
          contacts.find((c) => c.id === item.contactId)?.contactName?.toLowerCase() || '';
        return (
          item.title?.toLowerCase().includes(query) ||
          item.description?.toLowerCase().includes(query) ||
          contactName.includes(query)
        );
      });
    }

    items.sort((a, b) => {
      if (sortConfig.key === 'priority') {
        const priorityOrder = {
          [CrmTaskPriority.HIGH]: 3,
          [CrmTaskPriority.MEDIUM]: 2,
          [CrmTaskPriority.LOW]: 1,
        };
        const diff = priorityOrder[a.priority] - priorityOrder[b.priority];
        return sortConfig.direction === 'ascending' ? diff : -diff;
      }
      const timeA = a.dueDate ? new Date(a.dueDate).getTime() : 0;
      const timeB = b.dueDate ? new Date(b.dueDate).getTime() : 0;
      return sortConfig.direction === 'ascending' ? timeA - timeB : timeB - timeA;
    });

    return items;
  }, [crmTasks, statusFilter, priorityFilter, searchTerm, sortConfig, contacts]);

  const { pageItems: pageTasks, meta: tasksMeta, setPage } = useClientPagination(sortedTasks);

  const recentInteractions = useMemo(() => {
    return [...interactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);
  }, [interactions]);

  const handleNewTaskChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setNewTask((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleNewTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.title || !newTask.contactId || !newTask.dueDate) return;
    onSaveTask({
      title: newTask.title,
      contactId: newTask.contactId,
      dueDate: newTask.dueDate,
      status: newTask.status,
      description: newTask.description,
      priority: newTask.priority,
    });
    setNewTask({
      title: t(`crm.taskTitles.${TASK_TITLE_KEYS[0]}`),
      contactId: '',
      dueDate: '',
      status: CrmTaskStatus.TODO,
      description: '',
      priority: CrmTaskPriority.MEDIUM,
    });
  };

  const requestSort = (key: 'dueDate' | 'priority') => {
    const direction =
      sortConfig.key === key && sortConfig.direction === 'ascending'
        ? 'descending'
        : 'ascending';
    setSortConfig({ key, direction });
  };

  const getPriorityClass = (priority: CrmTaskPriority) => {
    switch (priority) {
      case CrmTaskPriority.HIGH:
        return 'bg-red-50 text-red-700 border border-red-200';
      case CrmTaskPriority.MEDIUM:
        return 'bg-amber-50 text-amber-800 border border-amber-200';
      case CrmTaskPriority.LOW:
        return 'bg-slate-100 text-slate-700 border border-slate-200';
      default:
        return 'bg-slate-100 text-slate-700 border border-slate-200';
    }
  };

  const SortableHeader: React.FC<{ label: string; sortKey: 'dueDate' | 'priority' }> = ({
    label,
    sortKey,
  }) => (
    <button
      type="button"
      onClick={() => requestSort(sortKey)}
      className="inline-flex items-center gap-1 hover:text-slate-800 transition-colors"
    >
      {label}
      {sortConfig.key === sortKey && (
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform ${
            sortConfig.direction === 'ascending' ? 'rotate-180' : ''
          }`}
        />
      )}
    </button>
  );

  return (
    <div className="space-y-5">
      {/* Bandeau KPI synthétique & interactif */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            statusFilter === 'ALL'
              ? 'border-[var(--brand)] ring-1 ring-[var(--brand)]/25'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 truncate">
              {t('crm.tabs.tasks')}
            </span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-[var(--brand-soft)] text-[var(--brand-text)] inline-flex items-center justify-center shrink-0">
              <ListTodo className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {taskStats.total}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Toutes les tâches enregistrées</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((cur) => (cur === 'TODO' ? 'ALL' : 'TODO'))}
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            statusFilter === 'TODO'
              ? 'border-[var(--brand)] ring-1 ring-[var(--brand)]/25'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 truncate">À traiter</span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-slate-100 text-slate-600 inline-flex items-center justify-center shrink-0">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {taskStats.todo}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Actions en cours</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((cur) => (cur === 'OVERDUE' ? 'ALL' : 'OVERDUE'))}
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            statusFilter === 'OVERDUE'
              ? 'border-red-500 ring-1 ring-red-500/20'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 truncate">En retard</span>
            <span
              className={`h-7 w-7 rounded-[var(--radius-sm)] inline-flex items-center justify-center shrink-0 ${
                taskStats.overdue > 0 ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-500'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums tracking-tight ${
              taskStats.overdue > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {taskStats.overdue}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">Échéance dépassée</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((cur) => (cur === 'DONE' ? 'ALL' : 'DONE'))}
          className={`text-left rounded-[var(--radius-lg)] bg-white border p-4 shadow-2xs transition-colors ${
            statusFilter === 'DONE'
              ? 'border-emerald-600 ring-1 ring-emerald-600/20'
              : 'border-[var(--border)] hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 truncate">Terminées</span>
            <span className="h-7 w-7 rounded-[var(--radius-sm)] bg-emerald-50 text-emerald-700 inline-flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-slate-900">
            {taskStats.done}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {taskStats.total > 0 ? Math.round((taskStats.done / taskStats.total) * 100) : 0}% réalisées
          </p>
        </button>
      </div>

      {/* Formulaire ajout rapide aligné */}
      {!readOnly && (
        <div className="bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
          <form onSubmit={handleNewTaskSubmit} className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">{t('crm.activities.addTask')}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-3 space-y-1">
                <label className="block text-[11px] font-medium text-slate-500">
                  {t('crm.tasks.title')}
                </label>
                <ErpSelect
                  value={newTask.title}
                  onChange={(val) => setNewTask((prev) => ({ ...prev, title: val }))}
                  ariaLabel={t('crm.tasks.title')}
                  required
                  size="sm"
                  className="w-full"
                  options={TASK_TITLE_KEYS.map((key) => ({
                    value: t(`crm.taskTitles.${key}`),
                    label: t(`crm.taskTitles.${key}`),
                  }))}
                />
              </div>

              <div className="lg:col-span-3 space-y-1">
                <label className="block text-[11px] font-medium text-slate-500">
                  {t('crm.tasks.relatedTo')}
                </label>
                <ErpSelect
                  value={newTask.contactId}
                  onChange={(val) => setNewTask((prev) => ({ ...prev, contactId: val }))}
                  ariaLabel={t('crm.activities.selectContact')}
                  placeholder={t('crm.activities.selectContact')}
                  required
                  size="sm"
                  className="w-full"
                  options={[
                    { value: '', label: t('crm.activities.selectContact') },
                    ...contacts.map((c) => ({ value: c.id, label: c.contactName })),
                  ]}
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="block text-[11px] font-medium text-slate-500">
                  {t('crm.tasks.priority')}
                </label>
                <ErpSelect<CrmTaskPriority>
                  value={newTask.priority}
                  onChange={(val) => setNewTask((prev) => ({ ...prev, priority: val }))}
                  ariaLabel={t('crm.tasks.priority')}
                  size="sm"
                  className="w-full"
                  options={Object.values(CrmTaskPriority).map((p) => ({
                    value: p,
                    label: t(`crm.tasks.priority_${p}`),
                  }))}
                />
              </div>

              <div className="lg:col-span-2 space-y-1">
                <label className="block text-[11px] font-medium text-slate-500">
                  {t('crm.tasks.dueDate')}
                </label>
                <input
                  type="date"
                  name="dueDate"
                  value={newTask.dueDate}
                  onChange={handleNewTaskChange}
                  className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
                  required
                />
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  className="h-9 w-full bg-[var(--brand)] text-[var(--brand-foreground)] text-xs font-semibold rounded-[var(--radius-sm)] hover:brightness-95 transition-[filter] inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t('common.add')}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Liste des tâches CRM */}
      <div className="bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">{t('crm.tabs.tasks')}</h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 tabular-nums">
              {sortedTasks.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-44">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Rechercher une tâche..."
                aria-label="Rechercher une tâche"
                className="h-9 w-full rounded-[var(--radius-sm)] border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[var(--brand)]"
              />
            </div>

            <ErpSelect
              value={priorityFilter}
              onChange={setPriorityFilter}
              ariaLabel={t('crm.tasks.filterByPriority')}
              placeholder={t('crm.tasks.allPriorities')}
              size="sm"
              className="min-w-[165px]"
              options={[
                { value: '', label: t('crm.tasks.allPriorities') },
                ...Object.values(CrmTaskPriority).map((p) => ({
                  value: p,
                  label: t(`crm.tasks.priority_${p}`),
                })),
              ]}
            />
          </div>
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5">
          {(
            [
              { key: 'ALL', label: `Toutes (${taskStats.total})` },
              { key: 'TODO', label: `À faire (${taskStats.todo})` },
              { key: 'OVERDUE', label: `En retard (${taskStats.overdue})` },
              { key: 'DONE', label: `Terminées (${taskStats.done})` },
            ] as { key: TaskStatusFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`h-7 px-3 rounded-full text-[11px] font-semibold border transition-colors tabular-nums ${
                statusFilter === tab.key
                  ? 'border-[#D9F19C] bg-[var(--brand-soft)] text-[var(--brand-text)]'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto border-t border-[var(--border)]">
          <table className="w-full text-[13px] text-left text-slate-700">
            <thead className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 bg-slate-50 border-b border-[var(--border)]">
              <tr>
                <th className="px-4 py-2.5 w-12"></th>
                <th className="px-4 py-2.5">{t('crm.tasks.title')}</th>
                <th className="px-4 py-2.5">{t('crm.tasks.relatedTo')}</th>
                <th className="px-4 py-2.5">
                  <SortableHeader label={t('crm.tasks.dueDate')} sortKey="dueDate" />
                </th>
                <th className="px-4 py-2.5">
                  <SortableHeader label={t('crm.tasks.priority')} sortKey="priority" />
                </th>
                <th className="px-4 py-2.5 text-right">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageTasks.map((task) => {
                const done = task.status === CrmTaskStatus.DONE;
                const overdue = isOverdueTask(task);
                return (
                  <tr key={task.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        aria-label={task.title}
                        checked={done}
                        onChange={() =>
                          onUpdateTaskStatus(
                            task.id,
                            done ? CrmTaskStatus.TODO : CrmTaskStatus.DONE,
                          )
                        }
                        className="h-4 w-4 rounded accent-[#8FB300] cursor-pointer disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <p
                        className={`font-medium ${
                          done ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{getContactName(task.contactId)}</td>
                    <td className="px-4 py-3 tabular-nums">
                      <span className={overdue ? 'text-red-700 font-semibold' : 'text-slate-600'}>
                        {fmtDate(task.dueDate, language)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getPriorityClass(
                          task.priority,
                        )}`}
                      >
                        {t(`crm.tasks.priority_${task.priority}`)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          done
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : overdue
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {done ? 'Terminée' : overdue ? 'En retard' : 'À faire'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {sortedTasks.length === 0 && (
            <EmptyState icon="document" title={t('crm.activities.noActivity')} />
          )}
          <Pagination meta={tasksMeta} onPageChange={setPage} />
        </div>
      </div>

      {/* Activités & interactions récentes */}
      <div className="bg-white p-5 rounded-[var(--radius-lg)] border border-[var(--border)] shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-slate-500" />
            {t('crm.dashboard.recentActivity')}
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {recentInteractions.length} récente(s)
          </span>
        </div>

        {recentInteractions.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {recentInteractions.map((interaction) => (
              <li key={interaction.id} className="py-3 flex items-start gap-3">
                <span className="h-8 w-8 rounded-[var(--radius-sm)] bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                  <InteractionIcon type={interaction.type} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">
                      {t(`crm.interactions.types.${interaction.type || 'OTHER'}`)} ·{' '}
                      <span className="text-slate-600 font-medium">
                        {getContactName(interaction.contactId)}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {new Date(interaction.date).toLocaleString(language)}
                    </p>
                  </div>
                  {interaction.notes && (
                    <p className="text-xs text-slate-600 mt-0.5 truncate">{interaction.notes}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon="inbox" title={t('crm.contacts.details.noInteractions')} />
        )}
      </div>
    </div>
  );
};

export default ActivitiesView;
