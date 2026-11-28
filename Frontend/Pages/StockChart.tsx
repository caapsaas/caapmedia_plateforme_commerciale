import React from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { Package } from 'lucide-react';
import { StockChartData } from '../types';
import { useI18n } from '../i18n';

interface StockChartProps {
  data: StockChartData[];
  centerLabel?: string;
}

const COLORS = ['#4F46E5', '#10B981', '#8FB300', '#F59E0B', '#0EA5E9', '#64748B'];

const StockChart: React.FC<StockChartProps> = ({ data, centerLabel = 'Total' }) => {
  const { t, formatNumber } = useI18n();

  const translatedData = (data ?? [])
    .filter((d) => Number(d.value) > 0)
    .map((item) => ({
      ...item,
      name: t(item.nameKey),
    }));

  const total = translatedData.reduce((sum, d) => sum + Number(d.value), 0);

  if (translatedData.length === 0 || total <= 0) {
    return (
      <div className="h-[260px] flex flex-col items-center justify-center text-center px-4">
        <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-2.5">
          <Package className="w-5 h-5" />
        </div>
        <p className="text-xs font-medium text-slate-600">
          Aucune donnée de répartition disponible
        </p>
      </div>
    );
  }

  const formatRingTotal = (val: number) => {
    if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1).replace(/\.0$/, '')} Md`;
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')} M`;
    return formatNumber(val);
  };

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4 min-h-[260px]">
      <div className="relative w-48 h-48 shrink-0">
        <ResponsiveContainer width="100%" height={192}>
          <PieChart>
            <Pie
              data={translatedData}
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={82}
              paddingAngle={2}
              dataKey="value"
              nameKey="name"
              stroke="none"
            >
              {translatedData.map((_, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number, name: string) => [formatNumber(value), name]}
              contentStyle={{
                backgroundColor: '#FFFFFF',
                border: '1px solid #E2E8F0',
                borderRadius: '8px',
                fontSize: '12px',
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
          <span className="text-sm font-bold tabular-nums text-slate-900 leading-tight">
            {formatRingTotal(total)}
          </span>
          <span className="text-[10px] font-medium text-slate-400">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-2 min-w-0">
        {translatedData.slice(0, 6).map((item, idx) => {
          const pct = Math.round((Number(item.value) / total) * 100);
          const color = COLORS[idx % COLORS.length];
          return (
            <div key={item.key} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="text-slate-700 font-medium truncate" title={item.name}>
                  {item.name}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                <span className="font-semibold text-slate-900">{pct}%</span>
                <span className="text-[11px] text-slate-400">({formatNumber(item.value)})</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default StockChart;
