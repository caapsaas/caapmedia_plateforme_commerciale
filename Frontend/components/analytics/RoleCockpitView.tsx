import React, { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  FolderKanban,
  ShieldAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CockpitActionItem,
  CockpitChartSeries,
  RaciMetricsPayload,
  RoleCockpitPayload,
} from '../../services/apiStatistic/apiAnalytics';
import { useI18n } from '../../i18n';
import { ErpKpiCard } from '../ui';

interface RoleCockpitViewProps {
  cockpit: RoleCockpitPayload;
  raciMetrics?: RaciMetricsPayload | null;
}

const TONE_MAP: Record<
  NonNullable<RoleCockpitPayload['kpis'][number]['tone']>,
  'indigo' | 'emerald' | 'amber' | 'rose' | 'lime'
> = {
  default: 'indigo',
  success: 'emerald',
  warning: 'amber',
  danger: 'rose',
  brand: 'lime',
};

const SEVERITY_BADGE: Record<CockpitActionItem['severity'], string> = {
  danger: 'bg-red-50 text-red-700 border-red-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  info: 'bg-sky-50 text-sky-700 border-sky-200',
};

const renderChart = (chart: CockpitChartSeries, formatCurrency: (n: number) => string) => {
  if (!chart.data || chart.data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-slate-400 border border-dashed border-[var(--border)] rounded-[var(--radius-md)]">
        Aucune donnée sur cette période
      </div>
    );
  }

  if (chart.kind === 'donut') {
    const valKey = chart.series[0]?.key || 'value';
    const colors = ['#65A30D', '#0EA5E9', '#F59E0B', '#6366F1', '#EF4444', '#64748B'];
    return (
      <div className="h-56 w-full flex flex-col sm:flex-row items-center gap-3">
        <div className="h-56 w-full sm:w-1/2">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chart.data}
                dataKey={valKey}
                nameKey={chart.xKey}
                innerRadius={48}
                outerRadius={76}
                paddingAngle={2}
              >
                {chart.data.map((_, idx) => (
                  <Cell key={idx} fill={colors[idx % colors.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(v: number) =>
                  v > 1000 ? formatCurrency(v) : String(v)
                }
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="w-full sm:w-1/2 space-y-1.5 text-xs">
          {chart.data.map((row, idx) => (
            <div key={idx} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 truncate text-slate-600">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: colors[idx % colors.length] }}
                />
                <span className="truncate">{String(row[chart.xKey])}</span>
              </span>
              <span className="font-semibold tabular-nums text-slate-900">
                {Number(row[valKey]) > 1000
                  ? formatCurrency(Number(row[valKey]))
                  : String(row[valKey])}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (chart.kind === 'area') {
    return (
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chart.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
            <XAxis
              dataKey={chart.xKey}
              tick={{ fontSize: 11, fill: '#64748B' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: '#94A3B8' }}
              axisLine={false}
              tickLine={false}
              width={45}
            />
            <Tooltip
              formatter={(v: number, name: string) => [
                v > 1000 ? formatCurrency(v) : String(v),
                name,
              ]}
            />
            {chart.series.map((s) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                fill={s.color}
                fillOpacity={0.14}
                strokeWidth={2}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chart.data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
          <XAxis
            dataKey={chart.xKey}
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 10, fill: '#94A3B8' }}
            axisLine={false}
            tickLine={false}
            width={45}
          />
          <Tooltip
            formatter={(v: number, name: string) => [
              v > 1000 ? formatCurrency(v) : String(v),
              name,
            ]}
          />
          {chart.series.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color}
              radius={[4, 4, 0, 0]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

const RoleCockpitView: React.FC<RoleCockpitViewProps> = ({
  cockpit,
  raciMetrics,
}) => {
  const { t, formatCurrency } = useI18n();
  const [raciFilter, setRaciFilter] = useState<'ALL' | 'R' | 'A' | 'C' | 'I'>('ALL');

  const filteredActions = useMemo(() => {
    if (raciFilter === 'ALL') return cockpit.actions;
    return cockpit.actions.filter((a) => a.raciRole === raciFilter);
  }, [cockpit.actions, raciFilter]);

  return (
    <div className="space-y-5">
      {/* Zone 1 : KPIs métier décisifs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
        {cockpit.kpis.map((kpi) => (
          <ErpKpiCard
            key={kpi.key}
            label={kpi.label}
            value={kpi.formatted}
            icon={<Activity className="w-4 h-4" />}
            tone={TONE_MAP[kpi.tone ?? 'default']}
            hint={kpi.hint}
          />
        ))}
      </div>

      {/* Zone 2 : File « À traiter maintenant » + Badges RACI */}
      <section className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-[var(--brand-text)]" />
            <h3 className="text-sm font-semibold text-slate-900">
              {t('cockpit.actionQueue')} ({filteredActions.length})
            </h3>
            {cockpit.raciCounts.overdue > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200 tabular-nums">
                <Clock className="w-3 h-3" />
                {cockpit.raciCounts.overdue} {t('cockpit.overdue')}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'R', 'A', 'C', 'I'] as const).map((rf) => {
              const count =
                rf === 'ALL'
                  ? cockpit.actions.length
                  : cockpit.raciCounts[rf];
              return (
                <button
                  key={rf}
                  type="button"
                  onClick={() => setRaciFilter(rf)}
                  className={`h-8 px-2.5 rounded-full text-[11px] font-semibold border transition-colors tabular-nums ${
                    raciFilter === rf
                      ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border-[#D9F19C]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {rf === 'ALL' ? t('cockpit.all') : rf} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {filteredActions.length === 0 ? (
          <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-slate-200 px-4 py-5 text-xs text-slate-500">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {t('cockpit.noPendingActions')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredActions.map((act) => (
              <Link
                key={act.id}
                to={act.link === '/dashboard/projects-raci' ? '/dashboard/projects' : (act.link as any)}
                className="group rounded-[var(--radius-md)] border border-slate-200 p-3.5 hover:border-slate-300 hover:bg-slate-50/70 transition-colors flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${SEVERITY_BADGE[act.severity]}`}
                    >
                      {act.category}
                    </span>
                    {act.raciRole && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {act.raciRole}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-900 line-clamp-1">
                    {act.title}
                  </p>
                  <p className="text-[11px] text-slate-500 line-clamp-2">
                    {act.detail}
                  </p>
                </div>
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--brand-text)] pt-1">
                  <span>Traiter</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Zone 3 : Graphiques décisionnels du rôle */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {cockpit.charts.map((chart) => (
          <section
            key={chart.id}
            className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-2xs space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[var(--brand-text)]" />
                  {chart.title}
                </h4>
                {chart.subtitle && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {chart.subtitle}
                  </p>
                )}
              </div>
            </div>
            {renderChart(chart, formatCurrency)}
          </section>
        ))}
      </div>

      {/* Zone RACI transverse (Direction / Chefs de projet) */}
      {raciMetrics && (
        <section className="bg-white rounded-[var(--radius-lg)] border border-[var(--border)] p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-[var(--brand-text)]" />
              {t('cockpit.raciMetricsTab')}
            </h4>
            <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
                Délai moyen validation : <strong>{raciMetrics.avgApprovalHours} h</strong>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 font-medium">
                Respect des échéances : <strong>{raciMetrics.onTimeRatePct} %</strong>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 font-medium inline-flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                Consultations bloquantes : <strong>{raciMetrics.blockedConsultations}</strong>
              </span>
            </div>
          </div>

          {raciMetrics.workloadByUser.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {raciMetrics.workloadByUser.slice(0, 8).map((u) => (
                <div
                  key={u.userId}
                  className="rounded-[var(--radius-md)] border border-slate-200 px-3.5 py-2.5 text-xs flex items-center justify-between"
                >
                  <span className="font-medium text-slate-800 truncate">
                    {u.userName}
                  </span>
                  <span className="tabular-nums text-slate-600 shrink-0">
                    R:{u.R} · A:{u.A}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default RoleCockpitView;
