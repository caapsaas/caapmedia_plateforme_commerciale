import React from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useI18n } from '../i18n';
import { SalesChartData } from '../types';

interface SalesChartProps {
  data: SalesChartData[];
}

const SalesChart: React.FC<SalesChartProps> = ({ data }) => {
  const { t, formatCurrency } = useI18n();

  if (!data || data.length === 0) {
    return (
      <div className="h-[260px] flex flex-col items-center justify-center text-center px-4">
        <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-2.5">
          <BarChart3 className="w-5 h-5" />
        </div>
        <p className="text-xs font-medium text-slate-600">
          Aucune vente enregistrée sur cette période
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Élargissez la période ou sélectionnez une autre filiale pour visualiser la courbe.
        </p>
      </div>
    );
  }

  const chartData = data.map((item) => ({
    ...item,
    name: item.key.length === 10 ? item.key.slice(5) : t(item.key),
    value: item.sales,
  }));

  return (
    <div className="w-full h-[260px] min-w-0">
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart
          data={chartData}
          margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
        >
          <defs>
            <linearGradient id="caapSalesArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#8FB300" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#C6E911" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
          <XAxis
            dataKey="name"
            stroke="#94A3B8"
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            stroke="#94A3B8"
            tick={{ fontSize: 11, fill: '#64748B' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            formatter={(val: number) => [formatCurrency(val), t('analytics.dashboard.chartSalesLabel')]}
            contentStyle={{
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2E8F0',
              borderRadius: '8px',
              fontSize: '12px',
              boxShadow: '0 4px 12px rgb(15 23 42 / 0.06)',
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="#7A9A00"
            strokeWidth={2}
            fill="url(#caapSalesArea)"
            dot={{ r: 3, fill: '#7A9A00', strokeWidth: 0 }}
            activeDot={{ r: 5, fill: '#0F172A', stroke: '#C6E911', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export default SalesChart;
